import type { RecordedFact } from './fact-repository';

/**
 * What the person page reads only to show a section's history and who last
 * confirmed it (#20; #1 story 93): versions and ended facts, kept and never removed.
 */

/** An ended fact also says when its end was recorded, and by whom. */
export interface EndRecorded {
  endRecordedAt: string | null;
  endRecordedBy: string | null;
}

/** A contact number no longer in use: the Person's own, or a Care Network member's named as written. */
export interface EndedNumberRow extends RecordedFact, EndRecorded {
  memberId: string | null;
  number: string;
  endedFrom: string;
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
