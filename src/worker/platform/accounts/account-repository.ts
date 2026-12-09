import type { VerifiedIdentity } from '../authentication/verified-identity';
import type { PermissionSet, RoleAssignment } from '@shared/schemas/access';

export interface SignedInAccount {
  userId: string;
  displayName: string;
  status: 'approved' | 'suspended';
  roles: RoleAssignment[];
  permissionSets: PermissionSet[];
  lastSignInAt: string | null;
}

interface AccessRow {
  user_id: string;
  display_name: string;
  status: 'approved' | 'suspended';
  roles: string;
  permission_sets: string;
  last_sign_in_at: string | null;
}

/** Roles and permission sets of `a.user_id`, as JSON, in a stable order. */
export const ACCESS_COLUMNS = `a.user_id, a.display_name, a.status, a.last_sign_in_at,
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
    permissionSets: JSON.parse(row.permission_sets) as PermissionSet[],
    lastSignInAt: row.last_sign_in_at,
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
