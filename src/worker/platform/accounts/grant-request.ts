import type { Access } from '@shared/schemas/access';
import { signInReference } from './sign-in-reference';
/**
 * What a request asks for: a change of access, reactivating a suspended account,
 * or linking a further sign-in to an account that holds a guarded grant.
 */
export type GrantRequestKind = 'access' | 'reactivation' | 'identity';

/** The sign-in an identity request would link. */
export interface RequestedIdentity {
  issuer: string;
  subject: string;
  /** The email the sign-in carried, which the System Administrator's email matched. */
  email: string | null;
}

export interface NewGrantRequest {
  requestId: string;
  userId: string;
  kind: GrantRequestKind;
  proposedAccess: Access;
  /** The account's version when the request was made. */
  baseVersion: number;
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
         (request_id, user_id, kind, proposed_access, base_version, identity_issuer,
          identity_subject, identity_email, reason, requested_by, requested_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      request.requestId,
      request.userId,
      request.kind,
      JSON.stringify(request.proposedAccess),
      request.baseVersion,
      request.identity?.issuer ?? null,
      request.identity?.subject ?? null,
      request.identity?.email ?? null,
      request.reason,
      request.requestedBy,
      request.requestedAt,
    );
}

export type GrantRequestStatus = 'pending' | 'approved' | 'rejected';

interface GrantRequestBase {
  requestId: string;
  status: GrantRequestStatus;
  proposedAccess: Access;
  baseVersion: number;
  reason: string;
  requestedBy: { userId: string; displayName: string };
  requestedAt: string;
}

export type GrantRequest = GrantRequestBase &
  ({ kind: 'access' | 'reactivation' } | { kind: 'identity'; identity: RequestedIdentity });

const REQUEST_SELECT = `
  SELECT r.request_id, r.status, r.kind, r.proposed_access, r.base_version, r.identity_issuer,
         r.identity_subject, r.identity_email, r.reason, r.requested_by,
         a.display_name AS requested_by_name, r.requested_at
    FROM platform_grant_request r
    JOIN platform_user_account a ON a.user_id = r.requested_by`;

/**
 * One of the account's requests, with who asked: the one still waiting, or the
 * one with this ID, whatever its status.
 */
export async function findGrantRequest(
  db: D1Database,
  userId: string,
  which: 'pending' | { requestId: string },
): Promise<GrantRequest | undefined> {
  const statement =
    which === 'pending'
      ? db.prepare(`${REQUEST_SELECT} WHERE r.user_id = ? AND r.status = 'pending'`).bind(userId)
      : db
          .prepare(`${REQUEST_SELECT} WHERE r.user_id = ? AND r.request_id = ?`)
          .bind(userId, which.requestId);
  const row = await statement.first<{
    request_id: string;
    status: GrantRequestStatus;
    kind: GrantRequestKind;
    proposed_access: string;
    base_version: number;
    identity_issuer: string | null;
    identity_subject: string | null;
    identity_email: string | null;
    reason: string;
    requested_by: string;
    requested_by_name: string;
    requested_at: string;
  }>();
  if (!row) return undefined;
  const base: GrantRequestBase = {
    requestId: row.request_id,
    status: row.status,
    proposedAccess: JSON.parse(row.proposed_access) as Access,
    baseVersion: row.base_version,
    reason: row.reason,
    requestedBy: { userId: row.requested_by, displayName: row.requested_by_name },
    requestedAt: row.requested_at,
  };
  return row.kind === 'identity'
    ? {
        ...base,
        kind: 'identity',
        identity: {
          issuer: row.identity_issuer ?? '',
          subject: row.identity_subject ?? '',
          email: row.identity_email,
        },
      }
    : { ...base, kind: row.kind };
}

/**
 * What a System Administrator sees of a waiting request: what it would do, who
 * asked, when and why, and for a sign-in its reference, never its subject.
 */
export async function grantRequestView(request: GrantRequest) {
  return {
    requestId: request.requestId,
    kind: request.kind,
    proposedAccess: request.proposedAccess,
    reason: request.reason,
    requestedBy: request.requestedBy,
    requestedAt: request.requestedAt,
    ...(request.kind === 'identity' && {
      identity: {
        issuer: request.identity.issuer,
        signInReference: await signInReference(request.identity),
        email: request.identity.email,
      },
    }),
  };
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
 * Closes the request with its decision, dropping its copy of any requested
 * sign-in (ADR-0037); part of one atomic change. If the request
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
          SET status = ?, decided_by = ?, decided_at = ?, decision_reason = ?,
              identity_issuer = NULL, identity_subject = NULL, identity_email = NULL
        WHERE request_id = ?`,
    )
    .bind(outcome, decision.decidedBy, decision.decidedAt, decision.reason, decision.requestId);
}
