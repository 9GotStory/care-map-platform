import type { RegistrationStatus } from '@shared/schemas/person';
import type { ExpectedRefusal } from '../../../platform/transactions';
import { idsLeadingTo } from '../aliases/alias-repository';
import { latest, type RecordedRow } from './person-repository';

/** The operations that change a Registration Status after registration, kept as its source. */
export const STATUS_OPERATIONS = [
  'moved_out',
  'set_inactive',
  'return_to_active',
  'registered_in_error',
  'error_reversal',
] as const;
export type StatusOperation = (typeof STATUS_OPERATIONS)[number];

/** The operation a version came from; null for the one a registration began with. */
export const statusOperationOf = ({ source }: { source: string }): StatusOperation | null =>
  STATUS_OPERATIONS.find((operation) => operation === source) ?? null;

/** A version of a Person's Registration Status, as recorded. */
export interface RegistrationStatusVersion extends RecordedRow {
  version: number;
  status: RegistrationStatus;
  effectiveFrom: string;
  /** The operation that changed it; any other source, such as registration, began it. */
  source: string;
  reason: string | null;
}

/** Every version of the Person's Registration Status, the first first. */
export async function registrationStatusVersions(
  db: D1Database,
  personId: string,
): Promise<RegistrationStatusVersion[]> {
  const { results } = await db
    .prepare(
      `SELECT version, status, effective_from AS effectiveFrom, source, reason,
              recorded_at AS recordedAt, recorded_by AS recordedBy
         FROM registry_registration_status_version WHERE person_id = ? ORDER BY version`,
    )
    .bind(personId)
    .all<RegistrationStatusVersion>();
  return results;
}

/** The Person's next Registration Status. */
export const registrationStatusStatement = (
  db: D1Database,
  personId: string,
  next: RegistrationStatusVersion & { source: StatusOperation; reason: string },
): D1PreparedStatement =>
  db
    .prepare(
      `INSERT INTO registry_registration_status_version (person_id, version, status, reason,
         effective_from, recorded_at, recorded_by, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      personId,
      next.version,
      next.status,
      next.reason,
      next.effectiveFrom,
      next.recordedAt,
      next.recordedBy,
      next.source,
    );

/**
 * Refuses the change it is part of unless the condition holds by then: it writes nothing
 * otherwise, so never put it last. The row it would write lacks what every status has, so the
 * database refuses it.
 */
const refusedUnless = (db: D1Database, condition: string, binds: readonly unknown[]) =>
  db
    .prepare(
      `INSERT INTO registry_registration_status_version (person_id, version, status,
         effective_from, recorded_at, recorded_by, source)
       SELECT NULL, NULL, NULL, NULL, NULL, NULL, NULL WHERE NOT (${condition})`,
    )
    .bind(...binds);

/** Refuses the change it is part of unless the Registration Status is still this one. */
export const stillHasStatusStatement = (
  db: D1Database,
  personId: string,
  status: RegistrationStatus,
): D1PreparedStatement =>
  refusedUnless(
    db,
    `EXISTS (SELECT 1 FROM registry_registration_status_version r
              WHERE r.person_id = ? AND r.status = ?
                AND ${latest('registry_registration_status_version', 'r')})`,
    [personId, status],
  );

/** How many rows about the Person `?1` a table holds. */
const rowsOf = (table: string) => `(SELECT COUNT(*) FROM ${table} WHERE person_id = ?1)`;

/** The same of a table whose rows end or mark a row of another, which names the Person. */
const rowsThrough = (table: string, marked: string, key: string) =>
  `(SELECT COUNT(*) FROM ${table} x JOIN ${marked} y ON y.${key} = x.${key} WHERE y.person_id = ?1)`;

/** The same under every ID that leads to the Person: where a temporary reason may be recorded. */
const rowsOfEveryId = (table: string) =>
  `(SELECT COUNT(*) FROM ${table} WHERE person_id IN ${idsLeadingTo('person', '?1')})`;

/**
 * How many rows say where the Person `?1` lives, who cares for them and what explains the
 * registration. Every table is append-only, so the same counts mean that none of it has changed.
 */
const CONDITIONS = [
  rowsOf('registry_residence_version'),
  rowsOf('registry_residence_end'),
  rowsOf('registry_care_responsibility_version'),
  rowsOf('registry_supporting_care_unit'),
  rowsThrough('registry_supporting_care_unit_end', 'registry_supporting_care_unit', 'entry_id'),
  rowsOf('registry_vulnerability_membership_version'),
  rowsOf('registry_adl_assessment'),
  rowsThrough('registry_adl_assessment_error', 'registry_adl_assessment', 'assessment_id'),
  rowsOfEveryId('registry_temporary_reason'),
  rowsOfEveryId('registry_temporary_reason_end'),
].join(` || '/' || `);

/** What a change of status is decided on, read before it is decided. */
export async function conditionsSeen(db: D1Database, personId: string): Promise<string> {
  const row = await db
    .prepare(`SELECT ${CONDITIONS} AS seen`)
    .bind(personId)
    .first<{ seen: string }>();
  return row?.seen ?? '';
}

/** Refuses the change it is part of once anything it was decided on has changed. */
export const conditionsUnchangedStatement = (
  db: D1Database,
  personId: string,
  seen: string,
): D1PreparedStatement => refusedUnless(db, `${CONDITIONS} = ?2`, [personId, seen]);

/** Another operation changed the status, or what it was decided on, first; this one is not saved. */
export const REGISTRATION_STATUS_CHANGED_MEANWHILE: ExpectedRefusal = {
  matches: /(UNIQUE|NOT NULL) constraint failed: registry_registration_status_version\./,
  code: 'REGISTRATION_STATUS_CHANGED',
  message: 'The Person changed while this was being recorded; read them again',
};
