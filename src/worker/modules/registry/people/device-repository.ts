import type { MedicalDevice } from '@shared/schemas/medical-device';
import type { RecordedFact } from './fact-repository';
import type { EndRecorded } from './history-repository';

/**
 * The registry's Medical Device Dependency entries (#16): as recorded, and the
 * rows each named operation writes. Every table is append-only.
 */

export interface DeviceRow extends RecordedFact, EndRecorded {
  entryId: string;
  device: MedicalDevice;
  endedFrom: string | null;
}

/** Every device entry of the Person, the one that began first first. */
export async function deviceEntries(db: D1Database, personId: string): Promise<DeviceRow[]> {
  const { results } = await db
    .prepare(
      `SELECT d.entry_id AS entryId, d.device, d.effective_from AS effectiveFrom,
              d.recorded_at AS recordedAt, d.recorded_by AS recordedBy,
              e.effective_from AS endedFrom, e.recorded_at AS endRecordedAt,
              e.recorded_by AS endRecordedBy
         FROM registry_device_dependency d
         LEFT JOIN registry_device_dependency_end e ON e.entry_id = d.entry_id
        WHERE d.person_id = ?
        ORDER BY d.effective_from, d.recorded_at, d.rowid`,
    )
    .bind(personId)
    .all<DeviceRow>();
  return results;
}

/** How many Medical Device Dependency facts the Person has: each operation adds at least one. */
export async function deviceFactCount(db: D1Database, personId: string): Promise<number> {
  const row = await db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM registry_device_dependency WHERE person_id = ?1)
            + (SELECT COUNT(*) FROM registry_device_dependency_end e
                 JOIN registry_device_dependency d ON d.entry_id = e.entry_id
                WHERE d.person_id = ?1)
            + (SELECT COUNT(*) FROM registry_none_fact_version
                WHERE person_id = ?1 AND subject = 'device') AS n`,
    )
    .bind(personId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

export function deviceStatement(
  db: D1Database,
  entry: RecordedFact & { entryId: string; personId: string; device: MedicalDevice },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_device_dependency (entry_id, person_id, device, effective_from,
         recorded_at, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      entry.entryId,
      entry.personId,
      entry.device,
      entry.effectiveFrom,
      entry.recordedAt,
      entry.recordedBy,
    );
}

export function deviceEndStatement(
  db: D1Database,
  entryId: string,
  fact: RecordedFact,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_device_dependency_end (entry_id, effective_from, recorded_at,
         recorded_by)
       VALUES (?, ?, ?, ?)`,
    )
    .bind(entryId, fact.effectiveFrom, fact.recordedAt, fact.recordedBy);
}
