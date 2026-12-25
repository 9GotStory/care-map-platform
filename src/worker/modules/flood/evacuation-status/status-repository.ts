import { byCanonicalId, type CanonicalByRecordedId } from '../recorded-ids';
import type { StatusRecord } from './evacuation-status';

/** Every record of these Persons in this event, in the order those under each ID were entered. */
export async function statusRecordsOf(
  db: D1Database,
  eventId: string,
  ids: CanonicalByRecordedId,
): Promise<StatusRecord[]> {
  const { results } = await db
    .prepare(
      `SELECT person_id AS personId, version, status,
              evacuation_location_id AS evacuationLocationId, elsewhere_note AS elsewhereNote,
              staying_reason AS stayingReason, unreachable_note AS unreachableNote,
              effective_at AS effectiveAt, entered_at AS enteredAt, entered_by AS enteredBy,
              service_unit_id AS serviceUnitId
         FROM flood_evacuation_status
        WHERE event_id = ? AND person_id IN (SELECT value FROM json_each(?))
        ORDER BY person_id, version`,
    )
    .bind(eventId, JSON.stringify([...ids.keys()]))
    .all<StatusRecord>();
  return byCanonicalId(results, ids);
}

/** When each Service Unit last entered a status in this event, whoever it was about. */
export async function lastSavedByUnit(
  db: D1Database,
  eventId: string,
): Promise<Map<string, string>> {
  const { results } = await db
    .prepare(
      `SELECT service_unit_id AS serviceUnitId, MAX(entered_at) AS lastSavedAt
         FROM flood_evacuation_status
        WHERE event_id = ? AND service_unit_id IS NOT NULL
        GROUP BY service_unit_id`,
    )
    .bind(eventId)
    .all<{ serviceUnitId: string; lastSavedAt: string }>();
  return new Map(results.map(({ serviceUnitId, lastSavedAt }) => [serviceUnitId, lastSavedAt]));
}

export function statusStatement(
  db: D1Database,
  eventId: string,
  record: StatusRecord,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO flood_evacuation_status (event_id, person_id, version, status,
         evacuation_location_id, elsewhere_note, staying_reason, unreachable_note,
         effective_at, entered_at, entered_by, service_unit_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      eventId,
      record.personId,
      record.version,
      record.status,
      record.evacuationLocationId,
      record.elsewhereNote,
      record.stayingReason,
      record.unreachableNote,
      record.effectiveAt,
      record.enteredAt,
      record.enteredBy,
      record.serviceUnitId,
    );
}

/** An Evacuation Location (GLOSSARY): a named place people are taken to. */
export interface EvacuationLocationRow {
  locationId: string;
  name: string;
  villageCode: string;
}

/** Every Evacuation Location. They are seeded until staff manage them (#40). */
export async function listEvacuationLocations(db: D1Database): Promise<EvacuationLocationRow[]> {
  const { results } = await db
    .prepare(
      `SELECT location_id AS locationId, name, village_code AS villageCode
         FROM flood_evacuation_location ORDER BY village_code, name, location_id`,
    )
    .all<EvacuationLocationRow>();
  return results;
}

/** From when the earliest status recorded in the event is, or null while there is none. */
export const earliestStatusAt = (db: D1Database, eventId: string): Promise<string | null> =>
  db
    .prepare('SELECT MIN(effective_at) AS at FROM flood_evacuation_status WHERE event_id = ?')
    .bind(eventId)
    .first<string | null>('at');
