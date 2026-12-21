import type { BackendModuleManifest } from '../modules/manifest';
import { carryOut, commandsRaisedBy, reachableObligations } from '../lifecycle/coordinator';
import { commandOf } from '../lifecycle/lifecycle';
import {
  currentStatuses,
  type KnownOrUnknownStatus,
  type ModuleStatusSource,
} from '../modules/module-status';
import {
  ALREADY_HANDLED,
  dueDeliveries,
  eventsToFanOut,
  idempotencyRecord,
  markDelivered,
  openDeliveries,
  recordFailedAttempt,
  type CommandOutcome,
  type DueDelivery,
} from './delivery-repository';
import type { EventHandler } from './outbox';

export interface DispatchContext {
  db: D1Database;
  /** The statically registered Modules; their manifests declare the subscriptions. */
  modules: readonly BackendModuleManifest[];
  /** Only an Activated Module receives events; an unknown status counts as not (BEH-008). */
  statuses: ModuleStatusSource;
  now: () => number;
}

/** How many events one run fans out, and how many deliveries it attempts, at most. */
const BATCH_LIMIT = 50;

/** A delivery is failed, and waits for review, after this many attempts (BEH-012). */
export const MAX_ATTEMPTS = 5;

/** The wait after the first failed attempt; each later wait is twice the last. */
const FIRST_BACKOFF_MS = 60_000;

/**
 * One run of the dispatcher (ADR-0013), started by the scheduler: opens a delivery for
 * every subscriber of each new event, issues the Lifecycle Commands it raises to every
 * Module concerned (the Lifecycle Coordinator's part, #21), then attempts those due.
 */
export async function dispatchDue(context: DispatchContext): Promise<void> {
  const { db, modules, now } = context;
  const statuses = await currentStatuses(
    context.statuses,
    db,
    modules.map((manifest) => manifest.moduleId),
  );
  await fanOut(context, statuses);
  const at = new Date(now()).toISOString();
  const due = await dueDeliveries(db, {
    at,
    recipients: {
      // Deliveries to a Module that is not Activated stay as they are, unattempted, until it is.
      events: [...statuses].filter(([, status]) => status === 'activated').map(([id]) => id),
      commands: reachableObligations(modules, statuses),
    },
    limit: BATCH_LIMIT,
  });
  for (const delivery of due) {
    try {
      const command = commandOf(delivery.event.eventType);
      if (command) {
        const { effect, outcome } = await carryOut(
          modules,
          { command, moduleId: delivery.key.subscriber, event: delivery.event },
          { db },
        );
        await deliver(db, delivery, effect, at, outcome);
        continue;
      }
      const handler = handlerFor(modules, delivery.key.subscriber, delivery.event.eventType);
      if (!handler) {
        // Its Module no longer subscribes: no retry can help, so it goes to review at once.
        await failAttempt(db, delivery, 'NO_SUBSCRIPTION', now(), { final: true });
        continue;
      }
      await deliver(db, delivery, await handler(delivery.event, { db }), at, null);
    } catch (error) {
      // A failed attempt stays with this delivery: the change that raised the
      // event and every other delivery are untouched (BEH-012).
      await failAttempt(db, delivery, errorCode(error), now());
    }
  }
}

/** The code a handler raised, or a generic one; an error's message may carry data and is never kept. */
function errorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(code) ? code : 'HANDLER_FAILED';
}

/** Counts the attempt, then waits longer before the next, or gives up after the last (BEH-012). */
async function failAttempt(
  db: D1Database,
  delivery: DueDelivery,
  code: string,
  now: number,
  { final = false } = {},
): Promise<void> {
  const attempts = delivery.attempts + 1;
  await recordFailedAttempt(db, delivery.key, {
    state: final || attempts >= MAX_ATTEMPTS ? 'failed' : 'retrying',
    attempts,
    nextAttemptAt: new Date(now + FIRST_BACKOFF_MS * 2 ** (attempts - 1)).toISOString(),
    at: new Date(now).toISOString(),
    errorCode: code,
  });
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

async function fanOut(
  { db, modules, now }: DispatchContext,
  statuses: ReadonlyMap<string, KnownOrUnknownStatus>,
): Promise<void> {
  const at = new Date(now()).toISOString();
  for (const event of await eventsToFanOut(db, BATCH_LIMIT)) {
    const subscribers = modules
      // A Retired Module has finished: a delivery to it would wait for good (#25).
      .filter(
        (manifest) =>
          statuses.get(manifest.moduleId) !== 'retired' &&
          manifest.eventSubscriptions.some(
            (subscription) => subscription.eventType === event.eventType,
          ),
      )
      .map((manifest) => manifest.moduleId);
    const commands = commandsRaisedBy(event.eventType, modules, statuses);
    await openDeliveries(db, event.eventId, subscribers, commands, at);
  }
}

/** The subscriber's effect, its idempotency record and the delivered state: one batch (BEH-013). */
async function deliver(
  db: D1Database,
  delivery: DueDelivery,
  effect: readonly D1PreparedStatement[],
  at: string,
  outcome: CommandOutcome | null,
): Promise<void> {
  await db
    .batch([
      idempotencyRecord(db, delivery.key, at),
      ...effect,
      markDelivered(db, delivery.key, at, outcome),
    ])
    .catch((error: unknown) => {
      // Another run handled it first: the effect is not written again, and it stays delivered.
      if (ALREADY_HANDLED.test(error instanceof Error ? error.message : String(error))) return;
      throw error;
    });
}
