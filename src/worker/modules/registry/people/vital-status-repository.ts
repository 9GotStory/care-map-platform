import type { VitalStatus } from '@shared/schemas/person';
import type { ExpectedRefusal } from '../../../platform/transactions';
import type { RecordedRow } from './person-repository';

/** The operation that changed a Vital Status; null for the one a registration began with. */
export type VitalStatusOperation = 'death_report' | 'death_confirmation' | 'death_correction';

/** A version of a Person's Vital Status, as recorded. */
export interface VitalStatusVersion extends RecordedRow {
  version: number;
  status: VitalStatus;
  effectiveFrom: string;
  source: string;
  operation: VitalStatusOperation | null;
  reason: string | null;
}

/** Every version of the Person's Vital Status, the first first. */
export async function vitalStatusVersions(
  db: D1Database,
  personId: string,
): Promise<VitalStatusVersion[]> {
  const { results } = await db
    .prepare(
      `SELECT version, status, effective_from AS effectiveFrom, source, operation, reason,
              recorded_at AS recordedAt, recorded_by AS recordedBy
         FROM registry_vital_status_version WHERE person_id = ? ORDER BY version`,
    )
    .bind(personId)
    .all<VitalStatusVersion>();
  return results;
}

/** The version the Person's next Vital Status takes. */
export const nextVitalStatusVersion = async (db: D1Database, personId: string) =>
  ((await vitalStatusVersions(db, personId)).at(-1)?.version ?? 0) + 1;

/** Whether a death confirmed for the Person still stands, and was not corrected since. */
export const deathStands = async (db: D1Database, personId: string) =>
  (await vitalStatusVersions(db, personId)).at(-1)?.status === 'deceased';

/** The Person's next Vital Status. */
export function vitalStatusStatement(
  db: D1Database,
  personId: string,
  next: VitalStatusVersion,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_vital_status_version (person_id, version, status, effective_from,
         recorded_at, recorded_by, source, operation, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      personId,
      next.version,
      next.status,
      next.effectiveFrom,
      next.recordedAt,
      next.recordedBy,
      next.source,
      next.operation,
      next.reason,
    );
}

/** Another operation wrote the Person's Vital Status first; this one is not saved. */
export const VITAL_STATUS_CHANGED: ExpectedRefusal = {
  matches: /UNIQUE constraint failed: registry_vital_status_version\./,
  code: 'VITAL_STATUS_CHANGED',
  message: 'The Vital Status changed while this was being recorded',
};
