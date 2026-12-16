import type { NoneFactRow, NoneSubject, RecordedFact } from './fact-repository';
import {
  ADDRESS_COLUMNS,
  ADDRESS_NAMES,
  latest,
  type AddressRow,
  type RecordedRow,
} from './person-repository';

/**
 * What the person page reads only to show a section's history and who last
 * confirmed it (#20; #1 story 93): versions and ended facts, kept and never removed.
 */

/** When a fact stopped being so, and when that was recorded and by whom; null while it is in effect. */
export interface Ending {
  endedFrom: string | null;
  endRecordedAt: string | null;
  endRecordedBy: string | null;
}

/** A contact number no longer in use: the Person's own, or a Care Network member's named as written. */
export interface EndedNumberRow extends RecordedFact {
  memberId: string | null;
  number: string;
  endedFrom: string;
  endRecordedAt: string;
  endRecordedBy: string;
}

/** The numbers of the Person's own record that are no longer in use, the one that ended last first. */
export async function endedContactNumbers(
  db: D1Database,
  personId: string,
): Promise<EndedNumberRow[]> {
  const { results } = await db
    .prepare(
      `SELECT n.member_id AS memberId, n.number, n.effective_from AS effectiveFrom,
              n.recorded_at AS recordedAt, n.recorded_by AS recordedBy,
              e.effective_from AS endedFrom, e.recorded_at AS endRecordedAt,
              e.recorded_by AS endRecordedBy
         FROM registry_contact_number n
         JOIN registry_contact_number_end e ON e.number_id = n.number_id
        WHERE n.person_id = ?
        ORDER BY e.effective_from DESC, e.recorded_at DESC, n.rowid DESC`,
    )
    .bind(personId)
    .all<EndedNumberRow>();
  return results;
}

/** Every version of the Person's Primary Caregiver, the first first, with the member each names. */
export interface PrimaryCaregiverRow extends RecordedFact {
  memberId: string;
}

export async function primaryCaregiverVersions(
  db: D1Database,
  personId: string,
): Promise<PrimaryCaregiverRow[]> {
  const { results } = await db
    .prepare(
      `SELECT member_id AS memberId, effective_from AS effectiveFrom,
              recorded_at AS recordedAt, recorded_by AS recordedBy
         FROM registry_primary_caregiver_version WHERE person_id = ? ORDER BY version`,
    )
    .bind(personId)
    .all<PrimaryCaregiverRow>();
  return results;
}

/** Every version of a "none" fact, the first first: stated, withdrawn, stated again. */
export async function noneFactVersions(
  db: D1Database,
  personId: string,
  subject: NoneSubject,
): Promise<NoneFactRow[]> {
  const { results } = await db
    .prepare(
      `SELECT version, state, effective_from AS effectiveFrom, recorded_at AS recordedAt,
              recorded_by AS recordedBy
         FROM registry_none_fact_version WHERE person_id = ? AND subject = ? ORDER BY version`,
    )
    .bind(personId, subject)
    .all<NoneFactRow>();
  return results;
}

/** A Dwelling the Person lived at before: its address as it is now known, and what ended it: a Relocation or their death. */
export interface EarlierResidenceRow extends AddressRow, RecordedRow {
  from: string;
  to: string;
}

/** Every earlier Primary Residence of the Person, the one that ended last first. */
export async function earlierResidences(
  db: D1Database,
  personId: string,
): Promise<EarlierResidenceRow[]> {
  const { results } = await db
    .prepare(
      `SELECT ${ADDRESS_COLUMNS}, res.effective_from AS "from",
              COALESCE(ended.effective_from, moved.effective_from) AS "to",
              COALESCE(ended.recorded_at, moved.recorded_at) AS recordedAt,
              COALESCE(ended.recorded_by, moved.recorded_by) AS recordedBy
         FROM registry_residence_version res
         LEFT JOIN registry_residence_end ended
           ON ended.person_id = res.person_id AND ended.version = res.version
         LEFT JOIN registry_residence_version moved
           ON moved.person_id = res.person_id AND moved.version = res.version + 1
         JOIN registry_dwelling_address_version a
           ON a.dwelling_id = res.dwelling_id
          AND ${latest('registry_dwelling_address_version', 'a', 'dwelling_id')}
         ${ADDRESS_NAMES}
        WHERE res.person_id = ? AND (ended.version IS NOT NULL OR moved.version IS NOT NULL)
        ORDER BY res.version DESC`,
    )
    .bind(personId)
    .all<EarlierResidenceRow>();
  return results;
}

/**
 * What each Dwelling Correction replaced at any Dwelling the Person has lived at, and
 * who corrected it, the latest first. One made before they were recorded there is left
 * out; one made after they left is kept, as it changes the address their history shows.
 */
export async function correctedAddresses(
  db: D1Database,
  personId: string,
): Promise<(AddressRow & RecordedRow)[]> {
  const { results } = await db
    .prepare(
      `SELECT ${ADDRESS_COLUMNS}, corrected.recorded_at AS recordedAt,
              corrected.recorded_by AS recordedBy
         FROM (SELECT dwelling_id, MIN(recorded_at) AS since
                 FROM registry_residence_version WHERE person_id = ? GROUP BY dwelling_id) lived
         JOIN registry_dwelling_address_version a ON a.dwelling_id = lived.dwelling_id
         JOIN registry_dwelling_address_version corrected
           ON corrected.dwelling_id = a.dwelling_id AND corrected.version = a.version + 1
         ${ADDRESS_NAMES}
        WHERE corrected.recorded_at >= lived.since
        ORDER BY corrected.recorded_at DESC, a.version DESC`,
    )
    .bind(personId)
    .all<AddressRow & RecordedRow>();
  return results;
}
