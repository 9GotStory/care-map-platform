import type { DeclaredEvents } from './event-declaration';

/**
 * The transactional outbox (ADR-0013): a Domain Event is written in the same
 * batch as the change it describes, and delivered later by the dispatcher.
 */

/**
 * What a payload may hold: references and types only, never health data or identifiers. Which
 * of them, each event's declaration says (`EventDeclaration`), and the outbox takes no other.
 */
export type EventPayload = Readonly<Record<string, string | number | boolean | readonly string[]>>;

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
  /** What the registered Modules declare they raise (BEH-063). */
  declaredEvents: DeclaredEvents;
  /** The Module whose outbox this is: only the events its own manifest declares are taken. */
  raisedBy: string;
}

/** Bound to one request and one Module: gives each event its ID and the time it occurred. */
export class Outbox {
  constructor(private readonly context: OutboxContext) {}

  /**
   * The event's statement, for a caller that commits it in one batch right after
   * the change it describes. It writes only if the statement before it changed a
   * row, so a conditional update that matches nothing produces no event (BEH-011);
   * several events after one change chain on each other the same way.
   *
   * Throws `EventRefusedError` for an event this Module did not declare, at a schema version it
   * did not declare, or with a payload that is not what that version's schema says (BEH-063).
   * There is then no statement, and so no batch: the change it would have travelled with is not
   * saved.
   */
  event(event: DomainEvent): D1PreparedStatement {
    const { db, now, newId, declaredEvents, raisedBy } = this.context;
    declaredEvents.check(event, raisedBy);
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
