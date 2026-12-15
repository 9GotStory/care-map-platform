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
