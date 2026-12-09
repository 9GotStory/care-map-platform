/** Arranges synthetic User Accounts for API tests (no admin screens exist yet). */
export interface SeededAccount {
  userId: string;
  displayName: string;
  status: 'approved' | 'suspended';
  issuer: string;
  subject: string;
}

export async function seedAccount(db: D1Database, account: SeededAccount): Promise<void> {
  await db.batch([
    db
      .prepare('INSERT INTO platform_user_account (user_id, display_name, status) VALUES (?, ?, ?)')
      .bind(account.userId, account.displayName, account.status),
    db
      .prepare('INSERT INTO platform_external_identity (issuer, subject, user_id) VALUES (?, ?, ?)')
      .bind(account.issuer, account.subject, account.userId),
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
