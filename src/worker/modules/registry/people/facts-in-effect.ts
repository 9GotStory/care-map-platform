import type { VulnerabilityGroup } from '@shared/modules/adl-criteria';
import { effectiveTimeOn } from '../../../platform/thai-calendar';
import { seenToken } from '../seen-token';
import { membershipHistoryOf } from './adl';
import { membershipVersions } from './adl-repository';
import {
  lastResidence,
  personDetails,
  type LastResidence,
  type PersonDetailsRows,
  type RecordedRow,
} from './person-repository';
import { supportingUnits, type SupportingUnitRow } from './supporting-unit-repository';

/**
 * What ties a Person to a place, a unit and a Vulnerability Group now, and the end of each: all
 * at once by a confirmed death (#21), or one by one once they have moved out (#22).
 */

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

/** The facts someone was shown, as an opaque token: any change to them makes another. */
export const factsSeen = (facts: FactsInEffect): Promise<string> =>
  seenToken([
    ...facts.memberships.map((held) => `membership ${held.vulnerabilityGroup} ${held.version}`),
    `residence ${facts.residence?.version ?? 'none'}`,
    `unit ${facts.responsibility?.version ?? 'none'}`,
    ...facts.supporting.map(({ entryId }) => `supporting ${entryId}`),
  ]);

/** The end of a fact: the day it ended, though never before it began, and who recorded it when. */
export interface FactEnd extends RecordedRow {
  endedOn: string;
  now: number;
  /** The Vital Status version of the death that ended it, so that a correction finds it; else null. */
  deathVersion: number | null;
}

const endTimeOf = ({ endedOn, now }: FactEnd, began: string) =>
  effectiveTimeOn(endedOn, now, began);

export const endMembershipStatement = (
  db: D1Database,
  personId: string,
  { vulnerabilityGroup, version, since }: FactsInEffect['memberships'][number],
  end: FactEnd,
) =>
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
      end.endedOn < since ? since : end.endedOn,
      end.recordedAt,
      end.recordedBy,
      end.deathVersion,
      personId,
      vulnerabilityGroup,
      version,
    );

export const endResidenceStatement = (
  db: D1Database,
  personId: string,
  residence: LastResidence,
  end: FactEnd,
) =>
  db
    .prepare(
      `INSERT INTO registry_residence_end (person_id, version, effective_from,
         recorded_at, recorded_by, ended_by_death) VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      personId,
      residence.version,
      endTimeOf(end, residence.effectiveFrom),
      end.recordedAt,
      end.recordedBy,
      end.deathVersion,
    );

export const endResponsibilityStatement = (
  db: D1Database,
  personId: string,
  responsibility: NonNullable<FactsInEffect['responsibility']>,
  end: FactEnd,
  why: { source: string; reason: string | null },
) =>
  db
    .prepare(
      `INSERT INTO registry_care_responsibility_version (person_id, version,
         primary_service_unit_id, effective_from, recorded_at, recorded_by, source, reason,
         ended_by_death)
       VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      personId,
      responsibility.version + 1,
      endTimeOf(end, responsibility.effectiveFrom),
      end.recordedAt,
      end.recordedBy,
      why.source,
      why.reason,
      end.deathVersion,
    );

export const endSupportingUnitStatement = (
  db: D1Database,
  { entryId, effectiveFrom }: FactsInEffect['supporting'][number],
  end: FactEnd,
) =>
  db
    .prepare(
      `INSERT INTO registry_supporting_care_unit_end (entry_id, effective_from, recorded_at,
         recorded_by, ended_by_death) VALUES (?, ?, ?, ?, ?)`,
    )
    .bind(entryId, endTimeOf(end, effectiveFrom), end.recordedAt, end.recordedBy, end.deathVersion);

/** How the database refuses an end that someone else wrote first, as the source of a pattern. */
export const ALREADY_ENDED_THERE =
  'UNIQUE constraint failed: registry_(vulnerability_membership_version|residence_end|care_responsibility_version|supporting_care_unit_end)\\.';
