import type { PriorityLevel } from '@shared/schemas/evacuation-priority';
import { byCanonicalId, type CanonicalByRecordedId } from '../recorded-ids';

/** One row of a Person's Priority Override history in one event: an override gives a level, a withdrawal none. */
export type OverrideRecord = {
  personId: string;
  version: number;
  reason: string;
  enteredAt: string;
  enteredBy: string;
  /** None when the District Health Office made it. */
  serviceUnitId: string | null;
} & ({ kind: 'override'; level: PriorityLevel } | { kind: 'withdrawal'; level: null });

/** An override in force: the latest row of a Person's history, when it is not a withdrawal. */
export type OverrideInForce = Extract<OverrideRecord, { kind: 'override' }>;

/** The whole history of these Persons in this event, in the order it was entered. */
export async function overrideRecordsOf(
  db: D1Database,
  eventId: string,
  ids: CanonicalByRecordedId,
): Promise<OverrideRecord[]> {
  const { results } = await db
    .prepare(
      `SELECT person_id AS personId, version, kind, level, reason, entered_at AS enteredAt,
              entered_by AS enteredBy, service_unit_id AS serviceUnitId
         FROM flood_priority_override
        WHERE event_id = ? AND person_id IN (SELECT value FROM json_each(?))
        ORDER BY entered_at, version`,
    )
    .bind(eventId, JSON.stringify([...ids.keys()]))
    .all<OverrideRecord>();
  return byCanonicalId(results, ids);
}

/** The override in force for each of these Persons in this event, if any: overrides never cross events. */
export async function overridesInForce(
  db: D1Database,
  eventId: string,
  ids: CanonicalByRecordedId,
): Promise<Map<string, OverrideInForce>> {
  const latest = new Map<string, OverrideRecord>();
  for (const record of await overrideRecordsOf(db, eventId, ids)) {
    latest.set(record.personId, record);
  }
  const inForce = new Map<string, OverrideInForce>();
  for (const [personId, record] of latest) {
    if (record.kind === 'override') inForce.set(personId, record);
  }
  return inForce;
}

/** Adds one row to a Person's history; the database refuses one on a version already taken. */
export function overrideStatement(
  db: D1Database,
  eventId: string,
  record: OverrideRecord,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO flood_priority_override (event_id, person_id, version, kind, level, reason,
         entered_at, entered_by, service_unit_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      eventId,
      record.personId,
      record.version,
      record.kind,
      record.level,
      record.reason,
      record.enteredAt,
      record.enteredBy,
      record.serviceUnitId,
    );
}
