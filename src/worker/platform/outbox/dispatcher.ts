import type { BackendModuleManifest } from '../modules/manifest';
import {
  carryOut,
  commandsRaisedBy,
  reachableObligations,
  type CarriedOut,
} from '../lifecycle/coordinator';
import { CommandPostponed, commandOf } from '../lifecycle/lifecycle';
import {
  currentStandings,
  type ModuleStanding,
  type ModuleStatusSource,
} from '../modules/module-status';
import { writeOperationalLog } from '../operational-log';
import {
  ALREADY_HANDLED,
  dueDeliveries,
  eventsToFanOut,
  idempotencyRecord,
  markDelivered,
  NOT_DELIVERED,
  openDeliveries,
  postpone,
  recordFailedAttempt,
  type DeliveryKey,
  type DueDelivery,
} from './delivery-repository';
import type { Statement } from './handler';
import { OwnTables, tableNames } from './own-tables';

export interface DispatchContext {
  db: D1Database;
  /** The statically registered Modules; their manifests declare the subscriptions. */
  modules: readonly BackendModuleManifest[];
  /** Only an Activated Module receives events; an unknown status counts as not (BEH-008). */
  statuses: ModuleStatusSource;
  now: () => number;
  newId: () => string;
}

/**
 * How many events one batch of a run fans out, and how many deliveries it attempts, at most.
 * Provisional until the capacity test sets it (OI-41).
 */
const BATCH_LIMIT = 50;

/**
 * How long a run goes on starting batches: half the minute between runs, so that the last
 * batch and the scheduled jobs after it have the rest. Provisional until the capacity test
 * sets it (OI-41).
 */
const RUN_BUDGET_MS = 30_000;

/** A delivery is failed, and waits for review, after this many attempts (BEH-012). */
export const MAX_ATTEMPTS = 5;

/** The wait after the first failed attempt; each later wait is twice the last. */
const FIRST_BACKOFF_MS = 60_000;

/** How long a command that may not be acted on yet waits before it is asked again. */
const POSTPONED_MS = 15 * 60_000;

/**
 * One run of the dispatcher (ADR-0013), started by the scheduler: batch after batch, until
 * nothing is left due or its time budget is spent (#82). What is left waits for the next run.
 */
export async function dispatchDue(context: DispatchContext): Promise<void> {
  const { db, now } = context;
  const run: Run = { db, now, correlationId: context.newId(), attempted: [] };
  const until = now() + RUN_BUDGET_MS;
  while ((await dispatchBatch(context, run)) && now() < until);
}

/**
 * One batch of a run: opens a delivery for every subscriber of each new event, issues the
 * Lifecycle Commands it raises to every Module concerned (the Lifecycle Coordinator's part,
 * #21), then attempts those due. Whether it was a full one, and so may have left some behind.
 */
async function dispatchBatch(context: DispatchContext, run: Run): Promise<boolean> {
  const { db, modules, now } = context;
  const standings = await currentStandings(context.statuses, db, modules);
  const fannedOut = await fanOut(context, standings);
  const at = new Date(now()).toISOString();
  const due = await dueDeliveries(db, {
    at,
    recipients: {
      // Deliveries to a Module that is not Activated stay as they are, unattempted, until it is.
      events: [...standings].filter(([, standing]) => standing === 'activated').map(([id]) => id),
      commands: reachableObligations(modules, standings),
    },
    attempted: run.attempted,
    limit: BATCH_LIMIT,
  });
  const full = fannedOut === BATCH_LIMIT || due.length === BATCH_LIMIT;
  if (due.length === 0) return full;
  const existing = await tableNames(db);
  for (const delivery of due) {
    run.attempted.push(delivery.key);
    const subscriber = modules.find(({ moduleId }) => moduleId === delivery.key.subscriber);
    const tables = new OwnTables(db, subscriber?.ownedTables.tables ?? [], existing);
    try {
      const command = commandOf(delivery.event.eventType);
      const handler = subscriber?.eventSubscriptions.find(
        ({ eventType }) => eventType === delivery.event.eventType,
      )?.handle;
      if (!command && !handler) {
        // Its Module no longer subscribes: no retry can help, so it goes to review at once.
        await failAttempt(run, delivery, 'NO_SUBSCRIPTION', { final: true });
        continue;
      }
      const handled: Handled = command
        ? await carryOut(
            modules,
            { command, moduleId: delivery.key.subscriber, event: delivery.event },
            db,
            tables.context,
          )
        : { effect: (await handler?.(delivery.event, tables.context)) ?? [], outcome: null };
      await deliver(db, delivery, at, tables.checkedChanges(handled.effect), handled);
    } catch (error) {
      if (error instanceof CommandPostponed) {
        await postpone(db, delivery.key, new Date(now() + POSTPONED_MS).toISOString());
        continue;
      }
      // A failed attempt stays with this delivery: the change that raised the
      // event and every other delivery are untouched (BEH-012).
      await failAttempt(run, delivery, errorCode(error));
    }
  }
  return full;
}

