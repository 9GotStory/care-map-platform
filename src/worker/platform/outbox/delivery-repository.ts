import type { EventPayload, RecordedEvent } from './outbox';

/**
 * The outbox's delivery tables, owned by the Platform Layer (ADR-0014): one row
 * per event and subscribing Module, and the idempotency record of each handled one.
 */

/** Where a delivery stands (BEH-012). */
export type DeliveryState = 'pending' | 'delivered' | 'retrying' | 'failed';

/** One event's delivery to one subscribing Module. */
export interface DeliveryKey {
  eventId: string;
  /** The subscribing Module's ID. */
  subscriber: string;
}

/** A delivery as the review lists it: references, state and codes only, never the payload. */
export interface DeliveryForReview extends DeliveryKey {
  eventType: string;
  state: Extract<DeliveryState, 'retrying' | 'failed'>;
  attempts: number;
  lastErrorCode: string | null;
  occurredAt: string;
  lastAttemptAt: string | null;
}

/** A delivery the dispatcher is to attempt, with its event. */
export interface DueDelivery {
  key: DeliveryKey;
  attempts: number;
  event: RecordedEvent;
}

/** The outcome of a failed attempt, as the dispatcher's retry policy decides it. */
export interface FailedAttempt {
  state: Extract<DeliveryState, 'retrying' | 'failed'>;
  attempts: number;
  nextAttemptAt: string;
  at: string;
  /** A code only: never an error message, which could carry data. */
  errorCode: string;
}

/** How many deliveries the review lists at most, the oldest first. */
const REVIEW_LIMIT = 200;

const THIS_DELIVERY = 'event_id = ? AND subscriber = ?';

/** Events whose deliveries are not yet opened, the oldest first. */
export async function eventsToFanOut(
  db: D1Database,
  limit: number,
): Promise<{ eventId: string; eventType: string }[]> {
  const { results } = await db
    .prepare(
      `SELECT event_id AS eventId, event_type AS eventType FROM platform_outbox_event
        WHERE fanned_out_at IS NULL ORDER BY occurred_at LIMIT ?`,
    )
    .bind(limit)
    .all<{ eventId: string; eventType: string }>();
  return results;
}

/** Opens a pending delivery of the event to each subscriber, and marks the event fanned out. */
export async function openDeliveries(
  db: D1Database,
  eventId: string,
  subscribers: readonly string[],
  at: string,
): Promise<void> {
  await db.batch([
    ...subscribers.map((subscriber) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO platform_outbox_delivery (event_id, subscriber, state, next_attempt_at)
           VALUES (?, ?, 'pending', ?)`,
        )
        .bind(eventId, subscriber, at),
    ),
    db
      .prepare('UPDATE platform_outbox_event SET fanned_out_at = ? WHERE event_id = ?')
      .bind(at, eventId),
  ]);
}

interface DueRow {
  eventId: string;
  subscriber: string;
  attempts: number;
  eventType: string;
  schemaVersion: number;
  aggregateId: string;
  aggregateVersion: number;
  occurredAt: string;
  payload: string;
}

/** Pending and retrying deliveries due by the given time, to the given subscribers only. */
export async function dueDeliveries(
  db: D1Database,
  { at, subscribers, limit }: { at: string; subscribers: readonly string[]; limit: number },
): Promise<DueDelivery[]> {
  const { results } = await db
    .prepare(
      `SELECT d.event_id AS eventId, d.subscriber, d.attempts, e.event_type AS eventType,
              e.schema_version AS schemaVersion, e.aggregate_id AS aggregateId,
              e.aggregate_version AS aggregateVersion, e.occurred_at AS occurredAt, e.payload
         FROM platform_outbox_delivery d
         JOIN platform_outbox_event e ON e.event_id = d.event_id
        WHERE d.state IN ('pending', 'retrying') AND d.next_attempt_at <= ?
          AND d.subscriber IN (SELECT value FROM json_each(?))
        ORDER BY d.next_attempt_at, e.occurred_at
        LIMIT ?`,
    )
    .bind(at, JSON.stringify(subscribers), limit)
    .all<DueRow>();
  return results.map(({ subscriber, attempts, payload, ...event }) => ({
    key: { eventId: event.eventId, subscriber },
    attempts,
    event: { ...event, payload: JSON.parse(payload) as EventPayload },
  }));
}

/**
 * The idempotency record. It goes first in the batch with the subscriber's
 * effect: if the event was already handled, the batch fails on it (BEH-013).
 */
export function idempotencyRecord(db: D1Database, key: DeliveryKey, at: string) {
  return db
    .prepare(
      'INSERT INTO platform_outbox_processed (event_id, subscriber, processed_at) VALUES (?, ?, ?)',
    )
    .bind(key.eventId, key.subscriber, at);
}

/** The error a batch fails with when its idempotency record already exists. */
export const ALREADY_HANDLED = /UNIQUE constraint failed: platform_outbox_processed/;

export function markDelivered(db: D1Database, key: DeliveryKey, at: string) {
  return db
    .prepare(
      `UPDATE platform_outbox_delivery
          SET state = 'delivered', attempts = attempts + 1, last_attempt_at = ?, last_error_code = NULL
        WHERE ${THIS_DELIVERY}`,
    )
    .bind(at, key.eventId, key.subscriber);
}

/** Records a failed attempt, unless an overlapping run has delivered it meanwhile. */
export async function recordFailedAttempt(
  db: D1Database,
  key: DeliveryKey,
  attempt: FailedAttempt,
): Promise<void> {
  await db
    .prepare(
      `UPDATE platform_outbox_delivery
          SET state = ?, attempts = ?, next_attempt_at = ?, last_attempt_at = ?, last_error_code = ?
        WHERE ${THIS_DELIVERY} AND state IN ('pending', 'retrying')`,
    )
    .bind(
      attempt.state,
      attempt.attempts,
      attempt.nextAttemptAt,
      attempt.at,
      attempt.errorCode,
      key.eventId,
      key.subscriber,
    )
    .run();
}

export async function deliveriesForReview(db: D1Database): Promise<DeliveryForReview[]> {
  const { results } = await db
    .prepare(
      `SELECT d.event_id AS eventId, e.event_type AS eventType, d.subscriber, d.state, d.attempts,
              d.last_error_code AS lastErrorCode, e.occurred_at AS occurredAt,
              d.last_attempt_at AS lastAttemptAt
         FROM platform_outbox_delivery d
         JOIN platform_outbox_event e ON e.event_id = d.event_id
        WHERE d.state IN ('retrying', 'failed')
        ORDER BY e.occurred_at, d.event_id, d.subscriber
        LIMIT ?`,
    )
    .bind(REVIEW_LIMIT)
    .all<DeliveryForReview>();
  return results;
}

/** Puts a failed delivery back to pending, due at once, with a fresh round of attempts. */
export function retryStatement(db: D1Database, key: DeliveryKey, now: number): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE platform_outbox_delivery
          SET state = 'pending', attempts = 0, next_attempt_at = ?
        WHERE ${THIS_DELIVERY} AND state = 'failed'`,
    )
    .bind(new Date(now).toISOString(), key.eventId, key.subscriber);
}

/** The current state of one delivery, if there is such a delivery. */
export async function deliveryState(
  db: D1Database,
  key: DeliveryKey,
): Promise<DeliveryState | undefined> {
  const row = await db
    .prepare(`SELECT state FROM platform_outbox_delivery WHERE ${THIS_DELIVERY}`)
    .bind(key.eventId, key.subscriber)
    .first<{ state: DeliveryState }>();
  return row?.state;
}
