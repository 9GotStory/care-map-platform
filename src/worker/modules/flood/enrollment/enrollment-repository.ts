import { byCanonicalId, type CanonicalByRecordedId } from '../recorded-ids';

/** Which of these Persons are enrolled in Flood now. */
export async function enrolledAmong(
  db: D1Database,
  ids: CanonicalByRecordedId,
): Promise<Set<string>> {
  const { results } = await db
    .prepare(
      `SELECT person_id AS personId FROM flood_enrollment
        WHERE ended_at IS NULL AND person_id IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify([...ids.keys()]))
    .all<{ personId: string }>();
  return new Set(byCanonicalId(results, ids).map(({ personId }) => personId));
}

/**
 * Who holds an Emergency Enrollment in this event now, wherever they live and whatever their
 * state, by the ID each was enrolled under.
 */
export async function emergencyEnrolledIn(db: D1Database, eventId: string): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT person_id AS personId FROM flood_enrollment
        WHERE ended_at IS NULL AND event_id = ?
        ORDER BY person_id`,
    )
    .bind(eventId)
    .all<{ personId: string }>();
  return results.map(({ personId }) => personId);
}

/** An Emergency Enrollment as it is written: who, in which event, when and by whom. */
export interface EmergencyEnrollmentRow {
  enrollmentId: string;
  personId: string;
  eventId: string;
  startedAt: string;
  startedBy: string;
}

/** Enrols a Person in the event from now on. Being found during it is the reason (GLOSSARY). */
export const emergencyEnrollmentStatement = (
  db: D1Database,
  { enrollmentId, personId, eventId, startedAt, startedBy }: EmergencyEnrollmentRow,
): D1PreparedStatement =>
  db
    .prepare(
      `INSERT INTO flood_enrollment (enrollment_id, person_id, event_id, reason, started_at, started_by)
       VALUES (?, ?, ?, 'found_during_event', ?, ?)`,
    )
    .bind(enrollmentId, personId, eventId, startedAt, startedBy);
