/** Arranges synthetic User Accounts for API tests. */
export interface SeededAccount {
  userId: string;
  displayName: string;
  status: 'approved' | 'suspended';
  issuer: string;
  subject: string;
  permissionSets?: string[];
  roles?: { role: string; serviceUnitId?: string }[];
}

export async function seedAccount(db: D1Database, account: SeededAccount): Promise<void> {
  await db.batch([
    db
      .prepare('INSERT INTO platform_user_account (user_id, display_name, status) VALUES (?, ?, ?)')
      .bind(account.userId, account.displayName, account.status),
    db
      .prepare('INSERT INTO platform_external_identity (issuer, subject, user_id) VALUES (?, ?, ?)')
      .bind(account.issuer, account.subject, account.userId),
    ...(account.roles ?? []).map((assignment) =>
      db
        .prepare(
          'INSERT INTO platform_role_assignment (user_id, role, service_unit_id) VALUES (?, ?, ?)',
        )
        .bind(account.userId, assignment.role, assignment.serviceUnitId ?? null),
    ),
    ...(account.permissionSets ?? []).map((set) =>
      db
        .prepare(
          'INSERT INTO platform_permission_set_grant (user_id, permission_set) VALUES (?, ?)',
        )
        .bind(account.userId, set),
    ),
  ]);
}

export async function setAccountStatus(
  db: D1Database,
  userId: string,
  status: 'approved' | 'suspended',
): Promise<void> {
  await db
    .prepare('UPDATE platform_user_account SET status = ? WHERE user_id = ?')
    .bind(status, userId)
    .run();
}

/** Moves a Service Unit Staff member's role to another unit, as account management would. */
export async function moveToServiceUnit(
  db: D1Database,
  userId: string,
  serviceUnitId: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE platform_role_assignment SET service_unit_id = ?
        WHERE user_id = ? AND role = 'service_unit_staff'`,
    )
    .bind(serviceUnitId, userId)
    .run();
}
