/** What a System Administrator does to another User Account, or to their own. */
export type AccountAction = 'add_account' | 'change_account' | 'close_account' | 'reopen_account';

interface AuditEntry {
  userAccountId: number;
  action: 'sign_in' | 'signed_in_request' | 'manage_accounts';
  outcome: 'allowed' | 'refused';
}

/** Throws when the entry cannot be written: the caller must then give nothing. */
export async function recordAuditEntry(db: D1Database, entry: AuditEntry): Promise<void> {
  await db
    .prepare('INSERT INTO audit_log (user_account_id, action, outcome) VALUES (?, ?, ?)')
    .bind(entry.userAccountId, entry.action, entry.outcome)
    .run();
}

/**
 * The entry of an action on the User Account that `where` finds, or none when it finds none. To go in
 * one batch with the action itself, so that neither is there without the other.
 */
export function accountEntryStatement(
  db: D1Database,
  administratorId: number,
  action: AccountAction,
  where: string,
  values: (string | number)[],
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO audit_log (user_account_id, action, outcome, target_user_account_id)
       SELECT ?, ?, 'allowed', id FROM user_account WHERE ${where}`,
    )
    .bind(administratorId, action, ...values);
}
