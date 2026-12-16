import type { VulnerabilityGroup } from '@shared/modules/adl-criteria';
import type { ExpectedRefusal } from '../../../platform/transactions';
import { effectiveTimeOn } from '../../../platform/thai-calendar';
import { seenToken } from '../seen-token';
import { membershipHistoryOf } from './adl';
import { membershipVersions } from './adl-repository';
import {
  lastResidence,
  personDetails,
  residenceInEffect,
  latest,
  type LastResidence,
  type PersonDetailsRows,
  type RecordedRow,
} from './person-repository';
import { supportingUnits, type SupportingUnitRow } from './supporting-unit-repository';

/** Everything a confirmed death ends that is in effect for a Person now (BEH-015). */
export interface FactsInEffect {
  memberships: { vulnerabilityGroup: VulnerabilityGroup; version: number; since: string }[];
  residence: LastResidence | null;
  /** The Dwelling of that Residence, as a page shows it. */
  dwelling: PersonDetailsRows['dwelling'];
  /** The Primary Responsible Unit; null while Unassigned, when there is none to end. */
  responsibility: {
    version: number;
    serviceUnitId: string;
    name: string;
    effectiveFrom: string;
  } | null;
  supporting: SupportingUnitRow[];
}

export async function factsInEffect(db: D1Database, personId: string): Promise<FactsInEffect> {
  const [{ dwelling, careHistory }, residence, memberships, supporting] = await Promise.all([
    personDetails(db, personId),
    lastResidence(db, personId),
    membershipVersions(db, personId),
    supportingUnits(db, personId),
  ]);
  const unit = careHistory[0];
  return {
    memberships: membershipHistoryOf(memberships).current.map(
      ({ vulnerabilityGroup, since, begunBy }) => ({
        vulnerabilityGroup,
        version: begunBy.version,
        since,
      }),
    ),
    residence: residence?.endedFrom === null ? residence : null,
    dwelling,
    responsibility:
      unit === undefined || unit.serviceUnitId === null
        ? null
        : {
            version: careHistory.length,
            serviceUnitId: unit.serviceUnitId,
            name: unit.serviceUnitName ?? '',
            effectiveFrom: unit.effectiveFrom,
          },
    supporting: supporting.filter(({ endedFrom }) => endedFrom === null),
  };
}

/** What someone was shown would end, as an opaque token: any change to it makes another. */
export const factsSeen = (facts: FactsInEffect): Promise<string> =>
  seenToken([
    ...facts.memberships.map((held) => `membership ${held.vulnerabilityGroup} ${held.version}`),
    `residence ${facts.residence?.version ?? 'none'}`,
    `unit ${facts.responsibility?.version ?? 'none'}`,
    ...facts.supporting.map(({ entryId }) => `supporting ${entryId}`),
  ]);

/**
 * Ends all of it on the day of the death, though never before each began, and refuses the
 * change it is part of when anything else is in effect by then. `deathVersion` is the Vital
 * Status version that confirms the death.
 */
export function endFactsStatements(
  db: D1Database,
  personId: string,
  facts: FactsInEffect,
  death: RecordedRow & { diedOn: string; now: number; deathVersion: number },
): D1PreparedStatement[] {
  const { recordedAt, recordedBy, deathVersion } = death;
  const endOf = (began: string) => effectiveTimeOn(death.diedOn, death.now, began);
  return [
    ...facts.memberships.map(({ vulnerabilityGroup, version, since }) =>
      db
        .prepare(
          `INSERT INTO registry_vulnerability_membership_version (person_id, vulnerability_group,
             version, state, assessment_id, effective_from, recorded_at, recorded_by, ended_by_death)
           SELECT person_id, vulnerability_group, version + 1, 'ended', assessment_id, ?, ?, ?, ?
             FROM registry_vulnerability_membership_version
            WHERE person_id = ? AND vulnerability_group = ? AND version = ?`,
        )
        // A membership is dated by the day, as its assessments are.
        .bind(
          death.diedOn < since ? since : death.diedOn,
          recordedAt,
          recordedBy,
          deathVersion,
          personId,
          vulnerabilityGroup,
          version,
        ),
    ),
    ...(facts.residence === null
      ? []
      : [
          db
            .prepare(
              `INSERT INTO registry_residence_end (person_id, version, effective_from,
                 recorded_at, recorded_by, ended_by_death) VALUES (?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              personId,
              facts.residence.version,
              endOf(facts.residence.effectiveFrom),
              recordedAt,
              recordedBy,
              deathVersion,
            ),
        ]),
    ...(facts.responsibility === null
      ? []
      : [
          db
            .prepare(
              `INSERT INTO registry_care_responsibility_version (person_id, version,
                 primary_service_unit_id, effective_from, recorded_at, recorded_by, source,
                 ended_by_death)
               VALUES (?, ?, NULL, ?, ?, ?, 'death_confirmation', ?)`,
            )
            .bind(
              personId,
              facts.responsibility.version + 1,
              endOf(facts.responsibility.effectiveFrom),
              recordedAt,
              recordedBy,
              deathVersion,
            ),
        ]),
    ...facts.supporting.map(({ entryId, effectiveFrom }) =>
      db
        .prepare(
          `INSERT INTO registry_supporting_care_unit_end (entry_id, effective_from, recorded_at,
             recorded_by, ended_by_death) VALUES (?, ?, ?, ?, ?)`,
        )
        .bind(entryId, endOf(effectiveFrom), recordedAt, recordedBy, deathVersion),
    ),
    nothingElseInEffect(db, personId),
  ];
}

/**
 * Refuses the change it is part of when anything of the kind is still in effect by then: it writes
 * nothing otherwise. The row it would write lacks what every Vital Status has, so the
 * database refuses it.
 */
const nothingElseInEffect = (db: D1Database, personId: string) =>
  db
    .prepare(
      `INSERT INTO registry_vital_status_version (person_id, version, status, effective_from,
         recorded_at, recorded_by, source)
       SELECT NULL, NULL, NULL, NULL, NULL, NULL, NULL
        WHERE EXISTS (SELECT 1 FROM registry_residence_version res
                       WHERE res.person_id = ?1 AND ${residenceInEffect('res')})
           OR EXISTS (SELECT 1 FROM registry_care_responsibility_version c
                       WHERE c.person_id = ?1 AND c.primary_service_unit_id IS NOT NULL
                         AND ${latest('registry_care_responsibility_version', 'c')})
           OR EXISTS (SELECT 1 FROM registry_vulnerability_membership_version m
                       WHERE m.person_id = ?1 AND m.state = 'member'
                         AND m.version = (SELECT MAX(version)
                                            FROM registry_vulnerability_membership_version
                                           WHERE person_id = m.person_id
                                             AND vulnerability_group = m.vulnerability_group))
           OR EXISTS (SELECT 1 FROM registry_supporting_care_unit s
                       WHERE s.person_id = ?1
                         AND s.entry_id NOT IN (SELECT entry_id
                                                  FROM registry_supporting_care_unit_end))`,
    )
    .bind(personId);

/** What was to end changed after it was shown: the rows it would end are not the ones in effect. */
export const FACTS_CHANGED: ExpectedRefusal = {
  matches:
    /(UNIQUE constraint failed: registry_(vulnerability_membership_version|residence_end|care_responsibility_version|supporting_care_unit_end)|NOT NULL constraint failed: registry_vital_status_version)\./,
  code: 'CONSEQUENCES_CHANGED',
  message: 'What the death would end has changed; read it again',
};
