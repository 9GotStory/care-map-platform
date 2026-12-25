import type { TransferCancellation, TransferOutcome } from '@shared/schemas/work-queues';
import { idsLeadingTo } from '../aliases/alias-repository';
import { latest, type RecordedRow } from './person-repository';

/**
 * Transfer requests (#20; Spec #4, Transfer Request): made from the person page and
 * decided by the District Health Office (#59). A request and its outcome are both append-only.
 */

export interface TransferRequestRow extends RecordedRow {
  requestId: string;
  requestingUnitId: string;
  requestingUnitName: string;
  receivingUnitId: string;
  receivingUnitName: string;
  reason: string;
}

/** The current name of the unit in this column, joined as `alias`. */
export const unitNamed = (alias: string, column: string) => `
  JOIN registry_service_unit_version ${alias}
    ON ${alias}.service_unit_id = ${column}
   AND ${latest('registry_service_unit_version', alias, 'service_unit_id')}`;

/** A request `t` nothing has decided, withdrawn or cancelled yet. */
const PENDING = `NOT EXISTS (SELECT 1 FROM registry_transfer_outcome d
                              WHERE d.request_id = t.request_id)`;

/**
 * The pending Transfer requests for the Person, the first asked first: at most one, or one for
 * each ID merged into theirs (#113).
 */
export async function pendingTransferRequests(
  db: D1Database,
  personId: string,
): Promise<TransferRequestRow[]> {
  const { results } = await db
    .prepare(
      `SELECT t.request_id AS requestId, t.requesting_service_unit_id AS requestingUnitId,
              asking.name AS requestingUnitName,
              t.receiving_service_unit_id AS receivingUnitId, receiving.name AS receivingUnitName,
              t.reason, t.requested_at AS recordedAt, t.requested_by AS recordedBy
         FROM registry_transfer_request t
         ${unitNamed('asking', 't.requesting_service_unit_id')}
         ${unitNamed('receiving', 't.receiving_service_unit_id')}
        WHERE t.person_id IN ${idsLeadingTo('person', '?1')} AND ${PENDING}
        ORDER BY t.requested_at, t.request_id`,
    )
    .bind(personId)
    .all<TransferRequestRow>();
  return results;
}

/** The first of them, which is decided first; null when nothing is pending. */
export const pendingTransferRequest = async (
  db: D1Database,
  personId: string,
): Promise<TransferRequestRow | null> => (await pendingTransferRequests(db, personId))[0] ?? null;

/**
 * Refuses the change it is part of when a request for the Person is still pending by then: it
 * writes nothing otherwise, so never put it last. The row it would write lacks what every outcome
 * has, so the database refuses it.
 */
export const noTransferPendingStatement = (db: D1Database, personId: string): D1PreparedStatement =>
  db
    .prepare(
      `INSERT INTO registry_transfer_outcome (request_id, outcome, decided_at, decided_by)
       SELECT NULL, NULL, NULL, NULL
        WHERE EXISTS (SELECT 1 FROM registry_transfer_request t
                       WHERE t.person_id IN ${idsLeadingTo('person', '?1')} AND ${PENDING})`,
    )
    .bind(personId);

/** How many Transfers were ever requested for the Person, decided or not: the next takes the next number. */
export async function transferRequestCount(db: D1Database, personId: string): Promise<number> {
  const row = await db
    .prepare('SELECT COUNT(*) AS n FROM registry_transfer_request WHERE person_id = ?')
    .bind(personId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

export function transferRequestStatement(
  db: D1Database,
  request: RecordedRow & {
    requestId: string;
    personId: string;
    sequence: number;
    currentUnitId: string;
    receivingUnitId: string;
    requestingUnitId: string;
    reason: string;
  },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_transfer_request (request_id, person_id, sequence,
         current_service_unit_id, receiving_service_unit_id, requesting_service_unit_id,
         reason, requested_at, requested_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      request.requestId,
      request.personId,
      request.sequence,
      request.currentUnitId,
      request.receivingUnitId,
      request.requestingUnitId,
      request.reason,
      request.recordedAt,
      request.recordedBy,
    );
}

/** What became of a Transfer request: a decision states why, a cancellation what caused it. */
export type TransferResolution = RecordedRow & { requestId: string } & (
    | { outcome: Exclude<TransferOutcome, 'cancelled'>; reason: string }
    | { outcome: 'cancelled'; cancelledBecause: TransferCancellation }
  );

export function transferOutcomeStatement(
  db: D1Database,
  resolution: TransferResolution,
): D1PreparedStatement {
  const cancelled = resolution.outcome === 'cancelled';
  return db
    .prepare(
      `INSERT INTO registry_transfer_outcome (request_id, outcome, reason, cancelled_because,
         decided_at, decided_by) VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      resolution.requestId,
      resolution.outcome,
      cancelled ? null : resolution.reason,
      cancelled ? resolution.cancelledBecause : null,
      resolution.recordedAt,
      resolution.recordedBy,
    );
}
