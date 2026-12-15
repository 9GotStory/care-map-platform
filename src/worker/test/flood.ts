/**
 * Records a Flood enrollment for the Person of this name, ended when `to` is given.
 * Test arrangement only: Flood has no command that enrols anyone until #28. Synthetic
 * Data only (ADR-0018).
 */
export async function recordEnrollment(
  db: D1Database,
  fullName: string,
  { from, to }: { from: string; to?: string },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO flood_enrollment (enrollment_id, person_id, reason, started_at, started_by,
         ended_at, ended_by)
       SELECT ?, i.person_id, 'test', ?, 'test', ?, ?
         FROM registry_person_identity_version i WHERE i.full_name = ? AND i.version = 1`,
    )
    .bind(crypto.randomUUID(), from, to ?? null, to === undefined ? null : 'test', fullName)
    .run();
}
