/**
 * The transactional outbox (ADR-0013): a Domain Event is written in the same
 * batch as the change it describes, and delivered later by the dispatcher.
 */

/** What a payload may hold: references and types only, never health data or identifiers. */
export type EventPayload = Readonly<
  Record<string, string | number | boolean | null | readonly string[]>
>;

/** A Domain Event as its Module states it. */
export interface DomainEvent {
  eventType: string;
  schemaVersion: number;
  aggregateId: string;
  aggregateVersion: number;
  payload: EventPayload;
}

/** A Domain Event as the outbox holds and delivers it (DEC-010). */
export interface RecordedEvent extends DomainEvent {
  eventId: string;
  occurredAt: string;
}

export interface OutboxContext {
  db: D1Database;
  now: () => number;
  newId: () => string;
}

/** Bound to one request: gives each event its ID and the time it occurred. */
export class Outbox {
  constructor(private readonly context: OutboxContext) {}

  /**
   * The event's statement, for a caller that commits it in one batch right after
   * the change it describes. It writes only if the statement before it changed a
   * row, so a conditional update that matches nothing produces no event (BEH-011);
   * several events after one change chain on each other the same way.
   */
  event(event: DomainEvent): D1PreparedStatement {
    const { db, now, newId } = this.context;
    return db
      .prepare(
        `INSERT INTO platform_outbox_event (event_id, event_type, schema_version, aggregate_id,
           aggregate_version, occurred_at, payload)
         SELECT ?, ?, ?, ?, ?, ?, ? WHERE changes() > 0`,
      )
      .bind(
        newId(),
        event.eventType,
        event.schemaVersion,
        event.aggregateId,
        event.aggregateVersion,
        new Date(now()).toISOString(),
        JSON.stringify(event.payload),
      );
  }
}

/** What a subscriber may use while handling an event. */
export interface HandlerContext {
  db: D1Database;
}

/**
 * A subscriber's handler. It may read, and returns its effect as statements: the
 * dispatcher commits them in one batch with the idempotency record (BEH-013).
 */
export type EventHandler = (
  event: RecordedEvent,
  context: HandlerContext,
) => Promise<readonly D1PreparedStatement[]>;

/** One event type a Module listens to, and its handler. */
export interface EventSubscription {
  eventType: string;
  handle: EventHandler;
}
