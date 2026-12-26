interface AuditEntry {
  userAccountId: number;
  /** `sign_in`: proving who one is. `use`: any request of someone signed in. */
  action: 'sign_in' | 'use';
  outcome: 'allowed' | 'refused';
}

/** Throws when the entry cannot be written: the caller must then give nothing. */
export async function recordAuditEntry(db: D1Database, entry: AuditEntry): Promise<void> {
  await db
    .prepare('INSERT INTO audit_log (user_account_id, action, outcome) VALUES (?, ?, ?)')
    .bind(entry.userAccountId, entry.action, entry.outcome)
    .run();
}
