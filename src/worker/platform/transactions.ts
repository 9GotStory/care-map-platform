import type { ErrorCode } from '@shared/schemas/error-code';
import type { AuditEntryInput, AuditLog } from './audit/audit-log';

/** A state change that could not be committed; nothing of it was saved. */
export class ChangeNotSavedError extends Error {
  constructor(cause: unknown) {
    super('The change was not saved', { cause });
  }
}

/** A change the database refused for a reason the caller expected; nothing of it was saved. */
export class ChangeRefusedError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    cause: unknown,
  ) {
    super(message, { cause });
  }

  readonly status = 409;
}

/** A database refusal the caller expects, matched on the error it raises. */
export interface ExpectedRefusal {
  matches: RegExp;
  code: ErrorCode;
  message: string;
  /** What the Audit Log holds in place of the code, as for any refusal (BEH-050). */
  auditedAs?: string;
}

/**
 * A Module's own change that commits in the same batch as the command it calls through another
 * Module's Public Contract (ADR-0013, #114): what it writes, and what is recorded of it.
 */
export interface ModuleChange {
  changes: readonly D1PreparedStatement[];
  /** Outbox events describing the last statement of its own `changes`. */
  events?: readonly D1PreparedStatement[];
  entry: AuditEntryInput;
  /** Refusals its own statements may raise. */
  refusals?: readonly ExpectedRefusal[];
}

export interface Change {
  /** The calling Module's own change, when a command of a Public Contract is given one. */
  alongside?: ModuleChange;
  /** The domain change, possibly across tables with different owners. */
  changes: D1PreparedStatement[];
  audit: AuditLog;
  entry: AuditEntryInput;
  /** Further entries, for a change that is more than one action, each recorded as `entry` is. */
  alsoEntries?: AuditEntryInput[];
  /** Outbox events describing the last statement of `changes`, from `Outbox.event` (ADR-0013). */
  events?: D1PreparedStatement[];
  /** Refusals the database may raise, recorded and answered as refusals, not failures. */
  refusals?: ExpectedRefusal[];
}

/**
 * The transaction coordinator (ADR-0013, ADR-0029): the domain change, its audit
 * entry and its outbox events are one D1 batch, committed together or not at all
 * (BEH-048).
 */
export async function commitChange(db: D1Database, change: Change): Promise<void> {
  const { alongside } = change;
  const entries = [
    change.entry,
    ...(change.alsoEntries ?? []),
    ...(alongside ? [alongside.entry] : []),
  ];
  const auditStatements = entries.map((entry) => change.audit.statement(entry));
  const recordAll = async (outcome: Pick<AuditEntryInput, 'outcome' | 'reason'>) => {
    for (const entry of entries) await change.audit.record({ ...entry, ...outcome });
  };
  try {
    // Each event follows the change it describes, so it is written only if that change was.
    await db.batch([
      ...(alongside ? [...alongside.changes, ...(alongside.events ?? [])] : []),
      ...change.changes,
      ...(change.events ?? []),
      ...auditStatements,
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const refusal = [...(change.refusals ?? []), ...(alongside?.refusals ?? [])].find((expected) =>
      expected.matches.test(message),
    );
    if (refusal) {
      await recordAll({ outcome: 'refused', reason: refusal.auditedAs ?? refusal.code });
      throw new ChangeRefusedError(refusal.code, refusal.message, error);
    }
    // The attempt is recorded as failed while the Audit Log can still be written. When it
    // cannot, that is what is answered, as AuditUnavailableError (BEH-047), not a failed save.
    await recordAll({ outcome: 'failed', reason: 'SAVE_FAILED' });
    throw new ChangeNotSavedError(error);
  }
}
