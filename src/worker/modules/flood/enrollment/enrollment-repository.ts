/** Which of these Persons are enrolled in Flood now. */
export async function enrolledAmong(
  db: D1Database,
  personIds: readonly string[],
): Promise<Set<string>> {
  const { results } = await db
    .prepare(
      `SELECT person_id AS personId FROM flood_enrollment
        WHERE ended_at IS NULL AND person_id IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify(personIds))
    .all<{ personId: string }>();
  return new Set(results.map(({ personId }) => personId));
}

/** Who holds an Emergency Enrollment in this event now, wherever they live and whatever their state. */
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
