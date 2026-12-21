import type { HandlerContext, RecordedEvent } from '../outbox/outbox';

/**
 * The Lifecycle Coordinator's vocabulary (ADR-0013, GLOSSARY: Lifecycle Command): an
 * instruction every Module concerned carries out and confirms, whatever its Module
 * Activation Status, because a Domain Event by itself obliges nobody.
 */

/** The Lifecycle Commands a Module may declare a handler for (ADR-0013, ADR-0015). */
export const LIFECYCLE_COMMANDS = ['end-active-enrollments', 'data-disposition'] as const;
export type LifecycleCommandType = (typeof LIFECYCLE_COMMANDS)[number];

/** A command as a Module is handed it: what to do, and about whom. */
export interface LifecycleCommand {
  commandId: string;
  command: LifecycleCommandType;
  personId: string;
  issuedAt: string;
}

/**
 * A Module's handler of one command. It may read, and returns its effect as statements,
 * committed in one batch with its confirmation (BEH-013): nothing to do is confirmed too.
 */
export interface LifecycleHandler {
  command: LifecycleCommandType;
  handle(
    command: LifecycleCommand,
    context: HandlerContext,
  ): Promise<readonly D1PreparedStatement[]>;
}

/**
 * Raised when what a command was sent for still stands but may not be acted on yet: it is asked
 * again later, however long that takes, and never counted as an attempt that failed.
 */
export class CommandPostponed extends Error {}

/** A Domain Event of a Module that puts every Module concerned under a command. */
export interface LifecycleCause {
  eventType: string;
  command: LifecycleCommandType;
  /**
   * Whether what the event announced is still so, asked of its owner right before each
   * Module acts (BEH-014): once it is not, the command is withdrawn from those yet to act.
   * Throws `CommandPostponed` while none may act yet.
   */
  stillStands(
    event: Pick<RecordedEvent, 'aggregateId' | 'aggregateVersion'>,
    context: HandlerContext,
  ): Promise<boolean>;
}

/** The outbox event type a command travels as. */
export const commandEventType = (command: LifecycleCommandType) => `platform.${command}`;

/** The command an outbox event type carries, if it is one of the platform's own. */
export const commandOf = (eventType: string): LifecycleCommandType | undefined =>
  LIFECYCLE_COMMANDS.find((command) => commandEventType(command) === eventType);

/** Where one Module stands with a command. */
export type LifecycleProgressState = 'waiting' | 'confirmed' | 'failed' | 'withdrawn';

/** One Module's progress with a command about one Person: never why, which only the review says. */
export interface LifecycleProgress {
  moduleId: string;
  state: LifecycleProgressState;
  /** When it confirmed, or the command was withdrawn; null until then. */
  settledAt: string | null;
}
