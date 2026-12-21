/**
 * Whether a Person's Data Disposition has started (#25). From its approval on nothing new is
 * recorded about them, here or in any Module, and it is never undone (BEH-016).
 */

/** A Person is disposed of once, so the version of the event that starts it is always this. */
export const DISPOSITION_VERSION = 1;

/** The SQL condition that the disposition of one of `ids`, an SQL list or subquery, has started. */
export const startedForAny = (ids: string): string =>
  `EXISTS (SELECT 1 FROM registry_disposition_approval started WHERE started.person_id IN (${ids}))`;

/** Those of these Persons whose disposition has started. */
export async function startedAmong(
  db: D1Database,
  personIds: readonly string[],
): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT person_id AS personId FROM registry_disposition_approval
        WHERE person_id IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify(personIds))
    .all<{ personId: string }>();
  return results.map(({ personId }) => personId);
}

export const hasStarted = async (db: D1Database, personId: string): Promise<boolean> =>
  (await startedAmong(db, [personId])).length > 0;

/**
 * Writes nothing, and fails the change it is part of when the disposition of one of these
 * Persons has started: an approval that names no disposition is refused by the database.
 */
export const noneStartedStatement = (
  db: D1Database,
  personIds: readonly string[],
): D1PreparedStatement =>
  db
    .prepare(
      `INSERT INTO registry_disposition_approval (disposition_id, person_id, approved_at, approved_by)
       SELECT NULL, person_id, approved_at, approved_by FROM registry_disposition_approval
        WHERE person_id IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify(personIds));

/** How the database says so: by the statement above, or for the registry's own tables. */
export const STARTED_ERROR =
  /nothing is recorded about a person whose data disposition has started|NOT NULL constraint failed: registry_disposition_approval\.disposition_id/;
