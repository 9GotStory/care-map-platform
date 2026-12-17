/**
 * Records a Flood enrollment for the Person of this name, ended when `to` is given, and an
 * Emergency Enrollment when it names an event. Test arrangement only: Flood has no command for
 * an ordinary one yet (9GotStory/care-map#201). Synthetic Data only (ADR-0018).
 */
export async function recordEnrollment(
  db: D1Database,
  fullName: string,
  { from, to, eventId }: { from: string; to?: string; eventId?: string },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO flood_enrollment (enrollment_id, person_id, reason, started_at, started_by,
         ended_at, ended_by, event_id)
       SELECT ?, i.person_id, 'test', ?, 'test', ?, ?, ?
         FROM registry_person_identity_version i WHERE i.full_name = ? AND i.version = 1`,
    )
    .bind(
      crypto.randomUUID(),
      from,
      to ?? null,
      to === undefined ? null : 'test',
      eventId ?? null,
      fullName,
    )
    .run();
}

/**
 * Records an Evacuation Location, as local fixtures do. Test arrangement only: staff
 * manage them once #40 is built. Synthetic Data only (ADR-0018).
 */
export async function recordEvacuationLocation(
  db: D1Database,
  location: { locationId: string; name: string; villageCode: string },
): Promise<void> {
  await db
    .prepare(
      'INSERT INTO flood_evacuation_location (location_id, name, village_code) VALUES (?, ?, ?)',
    )
    .bind(location.locationId, location.name, location.villageCode)
    .run();
}
