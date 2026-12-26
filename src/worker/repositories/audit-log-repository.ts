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
