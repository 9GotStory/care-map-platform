/**
 * What the registry's #16 facts share (Care Network, Medical Device Dependency,
 * contact numbers): when each took effect and was recorded, and the "none" facts,
 * No Caregiver and No Device, each told apart from nothing having been recorded.
 */

/** Who recorded a fact and when, and when it took effect. */
export interface RecordedFact {
  effectiveFrom: string;
  recordedAt: string;
  recordedBy: string;
}

/** What a "none" fact is about: No Caregiver, or No Device. */
export type NoneSubject = 'caregiver' | 'device';

/** The latest version of a "none" fact, if one was ever recorded. */
export interface NoneFactRow extends RecordedFact {
  version: number;
  state: 'none' | 'withdrawn';
}

export async function latestNoneFact(
  db: D1Database,
  personId: string,
  subject: NoneSubject,
): Promise<NoneFactRow | null> {
  return db
    .prepare(
      `SELECT version, state, effective_from AS effectiveFrom, recorded_at AS recordedAt,
              recorded_by AS recordedBy
         FROM registry_none_fact_version WHERE person_id = ? AND subject = ?
        ORDER BY version DESC LIMIT 1`,
    )
    .bind(personId, subject)
    .first<NoneFactRow>();
}

/** The next version of a "none" fact: stating it, or withdrawing it. */
export function noneFactStatement(
  db: D1Database,
  personId: string,
  subject: NoneSubject,
  fact: RecordedFact & { version: number; state: NoneFactRow['state'] },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_none_fact_version (person_id, subject, version, state,
         effective_from, recorded_at, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      personId,
      subject,
      fact.version,
      fact.state,
      fact.effectiveFrom,
      fact.recordedAt,
      fact.recordedBy,
    );
}
