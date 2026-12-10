/** A delivery as the review lists it: references, state and codes only, never the payload. */
export interface DeliveryForReview {
  eventId: string;
  eventType: string;
  subscriber: string;
  state: 'retrying' | 'failed';
  attempts: number;
  lastErrorCode: string | null;
  occurredAt: string;
  lastAttemptAt: string | null;
}

/** How many deliveries the review lists at most, the oldest first. */
const REVIEW_LIMIT = 200;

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
export function retryStatement(
  db: D1Database,
  delivery: { eventId: string; subscriber: string },
  now: number,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE platform_outbox_delivery
          SET state = 'pending', attempts = 0, next_attempt_at = ?
        WHERE event_id = ? AND subscriber = ? AND state = 'failed'`,
    )
    .bind(new Date(now).toISOString(), delivery.eventId, delivery.subscriber);
}

/** The current state of one delivery, if there is such a delivery. */
export async function deliveryState(
  db: D1Database,
  delivery: { eventId: string; subscriber: string },
): Promise<string | undefined> {
  const row = await db
    .prepare('SELECT state FROM platform_outbox_delivery WHERE event_id = ? AND subscriber = ?')
    .bind(delivery.eventId, delivery.subscriber)
    .first<{ state: string }>();
  return row?.state;
}
