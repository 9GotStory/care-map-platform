import type { Condition } from '../condition';
import type { BackendModuleManifest } from '../modules/manifest';
import { holdsData } from '../modules/owned-data';
import type { KnownOrUnknownStatus } from '../modules/module-status';
import type { CommandOutcome, RaisedCommand, Recipients } from '../outbox/delivery-repository';
import type { HandlerContext, Statement } from '../outbox/handler';
import type { RecordedEvent } from '../outbox/outbox';
import type { LifecycleCommandType } from './lifecycle';

/**
 * The Lifecycle Coordinator (ADR-0013, GLOSSARY; #21): which commands an event raises, which
 * Modules must carry them out, and handing one over. The outbox carries them, so delivery,
 * retries, the review of failures and idempotency are the same as any event's (BEH-012, BEH-013).
 */

type Statuses = ReadonlyMap<string, KnownOrUnknownStatus>;

/** Whether the Module declares Person data, and so has Lifecycle Obligations (BEH-066). */
export const holdsPersonData = ({ processingDeclaration }: BackendModuleManifest): boolean =>
  processingDeclaration.requiredData.length > 0;

/** Each cause a registered Module declares, with the Module whose event it is. */
const causesAmong = (modules: readonly BackendModuleManifest[]) =>
  modules.flatMap(({ moduleId, lifecycleCauses = [] }) =>
    lifecycleCauses.map((cause) => ({ ...cause, causedBy: moduleId })),
  );

/**
 * Whether the Module's own events cause this command, as the registry's cause both: it is the
 * Module that coordinates the command, and acts on what it holds itself (#105).
 */
export const coordinates = (
  { lifecycleCauses = [] }: BackendModuleManifest,
  command: LifecycleCommandType,
): boolean => lifecycleCauses.some((cause) => cause.command === command);

/**
 * The event types that will put this Module under a Lifecycle Command once handed out: every
 * cause but its own.
 */
export const eventTypesObliging = (
  manifest: BackendModuleManifest,
  modules: readonly BackendModuleManifest[],
): string[] =>
  holdsPersonData(manifest)
    ? causesAmong(modules)
        .filter(({ causedBy }) => causedBy !== manifest.moduleId)
        .map(({ eventType }) => eventType)
    : [];

/**
 * The commands an event of this type raises, each to every Module that declares Person data
 * but the one whose event it is, in any status but Retired (Spec #1, Lifecycle Coordinator;
 * BEH-066). A Module whose status cannot be told is concerned until it can.
 */
export function commandsRaisedBy(
  eventType: string,
  modules: readonly BackendModuleManifest[],
  statuses: Statuses,
): RaisedCommand[] {
  return causesAmong(modules)
    .filter((cause) => cause.eventType === eventType)
    .map(({ command, causedBy }) => ({
      command,
      concerned: modules
        .filter(
          (manifest) =>
            holdsPersonData(manifest) &&
            manifest.moduleId !== causedBy &&
            statuses.get(manifest.moduleId) !== 'retired',
        )
        .map(({ moduleId }) => moduleId),
    }));
}

/**
 * The commands that can be handed over now. They are Lifecycle Obligations, met in any status
 * but Retired (BEH-009); a status that cannot be told holds them back, as it does everything
 * else (BEH-008). One whose Module has no handler yet stays outstanding, and has not failed.
 */
export const reachableObligations = (
  modules: readonly BackendModuleManifest[],
  statuses: Statuses,
): Recipients['commands'] =>
  modules
    .filter(({ moduleId }) => {
      const status = statuses.get(moduleId);
      return status !== undefined && status !== 'retired' && status !== 'unknown';
    })
    .flatMap(({ moduleId, lifecycleHandlers }) =>
      lifecycleHandlers.map(({ command }) => ({ moduleId, command })),
    );

/** What carrying out a command writes, and how it is confirmed. */
export interface CarriedOut {
  effect: readonly Statement[];
  outcome: CommandOutcome;
  /** What must not hold once the effect is written, or nothing is confirmed (BEH-016). */
  unless?: Condition;
}

/**
 * Whether the Module still holds anything about a Person, asked of its own tables. One that
 * declares Person data and not how to tell counts as holding it while it holds anything at all.
 */
export const stillHolds = (manifest: BackendModuleManifest, personId: string): Condition =>
  holdsPersonData(manifest)
    ? (manifest.recordsAbout?.(personId) ?? holdsData(manifest))
    : { sql: '0', binds: [] };

/**
 * What one Module does with its command, if what it was sent for still stands: a command
 * whose cause was corrected meanwhile is withdrawn, and the Module changes nothing (BEH-014).
 */
export async function carryOut(
  modules: readonly BackendModuleManifest[],
  sent: { command: LifecycleCommandType; moduleId: string; event: RecordedEvent },
  db: D1Database,
  context: HandlerContext,
): Promise<CarriedOut> {
  const { command, event } = sent;
  const cause = causesAmong(modules).find(
    (one) => one.command === command && one.eventType === event.payload.cause,
  );
  const module = modules.find(({ moduleId }) => moduleId === sent.moduleId);
  const handler = module?.lifecycleHandlers.find((one) => one.command === command);
  if (!cause || !module || !handler) throw new UnknownCause();
  if (!(await cause.stillStands(event, { db }))) return { effect: [], outcome: 'withdrawn' };
  const effect = await handler.handle(
    {
      commandId: event.eventId,
      command,
      personId: event.aggregateId,
      issuedAt: event.occurredAt,
    },
    context,
  );
  return {
    effect,
    outcome: 'carried_out',
    // A Module's word is not enough here: what it disposed of is looked for in the same change.
    unless: command === 'data-disposition' ? stillHolds(module, event.aggregateId) : undefined,
  };
}

/** No registered Module declares what the command was sent for, so nobody can say it still stands. */
class UnknownCause extends Error {
  readonly code = 'UNKNOWN_CAUSE';
}
