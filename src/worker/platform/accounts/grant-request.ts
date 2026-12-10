import type { Access } from '@shared/schemas/access';

/** What a request asks for: a change of access, or reactivating a suspended account. */
export type GrantRequestKind = 'access' | 'reactivation';

export interface NewGrantRequest {
  requestId: string;
  userId: string;
  kind: GrantRequestKind;
  proposedAccess: Access;
  reason: string;
  requestedBy: string;
  requestedAt: string;
}

/** Saves a request that waits for another System Administrator; part of one atomic change. */
export function requestGrantStatement(db: D1Database, request: NewGrantRequest) {
  return db
    .prepare(
      `INSERT INTO platform_grant_request
         (request_id, user_id, kind, proposed_access, reason, requested_by, requested_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      request.requestId,
      request.userId,
      request.kind,
      JSON.stringify(request.proposedAccess),
      request.reason,
      request.requestedBy,
      request.requestedAt,
    );
}

export interface PendingGrantRequest {
  requestId: string;
  kind: GrantRequestKind;
  proposedAccess: Access;
  reason: string;
  requestedBy: { userId: string; displayName: string };
  requestedAt: string;
}

/** The account's request that is still waiting, if any, with who asked. */
export async function findPendingGrantRequest(
  db: D1Database,
  userId: string,
): Promise<PendingGrantRequest | undefined> {
  const row = await db
    .prepare(
      `SELECT r.request_id, r.kind, r.proposed_access, r.reason, r.requested_by,
              a.display_name AS requested_by_name, r.requested_at
         FROM platform_grant_request r
         JOIN platform_user_account a ON a.user_id = r.requested_by
        WHERE r.user_id = ? AND r.status = 'pending'`,
    )
    .bind(userId)
    .first<{
      request_id: string;
      kind: GrantRequestKind;
      proposed_access: string;
      reason: string;
      requested_by: string;
      requested_by_name: string;
      requested_at: string;
    }>();
  return row
    ? {
        requestId: row.request_id,
        kind: row.kind,
        proposedAccess: JSON.parse(row.proposed_access) as Access,
        reason: row.reason,
        requestedBy: { userId: row.requested_by, displayName: row.requested_by_name },
        requestedAt: row.requested_at,
      }
    : undefined;
}

/** The accounts that have a request waiting. */
export async function accountsWithPendingGrantRequest(db: D1Database): Promise<Set<string>> {
  const { results } = await db
    .prepare("SELECT user_id FROM platform_grant_request WHERE status = 'pending'")
    .all<{ user_id: string }>();
  return new Set(results.map((row) => row.user_id));
}

export interface GrantDecision {
  requestId: string;
  decidedBy: string;
  decidedAt: string;
  reason: string;
}

/** Closes a still-pending request with its decision; part of one atomic change. */
export function decideGrantStatement(
  db: D1Database,
  outcome: 'approved' | 'rejected',
  decision: GrantDecision,
) {
  return db
    .prepare(
      `UPDATE platform_grant_request
          SET status = ?, decided_by = ?, decided_at = ?, decision_reason = ?
        WHERE request_id = ? AND status = 'pending'`,
    )
    .bind(outcome, decision.decidedBy, decision.decidedAt, decision.reason, decision.requestId);
}
