import { VULNERABILITY_GROUPS, type VulnerabilityGroup } from '@shared/modules/adl-criteria';
import type { RestorableState } from '@shared/schemas/death';
import type { ExpectedRefusal } from '../../../platform/transactions';
import { thaiDateOf } from '../../../platform/thai-calendar';
import { adlStateOf, type AdlState, type MembershipVersion } from './adl';
import { currentAssessment, currentAssessmentIdOf } from './adl-repository';
import {
  ADDRESS_COLUMNS,
  ADDRESS_NAMES,
  dwellingOfResidence,
  latest,
  type AddressRow,
  type RecordedRow,
} from './person-repository';
import type { VitalStatusVersion } from './vital-status-repository';

/**
 * What a mistaken death ended, and putting it back (#21; #1 story 114). Every ending keeps
 * the Vital Status version that caused it, so the checklist holds exactly those; each item
 * is restored from the moment it ended, for the death never happened.
 */

interface Restorable {
  state: RestorableState;
  /** The version it begins again with, and from when. */
  nextVersion: number;
  endedFrom: string;
}

export interface EndedByDeath {
  /** Those the death ended, and the one the Current Assessment places them in now, if another. */
  memberships: (Restorable & { vulnerabilityGroup: VulnerabilityGroup })[];
  residence: (Restorable & AddressRow) | null;
  responsibility: (Restorable & { serviceUnitId: string; name: string }) | null;
  supporting: (Restorable & { serviceUnitId: string; name: string })[];
}

/** The version that confirmed the latest death, while it is corrected; null when none is. */
export function correctedDeath(
  versions: readonly VitalStatusVersion[],
): { death: VitalStatusVersion; correction: VitalStatusVersion } | null {
  if (versions.at(-1)?.status === 'deceased') return null;
  const death = versions.findLast(({ operation }) => operation === 'death_confirmation');
  const correction = versions.find(
    ({ version, operation }) =>
      death !== undefined && version > death.version && operation === 'death_correction',
  );
  return death && correction ? { death, correction } : null;
}

/** What this death ended, each with whether it still waits for someone to confirm it. */
export async function endedByDeath(
  db: D1Database,
  personId: string,
  death: Pick<VitalStatusVersion, 'version' | 'effectiveFrom'>,
): Promise<EndedByDeath> {
  const [memberships, residence, responsibility, supporting] = await db.batch([
    db
      .prepare(
        `SELECT vulnerability_group AS vulnerabilityGroup, version, state,
                effective_from AS effectiveFrom, ended_by_death AS endedByDeath
           FROM registry_vulnerability_membership_version WHERE person_id = ? ORDER BY version`,
      )
      .bind(personId),
    db
      .prepare(
        `SELECT ended.version + 1 AS nextVersion, ended.effective_from AS endedFrom, ${ADDRESS_COLUMNS},
                ${latest('registry_residence_version', 'res')} AS isLast
           FROM registry_residence_end ended
           JOIN registry_residence_version res
             ON res.person_id = ended.person_id AND res.version = ended.version
           JOIN registry_dwelling_address_version a
             ON a.dwelling_id = ${dwellingOfResidence('res')}
            AND ${latest('registry_dwelling_address_version', 'a', 'dwelling_id')}
           ${ADDRESS_NAMES}
          WHERE ended.person_id = ? AND ended.ended_by_death = ?`,
      )
      .bind(personId, death.version),
    db
      .prepare(
        `SELECT c.version + 1 AS nextVersion, c.effective_from AS endedFrom,
                before.primary_service_unit_id AS serviceUnitId, u.name,
                ${latest('registry_care_responsibility_version', 'c')} AS isLast
           FROM registry_care_responsibility_version c
           JOIN registry_care_responsibility_version before
             ON before.person_id = c.person_id AND before.version = c.version - 1
           JOIN registry_service_unit_version u
             ON u.service_unit_id = before.primary_service_unit_id
            AND ${latest('registry_service_unit_version', 'u', 'service_unit_id')}
          WHERE c.person_id = ? AND c.ended_by_death = ?`,
      )
      .bind(personId, death.version),
    db
      .prepare(
        `SELECT s.service_unit_id AS serviceUnitId, u.name, e.effective_from AS endedFrom,
                (SELECT COUNT(*) FROM registry_supporting_care_unit
                  WHERE person_id = s.person_id) + 1 AS nextVersion,
                NOT EXISTS (SELECT 1 FROM registry_supporting_care_unit again
                             WHERE again.person_id = s.person_id
                               AND again.service_unit_id = s.service_unit_id
                               AND again.rowid > s.rowid) AS isLast
           FROM registry_supporting_care_unit_end e
           JOIN registry_supporting_care_unit s ON s.entry_id = e.entry_id
           JOIN registry_service_unit_version u
             ON u.service_unit_id = s.service_unit_id
            AND ${latest('registry_service_unit_version', 'u', 'service_unit_id')}
          WHERE s.person_id = ? AND e.ended_by_death = ?
          ORDER BY u.name, s.service_unit_id`,
      )
      .bind(personId, death.version),
  ]);
  const adl = adlStateOf(await currentAssessment(db, personId));
  const rows = <T>(result: D1Result | undefined) =>
    ((result?.results ?? []) as (Omit<T, 'state'> & { isLast: number })[]).map(
      ({ isLast, ...row }) => ({ ...row, state: isLast === 1 ? 'to_confirm' : 'settled' }) as T,
    );
  return {
    memberships: restorableMemberships(
      (memberships?.results ?? []) as unknown as StoredMembership[],
      adl,
      death,
    ),
    residence: rows<NonNullable<EndedByDeath['residence']>>(residence)[0] ?? null,
    responsibility: rows<NonNullable<EndedByDeath['responsibility']>>(responsibility)[0] ?? null,
    supporting: rows<EndedByDeath['supporting'][number]>(supporting),
  };
}

