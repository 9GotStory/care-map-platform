import { authorizationContextSchema, type AuthorizationContext } from '@shared/schemas/access';
import { PAGE_SIZE, type AuditOutcome, type AuditSearch } from '@shared/schemas/audit-search';

export interface AuditEntryView {
  auditEventId: string;
  occurredAt: string;
  actorType: 'user' | 'system';
  actorId: string;
  action: string;
  moduleId: string;
  targetReference: string | null;
  outcome: AuditOutcome;
  reason: string | null;
  /** For a list read: the list, its filters and the result count (OI-37). */
  details: unknown;
  /** The roles (with their Service Unit) and permission sets the actor acted under; null if unreadable. */
  authorizationContext: AuthorizationContext | null;
  correlationId: string;
}

interface AuditEntryRow {
  audit_event_id: string;
  occurred_at: string;
  actor_type: 'user' | 'system';
  actor_id: string;
  action: string;
  module_id: string;
  target_reference: string | null;
  outcome: AuditOutcome;
  reason: string | null;
  details: string | null;
  authorization_context: string;
  correlation_id: string;
}

/** An entry written before the context carried each role's Service Unit is shown as unreadable, not guessed. */
function readAuthorizationContext(stored: string): AuthorizationContext | null {
  try {
    const parsed = authorizationContextSchema.safeParse(JSON.parse(stored));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Reads one page of the Audit Log, newest first. Nothing is disclosed until the caller has audited the read. */
export async function searchAuditLog(
  db: D1Database,
  { filters, page }: AuditSearch,
): Promise<{ entries: AuditEntryView[]; total: number }> {
  const where: string[] = [];
  const values: (string | number)[] = [];
  const add = (sql: string, value: string | undefined) => {
    if (value !== undefined) {
      where.push(sql);
      values.push(value);
    }
  };
  add('actor_id = ?', filters.actorId);
  add('action = ?', filters.action);
  add('outcome = ?', filters.outcome);
  add('module_id = ?', filters.moduleId);
  add('target_reference = ?', filters.targetReference);
  add('occurred_at >= ?', filters.from && `${filters.from}T00:00:00.000Z`);
  add('occurred_at <= ?', filters.to && `${filters.to}T23:59:59.999Z`);
  const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const [count, rows] = await db.batch<{ total: number } | AuditEntryRow>([
    db.prepare(`SELECT COUNT(*) AS total FROM platform_audit_entry ${clause}`).bind(...values),
    db
      .prepare(
        `SELECT audit_event_id, occurred_at, actor_type, actor_id, action, module_id,
                target_reference, outcome, reason, details, authorization_context, correlation_id
           FROM platform_audit_entry ${clause}
          ORDER BY occurred_at DESC, audit_event_id DESC
          LIMIT ? OFFSET ?`,
      )
      .bind(...values, PAGE_SIZE, (page - 1) * PAGE_SIZE),
  ]);
  const total = (count?.results[0] as { total: number } | undefined)?.total ?? 0;
  const entries = ((rows?.results ?? []) as AuditEntryRow[]).map((row) => ({
    auditEventId: row.audit_event_id,
    occurredAt: row.occurred_at,
    actorType: row.actor_type,
    actorId: row.actor_id,
    action: row.action,
    moduleId: row.module_id,
    targetReference: row.target_reference,
    outcome: row.outcome,
    reason: row.reason,
    details: row.details === null ? null : (JSON.parse(row.details) as unknown),
    authorizationContext: readAuthorizationContext(row.authorization_context),
    correlationId: row.correlation_id,
  }));
  return { entries, total };
}
