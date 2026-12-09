import type { AuthorizationContext } from '@shared/schemas/access';
import type { AuditOutcome } from '@shared/schemas/audit-search';
/**
 * The one audit service for every Module (ADR-0029). Entries hold references
 * only: never an identifier, blind index, health data or before-and-after value.
 */
export type { AuditOutcome };

/** The Core Module's ID in the Audit Log. */
export const PLATFORM_MODULE_ID = 'platform';

/** What the Audit Log records a request as: the module it belongs to and its action. */
export interface AuditedAction {
  moduleId: string;
  action: string;
}

export type AuditActor = { type: 'user'; userId: string } | { type: 'system'; process: string };

export interface ListReadDetails {
  /** Until OI-37, a list read records the list, its filters and the result count. */
  list: string;
  filters: Record<string, string | number>;
  resultCount: number;
}

/** The authority the actor acted under: their roles and permission sets at the time. */

export interface AuditEntryInput {
  action: string;
  moduleId: string;
  outcome: AuditOutcome;
  targetReference?: string;
  reason?: string;
  details?: ListReadDetails;
}

export interface AuditRecord extends AuditEntryInput {
  auditEventId: string;
  occurredAt: string;
  actor: AuditActor;
  authorizationContext: AuthorizationContext;
  correlationId: string;
}

/** Where entries go. Tests replace it to make the Audit Log unavailable. */
export interface AuditSink {
  statementFor(db: D1Database, record: AuditRecord): D1PreparedStatement;
}

export class AuditUnavailableError extends Error {
  constructor(cause: unknown) {
    super('The Audit Log is unavailable', { cause });
  }
}

export const d1AuditSink: AuditSink = {
  statementFor(db, record) {
    return db
      .prepare(
        `INSERT INTO platform_audit_entry (audit_event_id, occurred_at, actor_type, actor_id, action,
           module_id, target_reference, authorization_context, outcome, reason, details, correlation_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        record.auditEventId,
        record.occurredAt,
        record.actor.type,
        record.actor.type === 'user' ? record.actor.userId : record.actor.process,
        record.action,
        record.moduleId,
        record.targetReference ?? null,
        JSON.stringify(record.authorizationContext),
        record.outcome,
        record.reason ?? null,
        record.details ? JSON.stringify(record.details) : null,
        record.correlationId,
      );
  },
};

export interface AuditContext {
  db: D1Database;
  sink: AuditSink;
  actor: AuditActor;
  authorizationContext: AuthorizationContext;
  correlationId: string;
  now: () => number;
  newId: () => string;
}

/** Bound to one request: who acts, under what authority, with which correlation ID. */
export class AuditLog {
  constructor(private readonly context: AuditContext) {}

  /** The entry's statement, for a caller that commits it in one batch with its change. */
  statement(input: AuditEntryInput): D1PreparedStatement {
    const { db, sink, actor, authorizationContext, correlationId, now, newId } = this.context;
    try {
      return sink.statementFor(db, {
        ...input,
        auditEventId: newId(),
        occurredAt: new Date(now()).toISOString(),
        actor,
        authorizationContext,
        correlationId,
      });
    } catch (error) {
      throw new AuditUnavailableError(error);
    }
  }

  /** Writes one entry on its own, before anything is returned to the caller. */
  async record(input: AuditEntryInput): Promise<void> {
    const statement = this.statement(input);
    try {
      await statement.run();
    } catch (error) {
      throw new AuditUnavailableError(error);
    }
  }
}
