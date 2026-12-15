import { latest, type RecordedRow } from './person-repository';

/**
 * Transfer requests (#20; Spec #4, Transfer Request): made from the person page and
 * decided by the District Health Office (#59). Append-only.
 */

export interface TransferRequestRow extends RecordedRow {
  requestingUnitId: string;
  requestingUnitName: string;
  receivingUnitId: string;
  receivingUnitName: string;
  reason: string;
}

/** The Person's pending Transfer request, if any: their latest one, which nothing has decided yet. */
export async function pendingTransferRequest(
  db: D1Database,
  personId: string,
): Promise<TransferRequestRow | null> {
  const nameOf = (alias: string, column: string) => `
    JOIN registry_service_unit_version ${alias}
      ON ${alias}.service_unit_id = t.${column}
     AND ${latest('registry_service_unit_version', alias, 'service_unit_id')}`;
  return db
    .prepare(
      `SELECT t.requesting_service_unit_id AS requestingUnitId,
              asking.name AS requestingUnitName,
              t.receiving_service_unit_id AS receivingUnitId, receiving.name AS receivingUnitName,
              t.reason, t.requested_at AS recordedAt, t.requested_by AS recordedBy
         FROM registry_transfer_request t
         ${nameOf('asking', 'requesting_service_unit_id')}
         ${nameOf('receiving', 'receiving_service_unit_id')}
        WHERE t.person_id = ?
        ORDER BY t.sequence DESC LIMIT 1`,
    )
    .bind(personId)
    .first<TransferRequestRow>();
}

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
