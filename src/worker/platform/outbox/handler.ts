import type { LifecycleCommand, LifecycleCommandType } from '../lifecycle/lifecycle';
import type { RecordedEvent } from './outbox';

/**
 * The port a Module's handlers are written against (ADR-0012, ADR-0014): SQL and rows, never the
 * runtime's database. A handler has no way to write by itself; what it returns is its whole effect.
 */

/**
 * One SQL statement over the Module's own tables, with the values it binds. Its text holds no
 * `;` and spells no other table's name, not as a column, an alias or a text, nor in a comment:
 * what varies is bound, never written in.
 */
export interface Statement {
  sql: string;
  binds: readonly unknown[];
}

/** What a Module may use while handling an event or a Lifecycle Command. */
export interface HandlerContext {
  /**
   * The rows of one statement that starts with `SELECT`, over the tables the Module's manifest
   * declares. Anything else fails the attempt, even if the handler catches the refusal, as a
   * foreign table does in what a handler returns.
   */
  read<Row>(statement: Statement): Promise<Row[]>;
}

/**
 * A subscriber's handler. It returns its effect, each an insert, update or delete (or one behind
 * a `WITH`) in the tables its manifest declares: the dispatcher commits them in one batch with
 * the idempotency record (BEH-013).
 */
export type EventHandler = (
  event: RecordedEvent,
  context: HandlerContext,
) => Promise<readonly Statement[]>;

/** One event type a Module listens to, and its handler. */
export interface EventSubscription {
  eventType: string;
  handle: EventHandler;
}

/**
 * A Module's handler of one Lifecycle Command. Its effect is committed in one batch with its
 * confirmation (BEH-013): nothing to do is confirmed too.
 */
export interface LifecycleHandler {
  command: LifecycleCommandType;
  handle(command: LifecycleCommand, context: HandlerContext): Promise<readonly Statement[]>;
}
