import type { Access } from '@shared/schemas/access';
import type { SignedInAccount } from './account-repository';

/** The account's status and access, as one comparable value. */
export function accountState(account: SignedInAccount): string {
  return JSON.stringify({
    status: account.status,
    roles: account.roles,
    permissionSets: account.permissionSets,
  });
}

/**
 * What a request asks for: a change of access, reactivating a suspended account,
 * or linking a further sign-in to an account that holds a guarded grant.
 */
export type GrantRequestKind = 'access' | 'reactivation' | 'identity';

/** The sign-in an identity request would link. */
export interface RequestedIdentity {
  issuer: string;
  subject: string;
}

export interface NewGrantRequest {
  requestId: string;
  userId: string;
  kind: GrantRequestKind;
  proposedAccess: Access;
  /** The account as it stood when the request was made. */
  baseState: string;
  /** Only for an identity request. */
  identity?: RequestedIdentity;
  reason: string;
  requestedBy: string;
  requestedAt: string;
}

/** Saves a request that waits for another System Administrator; part of one atomic change. */
export function requestGrantStatement(db: D1Database, request: NewGrantRequest) {
  return db
    .prepare(
      `INSERT INTO platform_grant_request
         (request_id, user_id, kind, proposed_access, base_state, identity_issuer,
          identity_subject, reason, requested_by, requested_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      request.requestId,
      request.userId,
      request.kind,
      JSON.stringify(request.proposedAccess),
      request.baseState,
      request.identity?.issuer ?? null,
      request.identity?.subject ?? null,
      request.reason,
      request.requestedBy,
      request.requestedAt,
    );
}

interface PendingGrantRequestBase {
  requestId: string;
  proposedAccess: Access;
  baseState: string;
  reason: string;
  requestedBy: { userId: string; displayName: string };
  requestedAt: string;
}

export type PendingGrantRequest = PendingGrantRequestBase &
  ({ kind: 'access' | 'reactivation' } | { kind: 'identity'; identity: RequestedIdentity });

/** The account's request that is still waiting, if any, with who asked. */
export async function findPendingGrantRequest(
  db: D1Database,
  userId: string,
): Promise<PendingGrantRequest | undefined> {
  const row = await db
    .prepare(
      `SELECT r.request_id, r.kind, r.proposed_access, r.base_state, r.identity_issuer,
              r.identity_subject, r.reason, r.requested_by,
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
      base_state: string;
      identity_issuer: string | null;
      identity_subject: string | null;
      reason: string;
      requested_by: string;
      requested_by_name: string;
      requested_at: string;
    }>();
  if (!row) return undefined;
  const base: PendingGrantRequestBase = {
    requestId: row.request_id,
    proposedAccess: JSON.parse(row.proposed_access) as Access,
    baseState: row.base_state,
    reason: row.reason,
    requestedBy: { userId: row.requested_by, displayName: row.requested_by_name },
    requestedAt: row.requested_at,
  };
  return row.kind === 'identity'
    ? {
        ...base,
        kind: 'identity',
        identity: { issuer: row.identity_issuer ?? '', subject: row.identity_subject ?? '' },
      }
    : { ...base, kind: row.kind };
}

/** The accounts that have a request waiting. */
export async function accountsWithPendingGrantRequest(db: D1Database): Promise<Set<string>> {
  const { results } = await db
    .prepare("SELECT user_id FROM platform_grant_request WHERE status = 'pending'")
    .all<{ user_id: string }>();
  return new Set(results.map((row) => row.user_id));
}

export interface GrantDecisionRecord {
  requestId: string;
  decidedBy: string;
  decidedAt: string;
  reason: string;
}

/**
 * Closes the request with its decision; part of one atomic change. If the request
 * was decided meanwhile, the database aborts the whole change (migration 0004).
 */
export function decideGrantStatement(
  db: D1Database,
  outcome: 'approved' | 'rejected',
  decision: GrantDecisionRecord,
) {
  return db
    .prepare(
      `UPDATE platform_grant_request
          SET status = ?, decided_by = ?, decided_at = ?, decision_reason = ?
        WHERE request_id = ?`,
    )
    .bind(outcome, decision.decidedBy, decision.decidedAt, decision.reason, decision.requestId);
}
