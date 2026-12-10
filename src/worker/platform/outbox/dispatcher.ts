import type { BackendModuleManifest } from '../modules/manifest';
import { currentStatuses, type ModuleStatusSource } from '../modules/module-status';
import type { EventHandler, EventPayload, RecordedEvent } from './outbox';

export interface DispatchContext {
  db: D1Database;
  /** The statically registered Modules; their manifests declare the subscriptions. */
  modules: readonly BackendModuleManifest[];
  /** Only an Activated Module receives events; an unknown status counts as not (BEH-008). */
  statuses: ModuleStatusSource;
  now: () => number;
}

/** How many deliveries one run attempts at most. */
const BATCH_LIMIT = 50;

/** A delivery is failed, and waits for review, after this many attempts (BEH-012). */
export const MAX_ATTEMPTS = 5;

/** The wait after the first failed attempt; each later wait is twice the last. */
const FIRST_BACKOFF_MS = 60_000;

interface DueDelivery {
  event_id: string;
  subscriber: string;
  attempts: number;
  event_type: string;
  schema_version: number;
  aggregate_id: string;
  aggregate_version: number;
  occurred_at: string;
  payload: string;
}

/**
 * One run of the dispatcher (ADR-0013), started by the scheduler: opens a
 * delivery for every subscriber of each new event, then attempts those due.
 */
export async function dispatchDue(context: DispatchContext): Promise<void> {
  await fanOut(context);
  const { db, now } = context;
  const at = new Date(now()).toISOString();
  // Deliveries to a Module that is not Activated stay as they are, unattempted, until it is.
  const statuses = await currentStatuses(
    context.statuses,
    db,
    context.modules.map((manifest) => manifest.moduleId),
  );
  const activated = [...statuses].filter(([, status]) => status === 'activated').map(([id]) => id);
  if (activated.length === 0) return;
  const { results } = await db
    .prepare(
      `SELECT d.event_id, d.subscriber, d.attempts, e.event_type, e.schema_version, e.aggregate_id,
              e.aggregate_version, e.occurred_at, e.payload
         FROM platform_outbox_delivery d
         JOIN platform_outbox_event e ON e.event_id = d.event_id
        WHERE d.state IN ('pending', 'retrying') AND d.next_attempt_at <= ?
          AND d.subscriber IN (SELECT value FROM json_each(?))
        ORDER BY d.next_attempt_at, e.occurred_at
        LIMIT ?`,
    )
    .bind(at, JSON.stringify(activated), BATCH_LIMIT)
    .all<DueDelivery>();
  for (const due of results) {
    const handler = handlerFor(context.modules, due.subscriber, due.event_type);
    if (!handler) continue;
    try {
      await deliver(db, due, handler, at);
    } catch (error) {
      // A failed attempt stays with this delivery: the change that raised the
      // event and every other delivery are untouched (BEH-012).
      await recordFailedAttempt(db, due, errorCode(error), now());
    }
  }
}

/** The code a handler raised, or a generic one; an error's message may carry data and is never kept. */
function errorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(code) ? code : 'HANDLER_FAILED';
}

/** Counts the attempt, then waits longer before the next, or gives up after the last (BEH-012). */
async function recordFailedAttempt(
  db: D1Database,
  due: DueDelivery,
  code: string,
  now: number,
): Promise<void> {
  const attempts = due.attempts + 1;
  const state = attempts >= MAX_ATTEMPTS ? 'failed' : 'retrying';
  const nextAttemptAt = new Date(now + FIRST_BACKOFF_MS * 2 ** (attempts - 1)).toISOString();
  await db
    .prepare(
      `UPDATE platform_outbox_delivery
          SET state = ?, attempts = ?, next_attempt_at = ?, last_attempt_at = ?, last_error_code = ?
        WHERE event_id = ? AND subscriber = ?`,
    )
    .bind(
      state,
      attempts,
      nextAttemptAt,
      new Date(now).toISOString(),
      code,
      due.event_id,
      due.subscriber,
    )
    .run();
}

function handlerFor(
  modules: readonly BackendModuleManifest[],
  moduleId: string,
  eventType: string,
): EventHandler | undefined {
  return modules
    .find((manifest) => manifest.moduleId === moduleId)
    ?.eventSubscriptions.find((subscription) => subscription.eventType === eventType)?.handle;
}

async function fanOut({ db, modules, now }: DispatchContext): Promise<void> {
  const at = new Date(now()).toISOString();
  const { results } = await db
    .prepare(
      `SELECT event_id, event_type FROM platform_outbox_event
        WHERE fanned_out_at IS NULL ORDER BY occurred_at LIMIT ?`,
    )
    .bind(BATCH_LIMIT)
    .all<{ event_id: string; event_type: string }>();
  for (const event of results) {
    const subscribers = modules.filter((manifest) =>
      manifest.eventSubscriptions.some(
        (subscription) => subscription.eventType === event.event_type,
      ),
    );
    await db.batch([
      ...subscribers.map((manifest) =>
        db
          .prepare(
            `INSERT OR IGNORE INTO platform_outbox_delivery (event_id, subscriber, state, next_attempt_at)
             VALUES (?, ?, 'pending', ?)`,
          )
          .bind(event.event_id, manifest.moduleId, at),
      ),
      db
        .prepare('UPDATE platform_outbox_event SET fanned_out_at = ? WHERE event_id = ?')
        .bind(at, event.event_id),
    ]);
  }
}

async function deliver(
  db: D1Database,
  due: DueDelivery,
  handler: EventHandler,
  at: string,
): Promise<void> {
  const event: RecordedEvent = {
    eventId: due.event_id,
    eventType: due.event_type,
    schemaVersion: due.schema_version,
    aggregateId: due.aggregate_id,
    aggregateVersion: due.aggregate_version,
    occurredAt: due.occurred_at,
    payload: JSON.parse(due.payload) as EventPayload,
  };
  const effect = await handler(event, { db });
  // The idempotency record goes first: if the event was already handled, the batch
  // fails on it, the effect is not written again and the delivery stays delivered.
  await db
    .batch([
      db
        .prepare(
          'INSERT INTO platform_outbox_processed (event_id, subscriber, processed_at) VALUES (?, ?, ?)',
        )
        .bind(due.event_id, due.subscriber, at),
      ...effect,
      db
        .prepare(
          `UPDATE platform_outbox_delivery
            SET state = 'delivered', attempts = attempts + 1, last_attempt_at = ?, last_error_code = NULL
          WHERE event_id = ? AND subscriber = ?`,
        )
        .bind(at, due.event_id, due.subscriber),
    ])
    .catch((error: unknown) => {
      if (ALREADY_HANDLED.test(error instanceof Error ? error.message : String(error))) return;
      throw error;
    });
}

/** Another run handled the same delivery first and recorded it (BEH-013). */
const ALREADY_HANDLED = /UNIQUE constraint failed: platform_outbox_processed/;
