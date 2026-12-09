import type { VerifiedIdentity } from '../authentication/verified-identity';

export interface SignedInAccount {
  userId: string;
  displayName: string;
  status: 'approved' | 'suspended';
  permissionSets: string[];
}

/** Loaded on every request; nothing about the account is cached (ADR-0020). */
export async function findAccountByIdentity(
  db: D1Database,
  identity: VerifiedIdentity,
): Promise<SignedInAccount | undefined> {
  const row = await db
    .prepare(
      `SELECT a.user_id, a.display_name, a.status,
              (SELECT json_group_array(g.permission_set)
                 FROM platform_permission_set_grant g
                WHERE g.user_id = a.user_id) AS permission_sets
         FROM platform_external_identity i
         JOIN platform_user_account a ON a.user_id = i.user_id
        WHERE i.issuer = ? AND i.subject = ?`,
    )
    .bind(identity.issuer, identity.subject)
    .first<{
      user_id: string;
      display_name: string;
      status: 'approved' | 'suspended';
      permission_sets: string;
    }>();
  return row
    ? {
        userId: row.user_id,
        displayName: row.display_name,
        status: row.status,
        permissionSets: JSON.parse(row.permission_sets) as string[],
      }
    : undefined;
}