/** The Module confirmed a Data Disposition while it still holds something about the Person. */
class StillHoldsData extends Error {
  readonly code = 'STILL_HOLDS_DATA';
}

/** The code a handler raised, or a generic one; an error's message may carry data and is never kept. */
function errorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(code) ? code : 'HANDLER_FAILED';
}

/** What one run keeps from batch to batch, and what it records and logs a failed attempt with. */
interface Run {
  db: D1Database;
  now: () => number;
  correlationId: string;
  /** Every delivery it has attempted: none is attempted twice, whatever became of it (#82). */
  attempted: DeliveryKey[];
}

/**
 * Counts the attempt, then waits longer before the next, or gives up after the last (BEH-012).
 * An attempt that cannot be recorded leaves its delivery as last recorded, for a later run to
 * attempt again: it is logged, and never ends the run for the deliveries after it (#84).
 */
async function failAttempt(
  { db, now: clock, correlationId }: Run,
  delivery: DueDelivery,
  code: string,
  { final = false } = {},
): Promise<void> {
  const now = clock();
  const attempts = delivery.attempts + 1;
  try {
    await recordFailedAttempt(db, delivery.key, {
      state: final || attempts >= MAX_ATTEMPTS ? 'failed' : 'retrying',
      attempts,
      nextAttemptAt: new Date(now + FIRST_BACKOFF_MS * 2 ** (attempts - 1)).toISOString(),
      at: new Date(now).toISOString(),
      errorCode: code,
    });
  } catch {
    // The error's message may carry data and is never kept: the event and its subscriber
    // are named by reference alone (BEH-051).
    writeOperationalLog({
      level: 'error',
      code: 'DELIVERY_ATTEMPT_NOT_RECORDED',
      message: `${delivery.key.eventId} to ${delivery.key.subscriber}`,
      correlationId,
    });
  }
}

/** Opens the deliveries of the oldest new events, and answers how many events there were. */
async function fanOut(
  { db, modules, now }: DispatchContext,
  standings: ReadonlyMap<string, ModuleStanding>,
): Promise<number> {
  const at = new Date(now()).toISOString();
  const events = await eventsToFanOut(db, BATCH_LIMIT);
  for (const event of events) {
    const subscribers = modules
      .filter((manifest) =>
        manifest.eventSubscriptions.some(
          (subscription) => subscription.eventType === event.eventType,
        ),
      )
      .map((manifest) => manifest.moduleId);
    const commands = commandsRaisedBy(event.eventType, modules, standings);
    await openDeliveries(db, event.eventId, subscribers, commands, at);
  }
  return events.length;
}

/** What handling a delivery came to: a Lifecycle Command carried out, or a Domain Event's effect. */
type Handled = CarriedOut | { effect: readonly Statement[]; outcome: null; unless?: undefined };

/** The subscriber's effect, its idempotency record and the delivered state: one batch (BEH-013). */
async function deliver(
  db: D1Database,
  delivery: DueDelivery,
  at: string,
  effect: readonly D1PreparedStatement[],
  { outcome, unless }: Pick<Handled, 'outcome' | 'unless'>,
): Promise<void> {
  await db
    .batch([
      idempotencyRecord(db, delivery.key, at),
      ...effect,
      markDelivered(db, delivery.key, at, outcome, unless),
    ])
    .catch((error: unknown) => {
      // Another run handled it first: the effect is not written again, and it stays delivered.
      const message = error instanceof Error ? error.message : String(error);
      if (ALREADY_HANDLED.test(message)) return;
      if (NOT_DELIVERED.test(message)) throw new StillHoldsData();
      throw error;
    });
}
