import {
  commandEventType,
  LIFECYCLE_COMMANDS,
  type LifecycleCommandType,
} from '../lifecycle/lifecycle';
import type { Condition } from '../condition';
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

/** The ID of the command an event raises: a UUID like any event's, and the same one each time. */
async function commandIdOf(eventId: string, command: LifecycleCommandType): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${eventId} ${command}`),
  );
  const bytes = new Uint8Array(digest).slice(0, 16);
  // Marked as version 8, a UUID made by the application's own rule (RFC 9562).
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x80;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

/** A Lifecycle Command an event raises, and the Modules that must carry it out. */
export interface RaisedCommand {
  command: LifecycleCommandType;
  concerned: readonly string[];
}

/**
 * Opens a pending delivery of the event to each subscriber, issues the Lifecycle Commands it
 * raises with a delivery to each Module concerned, and marks the event fanned out: one batch.
 * A command's ID is made from its cause, so overlapping runs issue it once. A Retired Module
 * has finished for good, so a delivery to it would wait for ever: none is opened, whatever
 * the caller could tell of its status when it asked (#25).
 */
export async function openDeliveries(
  db: D1Database,
  eventId: string,
  subscribers: readonly string[],
  commands: readonly RaisedCommand[],
  at: string,
): Promise<void> {
  const open = (id: string, subscriber: string) =>
    db
      .prepare(
        `INSERT OR IGNORE INTO platform_outbox_delivery (event_id, subscriber, state, next_attempt_at)
         SELECT ?, ?, 'pending', ?
          WHERE NOT EXISTS (SELECT 1 FROM platform_module_status_change
                             WHERE module_id = ? AND to_status = 'retired')`,
      )
      .bind(id, subscriber, at, subscriber);
  const issued = await Promise.all(
    commands.map(async (raised) => ({
      ...raised,
      commandId: await commandIdOf(eventId, raised.command),
    })),
  );
  await db.batch([
    ...subscribers.map((subscriber) => open(eventId, subscriber)),
    ...issued.flatMap(({ commandId, command, concerned }) => [
      db
        .prepare(
          `INSERT OR IGNORE INTO platform_outbox_event (event_id, event_type, schema_version,
               aggregate_id, aggregate_version, occurred_at, payload, fanned_out_at)
             SELECT ?, ?, 1, aggregate_id, aggregate_version, ?,
                    json_object('cause', event_type), ?
               FROM platform_outbox_event WHERE event_id = ?`,
        )
        .bind(commandId, commandEventType(command), at, at, eventId),
      ...concerned.map((moduleId) => open(commandId, moduleId)),
    ]),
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

/** Who may be handed what in a run: Domain Events by Module, Lifecycle Commands by Module and command. */
export interface Recipients {
  events: readonly string[];
  commands: readonly { moduleId: string; command: LifecycleCommandType }[];
}

/**
 * Pending and retrying deliveries due by the given time, to the given recipients only, but for
 * those already attempted. One that is not to be handed over now is left out here, so it never
 * takes the place of one that is.
 */
export async function dueDeliveries(
  db: D1Database,
  {
    at,
    recipients,
    attempted,
    limit,
  }: { at: string; recipients: Recipients; attempted: readonly DeliveryKey[]; limit: number },
): Promise<DueDelivery[]> {
  const { results } = await db
    .prepare(
      `SELECT d.event_id AS eventId, d.subscriber, d.attempts, e.event_type AS eventType,
              e.schema_version AS schemaVersion, e.aggregate_id AS aggregateId,
              e.aggregate_version AS aggregateVersion, e.occurred_at AS occurredAt, e.payload
         FROM platform_outbox_delivery d
         JOIN platform_outbox_event e ON e.event_id = d.event_id
        WHERE d.state IN ('pending', 'retrying') AND d.next_attempt_at <= ?
          AND CASE WHEN e.event_type IN (SELECT value FROM json_each(?))
                THEN e.event_type || ' ' || d.subscriber IN (SELECT value FROM json_each(?))
                ELSE d.subscriber IN (SELECT value FROM json_each(?)) END
          AND d.event_id || ' ' || d.subscriber NOT IN (SELECT value FROM json_each(?))
        ORDER BY d.next_attempt_at, e.occurred_at
        LIMIT ?`,
    )
    .bind(
      at,
      JSON.stringify(LIFECYCLE_COMMANDS.map(commandEventType)),
      JSON.stringify(
        recipients.commands.map(
          ({ moduleId, command }) => `${commandEventType(command)} ${moduleId}`,
        ),
      ),
      JSON.stringify(recipients.events),
      JSON.stringify(attempted.map(({ eventId, subscriber }) => `${eventId} ${subscriber}`)),
      limit,
    )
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

/** How a delivered Lifecycle Command ended; a Domain Event's delivery has no outcome. */
export type CommandOutcome = 'carried_out' | 'withdrawn';

/**
 * Marks a delivery made. `unless` is what must not hold once the subscriber's effect is written:
 * when it does, the state is left empty, which the database refuses, and nothing is saved.
 */
export function markDelivered(
  db: D1Database,
  key: DeliveryKey,
  at: string,
  outcome: CommandOutcome | null,
  unless: Condition = { sql: '0', binds: [] },
) {
  return db
    .prepare(
      `UPDATE platform_outbox_delivery
          SET state = CASE WHEN ${unless.sql} THEN NULL ELSE 'delivered' END,
              attempts = attempts + 1, last_attempt_at = ?, last_error_code = NULL, outcome = ?
        WHERE ${THIS_DELIVERY}`,
    )
    .bind(...unless.binds, at, outcome, key.eventId, key.subscriber);
}

/** Puts a delivery off, without counting an attempt. */
export const postpone = (db: D1Database, key: DeliveryKey, until: string) =>
  db
    .prepare(`UPDATE platform_outbox_delivery SET next_attempt_at = ? WHERE ${THIS_DELIVERY}`)
    .bind(until, key.eventId, key.subscriber)
    .run();

/** The error a batch fails with when one of its statements left a delivery with no state. */
const STATE_LEFT_EMPTY = /NOT NULL constraint failed: platform_outbox_delivery\.state/;

/** The error a batch fails with when what must not hold did. */
export const NOT_DELIVERED = STATE_LEFT_EMPTY;

/** A Lifecycle Command's delivery to one Module, as it stands. */
export interface CommandDelivery {
  moduleId: string;
  state: DeliveryState;
  outcome: CommandOutcome | null;
  lastAttemptAt: string | null;
}

/** The deliveries of the command one version of a Person's record raised, by Module. */
export async function commandDeliveries(
  db: D1Database,
  command: LifecycleCommandType,
  raisedBy: { personId: string; aggregateVersion: number },
): Promise<CommandDelivery[]> {
  const { results } = await db
    .prepare(
      `SELECT d.subscriber AS moduleId, d.state, d.outcome, d.last_attempt_at AS lastAttemptAt
         FROM platform_outbox_event e
         JOIN platform_outbox_delivery d ON d.event_id = e.event_id
        WHERE e.event_type = ? AND e.aggregate_id = ? AND e.aggregate_version = ?
        ORDER BY d.subscriber`,
    )
    .bind(commandEventType(command), raisedBy.personId, raisedBy.aggregateVersion)
    .all<CommandDelivery>();
  return results;
}

/**
 * Whether every Module concerned has carried out the command that this version of the record of
 * the Person in this column raised, and none is left to. Not so until the command is issued.
 */
export const carriedOutByAll = (
  command: LifecycleCommandType,
  personColumn: string,
  aggregateVersion: number,
): Condition => ({
  sql: `EXISTS (SELECT 1 FROM platform_outbox_event e
                 WHERE e.event_type = ? AND e.aggregate_id = ${personColumn}
                   AND e.aggregate_version = ?
                   AND NOT EXISTS (SELECT 1 FROM platform_outbox_delivery d
                                    WHERE d.event_id = e.event_id
                                      AND (d.state <> 'delivered' OR d.outcome IS NOT 'carried_out')))`,
  binds: [commandEventType(command), aggregateVersion],
});

/**
 * Whether any Domain Event, or any Lifecycle Command, is yet to reach the Module (#25): one
 * whose delivery is not made, a failed one included, or one not handed out yet. `raisedBy` is
 * the event types that will open such a delivery when they are.
 */
export const undelivered = (
  kind: 'events' | 'commands',
  moduleId: string,
  raisedBy: readonly string[],
): Condition => ({
  sql: `EXISTS (SELECT 1 FROM platform_outbox_delivery d
                  JOIN platform_outbox_event e ON e.event_id = d.event_id
                 WHERE d.subscriber = ? AND d.state <> 'delivered'
                   AND (e.event_type IN (SELECT value FROM json_each(?))) = ?)
     OR EXISTS (SELECT 1 FROM platform_outbox_event
                 WHERE fanned_out_at IS NULL
                   AND event_type IN (SELECT value FROM json_each(?)))`,
  binds: [
    moduleId,
    JSON.stringify(LIFECYCLE_COMMANDS.map(commandEventType)),
    kind === 'commands' ? 1 : 0,
    JSON.stringify(raisedBy),
  ],
});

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

/**
 * Puts a failed delivery back to pending, due at once, with a fresh round of attempts. One that
 * is failed no longer is left with no state, which the database refuses, and nothing is saved.
 */
export function retryStatement(db: D1Database, key: DeliveryKey, now: number): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE platform_outbox_delivery
          SET state = CASE WHEN state = 'failed' THEN 'pending' ELSE NULL END, attempts = 0,
              next_attempt_at = ?
        WHERE ${THIS_DELIVERY}`,
    )
    .bind(new Date(now).toISOString(), key.eventId, key.subscriber);
}

/** The error a batch fails with when the delivery it was to retry is failed no longer. */
export const NO_LONGER_FAILED = STATE_LEFT_EMPTY;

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
