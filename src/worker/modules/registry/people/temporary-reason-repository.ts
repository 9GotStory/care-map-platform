import { idsLeadingTo } from '../aliases/alias-repository';

/**
 * Temporary reasons for being in the registry (GLOSSARY: Emergency Enrollment; #114): given by
 * a Feature Module while its event lasts. The registry never reads the event reference.
 */

export interface TemporaryReason {
  /** The Module that gave it, and alone may end it. */
  moduleId: string;
  eventReference: string;
}

/** The temporary reason `t` still stands. */
export const NOT_ENDED = `NOT EXISTS (
  SELECT 1 FROM registry_temporary_reason_end e
   WHERE e.person_id = t.person_id AND e.module_id = t.module_id
     AND e.event_reference = t.event_reference)`;

/** A temporary reason that was given to a Person, under the ID it was recorded with. */
export interface GivenTemporaryReason extends TemporaryReason {
  personId: string;
  ended: boolean;
}

/** Every temporary reason the Person was given, under their ID or one merged into it. */
export async function temporaryReasonsOf(
  db: D1Database,
  personId: string,
): Promise<GivenTemporaryReason[]> {
  const { results } = await db
    .prepare(
      `SELECT t.person_id AS personId, t.module_id AS moduleId,
              t.event_reference AS eventReference, NOT ${NOT_ENDED} AS ended
         FROM (SELECT ? AS person_id) about
         JOIN registry_temporary_reason t
           ON t.person_id IN ${idsLeadingTo('person', 'about.person_id')}`,
    )
    .bind(personId)
    .all<Omit<GivenTemporaryReason, 'ended'> & { ended: number }>();
  return results.map((row) => ({ ...row, ended: row.ended === 1 }));
}

/** A temporary reason that stands for the Person from now on. */
export function temporaryReasonStatement(
  db: D1Database,
  personId: string,
  { moduleId, eventReference }: TemporaryReason,
  recorded: { at: string; by: string },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_temporary_reason (person_id, module_id, event_reference,
         effective_from, recorded_at, recorded_by) VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(personId, moduleId, eventReference, recorded.at, recorded.at, recorded.by);
}

/** That a temporary reason ended, and why. */
export function temporaryReasonEndStatement(
  db: D1Database,
  personId: string,
  { moduleId, eventReference }: TemporaryReason,
  ended: { reason: string; at: string; by: string },
): D1PreparedStatement {
  const { reason, at, by } = ended;
  return db
    .prepare(
      `INSERT INTO registry_temporary_reason_end (person_id, module_id, event_reference, reason,
         effective_from, recorded_at, recorded_by) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(personId, moduleId, eventReference, reason, at, at, by);
}
