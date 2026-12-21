import type { VerifiedIdentity } from '../authentication/verified-identity';
import type { BoundedGrant } from '../authorization/authorization';
import {
  PERMISSION_SETS,
  type Access,
  type HeldPermissionSet,
  type PermissionSet,
  type RoleAssignment,
} from '@shared/schemas/access';
import type { AccountStatus } from '@shared/schemas/accounts';
import type { PendingSignIn } from './pending-sign-in';

export interface SignedInAccount {
  userId: string;
  displayName: string;
  status: AccountStatus;
  roles: RoleAssignment[];
  permissionSets: HeldPermissionSet[];
  lastSignInAt: string | null;
  /** Moves on with every change to status, roles, permission sets or sign-ins (ADR-0038). */
  accessVersion: number;
  /** Set for a Module's routes: the bounded grants in force in that Module (#115). */
  boundedGrants?: readonly BoundedGrant[];
}

interface AccessRow {
  user_id: string;
  display_name: string;
  status: AccountStatus;
  roles: string;
  permission_sets: string;
  last_sign_in_at: string | null;
  access_version: number;
}

/** Roles and permission sets of `a.user_id`, as JSON, in a stable order. */
export const ACCESS_COLUMNS = `a.user_id, a.display_name, a.status, a.last_sign_in_at, a.access_version,
  (SELECT json_group_array(json(r.assignment)) FROM (
     SELECT CASE WHEN service_unit_id IS NULL THEN json_object('role', role)
                 ELSE json_object('role', role, 'serviceUnitId', service_unit_id) END AS assignment
       FROM platform_role_assignment WHERE user_id = a.user_id ORDER BY role) r) AS roles,
  (SELECT json_group_array(g.permission_set) FROM (
     SELECT permission_set FROM platform_permission_set_grant
      WHERE user_id = a.user_id ORDER BY permission_set) g) AS permission_sets`;

export function accountFromRow(row: AccessRow): SignedInAccount {
  return {
    userId: row.user_id,
    displayName: row.display_name,
    status: row.status,
    roles: JSON.parse(row.roles) as RoleAssignment[],
    permissionSets: JSON.parse(row.permission_sets) as HeldPermissionSet[],
    lastSignInAt: row.last_sign_in_at,
    accessVersion: row.access_version,
  };
}

/** Loaded on every request; nothing about the account is cached (ADR-0020). */
export async function findAccountByIdentity(
  db: D1Database,
  identity: VerifiedIdentity,
): Promise<SignedInAccount | undefined> {
  const row = await db
    .prepare(
      `SELECT ${ACCESS_COLUMNS}
         FROM platform_external_identity i
         JOIN platform_user_account a ON a.user_id = i.user_id
        WHERE i.issuer = ? AND i.subject = ?`,
    )
    .bind(identity.issuer, identity.subject)
    .first<AccessRow>();
  return row ? accountFromRow(row) : undefined;
}

export async function findAccount(
  db: D1Database,
  userId: string,
): Promise<SignedInAccount | undefined> {
  const row = await db
    .prepare(`SELECT ${ACCESS_COLUMNS} FROM platform_user_account a WHERE a.user_id = ?`)
    .bind(userId)
    .first<AccessRow>();
  return row ? accountFromRow(row) : undefined;
}

export async function listAccounts(db: D1Database): Promise<SignedInAccount[]> {
  const { results } = await db
    .prepare(
      `SELECT ${ACCESS_COLUMNS} FROM platform_user_account a ORDER BY a.display_name, a.user_id`,
    )
    .all<AccessRow>();
  return results.map(accountFromRow);
}

/**
 * The display names of these accounts, for showing who recorded something (#12).
 * A platform port: Modules name people only by User ID and read names through here.
 */
