import type { AuditEntryInput, AuditLog } from './audit/audit-log';

/** A state change that could not be committed; nothing of it was saved. */
export class ChangeNotSavedError extends Error {
  constructor(cause: unknown) {
    super('The change was not saved', { cause });
  }
}

export interface Change {
  /** The domain change, possibly across tables with different owners. */
  changes: D1PreparedStatement[];
  audit: AuditLog;
  entry: AuditEntryInput;
  /** Outbox events, once the outbox exists (ticket #11). */
  events?: D1PreparedStatement[];
}

/**
 * The transaction coordinator (ADR-0013, ADR-0029): the domain change, its audit
 * entry and its outbox events are one D1 batch, committed together or not at all
 * (BEH-048).
 */
export async function commitChange(db: D1Database, change: Change): Promise<void> {
  const auditStatement = change.audit.statement(change.entry);
  try {
    await db.batch([...change.changes, auditStatement, ...(change.events ?? [])]);
  } catch (error) {
    throw new ChangeNotSavedError(error);
  }
}