type StoredMembership = MembershipVersion & { endedByDeath: number | null };

/**
 * Memberships follow the Current Assessment (ADR-0005), which may have changed while nothing
 * could begin: one it no longer places the Person in is settled, and one it places them in
 * that is not in effect waits to be confirmed, whether or not the death ended it.
 */
function restorableMemberships(
  versions: readonly StoredMembership[],
  adl: AdlState,
  death: Pick<VitalStatusVersion, 'version' | 'effectiveFrom'>,
): EndedByDeath['memberships'] {
  return VULNERABILITY_GROUPS.flatMap((vulnerabilityGroup) => {
    const ofGroup = versions.filter((one) => one.vulnerabilityGroup === vulnerabilityGroup);
    const ended = ofGroup.find(({ endedByDeath }) => endedByDeath === death.version);
    const last = ofGroup.at(-1);
    const waits =
      adl.state === 'assessed' && adl.level === vulnerabilityGroup && last?.state !== 'member';
    if (!ended && !waits) return [];
    const diedOn = thaiDateOf(death.effectiveFrom);
    return [
      {
        vulnerabilityGroup,
        state: waits ? ('to_confirm' as const) : ('settled' as const),
        nextVersion: (last?.version ?? 0) + 1,
        // Never before the group's last change.
        endedFrom: last && last.effectiveFrom > diedOn ? last.effectiveFrom : diedOn,
      },
    ];
  });
}

/** Begins the Residence the death ended again, at the same Dwelling. */
export const restoreResidenceStatement = (
  db: D1Database,
  personId: string,
  { nextVersion, endedFrom }: Restorable,
  { recordedAt, recordedBy }: RecordedRow,
) =>
  db
    .prepare(
      `INSERT INTO registry_residence_version (person_id, version, dwelling_id, effective_from,
         recorded_at, recorded_by, source)
       SELECT person_id, version + 1, dwelling_id, ?, ?, ?, 'death_correction'
         FROM registry_residence_version WHERE person_id = ? AND version = ?`,
    )
    .bind(endedFrom, recordedAt, recordedBy, personId, nextVersion - 1);

/** Begins a membership again, with the Current Assessment as its source. */
export const restoreMembershipStatement = (
  db: D1Database,
  personId: string,
  held: EndedByDeath['memberships'][number],
  { recordedAt, recordedBy }: RecordedRow,
) =>
  db
    .prepare(
      `INSERT INTO registry_vulnerability_membership_version (person_id, vulnerability_group,
         version, state, assessment_id, effective_from, recorded_at, recorded_by)
       VALUES (?1, ?2, ?3, 'member', ${currentAssessmentIdOf('?1')}, ?4, ?5, ?6)`,
    )
    .bind(
      personId,
      held.vulnerabilityGroup,
      held.nextVersion,
      held.endedFrom,
      recordedAt,
      recordedBy,
    );

/** Makes the unit the death ended responsible again, for the reason the death was corrected. */
export const restoreUnitStatement = (
  db: D1Database,
  personId: string,
  unit: NonNullable<EndedByDeath['responsibility']>,
  reason: string | null,
  { recordedAt, recordedBy }: RecordedRow,
) =>
  db
    .prepare(
      `INSERT INTO registry_care_responsibility_version (person_id, version,
         primary_service_unit_id, effective_from, recorded_at, recorded_by, source, reason)
       VALUES (?, ?, ?, ?, ?, ?, 'death_correction', ?)`,
    )
    .bind(
      personId,
      unit.nextVersion,
      unit.serviceUnitId,
      unit.endedFrom,
      recordedAt,
      recordedBy,
      reason,
    );

/**
 * Makes a unit the death ended support the Person again. If it already does by then, the row
 * lacks who recorded it, so the database refuses it and it never supports them twice.
 */
export const restoreSupportingUnitStatement = (
  db: D1Database,
  personId: string,
  entryId: string,
  unit: EndedByDeath['supporting'][number],
  { recordedAt, recordedBy }: RecordedRow,
) =>
  db
    .prepare(
      `INSERT INTO registry_supporting_care_unit (entry_id, person_id, service_unit_id,
         effective_from, recorded_at, recorded_by)
       SELECT ?1, ?2, ?3, ?4, ?5,
              CASE WHEN EXISTS (SELECT 1 FROM registry_supporting_care_unit s
                                 WHERE s.person_id = ?2 AND s.service_unit_id = ?3
                                   AND s.entry_id NOT IN
                                       (SELECT entry_id FROM registry_supporting_care_unit_end))
                   THEN NULL ELSE ?6 END`,
    )
    .bind(entryId, personId, unit.serviceUnitId, unit.endedFrom, recordedAt, recordedBy);

export const NOTHING_TO_RESTORE = {
  code: 'NOTHING_TO_RESTORE',
  message: 'The death ended no such thing, or it is already settled',
  status: 409,
} as const;

/** Someone else settled the item first. */
export const SETTLED_MEANWHILE: ExpectedRefusal = {
  matches:
    /(UNIQUE constraint failed: registry_(vulnerability_membership_version|residence_version|care_responsibility_version)|NOT NULL constraint failed: registry_supporting_care_unit)\./,
  code: NOTHING_TO_RESTORE.code,
  message: NOTHING_TO_RESTORE.message,
};