export async function displayNamesOf(
  db: D1Database,
  userIds: readonly string[],
): Promise<Map<string, string>> {
  const { results } = await db
    .prepare(
      `SELECT user_id AS userId, display_name AS displayName FROM platform_user_account
        WHERE user_id IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify([...new Set(userIds)]))
    .all<{ userId: string; displayName: string }>();
  return new Map(results.map((row) => [row.userId, row.displayName]));
}

/** Records the sign-in on the account when the provider signed the person in after the last one recorded. */
export async function noteSignIn(
  db: D1Database,
  account: SignedInAccount,
  identity: VerifiedIdentity,
): Promise<void> {
  if (identity.signedInAt === undefined) return;
  const signedInAt = new Date(identity.signedInAt).toISOString();
  if (account.lastSignInAt !== null && account.lastSignInAt >= signedInAt) return;
  await db
    .prepare(
      `UPDATE platform_user_account SET last_sign_in_at = ?
        WHERE user_id = ? AND (last_sign_in_at IS NULL OR last_sign_in_at < ?)`,
    )
    .bind(signedInAt, account.userId, signedInAt)
    .run();
}

/** The sign-ins bound to an account, in a stable order. */
export async function listIdentities(
  db: D1Database,
  userId: string,
): Promise<{ issuer: string; subject: string }[]> {
  const { results } = await db
    .prepare(
      'SELECT issuer, subject FROM platform_external_identity WHERE user_id = ? ORDER BY issuer, subject',
    )
    .bind(userId)
    .all<{ issuer: string; subject: string }>();
  return results;
}

/** A new, approved account; part of one atomic change. */
export function createAccountStatement(db: D1Database, userId: string, displayName: string) {
  return db
    .prepare(
      "INSERT INTO platform_user_account (user_id, display_name, status) VALUES (?, ?, 'approved')",
    )
    .bind(userId, displayName);
}

/** Suspends or reactivates the account; part of one atomic change. */
export function setStatusStatement(db: D1Database, userId: string, status: AccountStatus) {
  return db
    .prepare('UPDATE platform_user_account SET status = ? WHERE user_id = ?')
    .bind(status, userId);
}

const isGrantable = (set: HeldPermissionSet): set is PermissionSet =>
  (PERMISSION_SETS as readonly string[]).includes(set);

/** The access account management deals in: the roles and the permission sets it may grant. */
export function grantableAccess(
  account: Pick<SignedInAccount, 'roles' | 'permissionSets'>,
): Access {
  return { roles: account.roles, permissionSets: account.permissionSets.filter(isGrantable) };
}

/**
 * Replaces the account's roles and the permission sets account management may
 * grant; a set it cannot grant stays as it is. Part of one atomic change.
 */
export function replaceAccessStatements(db: D1Database, userId: string, access: Access) {
  return [
    db.prepare('DELETE FROM platform_role_assignment WHERE user_id = ?').bind(userId),
    db
      .prepare(
        `DELETE FROM platform_permission_set_grant
          WHERE user_id = ? AND permission_set IN (${PERMISSION_SETS.map(() => '?').join(', ')})`,
      )
      .bind(userId, ...PERMISSION_SETS),
    ...access.roles.map((assignment) =>
      db
        .prepare(
          'INSERT INTO platform_role_assignment (user_id, role, service_unit_id) VALUES (?, ?, ?)',
        )
        .bind(
          userId,
          assignment.role,
          'serviceUnitId' in assignment ? assignment.serviceUnitId : null,
        ),
    ),
    ...access.permissionSets.map((set) =>
      db
        .prepare(
          'INSERT INTO platform_permission_set_grant (user_id, permission_set) VALUES (?, ?)',
        )
        .bind(userId, set),
    ),
  ];
}

/** Binds the pending sign-in to the account and uses its reference up; part of one atomic change. */
export function bindIdentityStatements(
  db: D1Database,
  userId: string,
  pending: Pick<PendingSignIn, 'issuer' | 'subject'>,
) {
  return [
    db
      .prepare('INSERT INTO platform_external_identity (issuer, subject, user_id) VALUES (?, ?, ?)')
      .bind(pending.issuer, pending.subject, userId),
    db
      .prepare('DELETE FROM platform_pending_sign_in WHERE issuer = ? AND subject = ?')
      .bind(pending.issuer, pending.subject),
  ];
}
