import type { BackendModuleManifest } from '../modules/manifest';
import type { KnownOrUnknownStatus } from '../modules/module-status';
import type { CommandOutcome, RaisedCommand, Recipients } from '../outbox/delivery-repository';
import type { HandlerContext, RecordedEvent } from '../outbox/outbox';
import type { LifecycleCommandType } from './lifecycle';

/**
 * The Lifecycle Coordinator (ADR-0013, GLOSSARY; #21): which commands an event raises, which
 * Modules must carry them out, and handing one over. The outbox carries them, so delivery,
 * retries, the review of failures and idempotency are the same as any event's (BEH-012, BEH-013).
 */

type Statuses = ReadonlyMap<string, KnownOrUnknownStatus>;

/** Whether the Module declares Person data, and so has Lifecycle Obligations (BEH-066). */
const holdsPersonData = ({ processingDeclaration }: BackendModuleManifest): boolean =>
  processingDeclaration.requiredData.length > 0;

/** The event types that will put this Module under a Lifecycle Command once handed out. */
export const eventTypesObliging = (
  manifest: BackendModuleManifest,
  modules: readonly BackendModuleManifest[],
): string[] =>
  holdsPersonData(manifest)
    ? modules.flatMap(({ lifecycleCauses = [] }) => lifecycleCauses.map((cause) => cause.eventType))
    : [];

/**
 * The commands an event of this type raises, each to every Module that declares Person data,
 * in any status but Retired (Spec #1, Lifecycle Coordinator; BEH-066). A Module whose status
 * cannot be told is concerned until it can.
 */
export function commandsRaisedBy(
  eventType: string,
  modules: readonly BackendModuleManifest[],
  statuses: Statuses,
): RaisedCommand[] {
  const concerned = modules
    .filter(
      (manifest) => holdsPersonData(manifest) && statuses.get(manifest.moduleId) !== 'retired',
    )
    .map(({ moduleId }) => moduleId);
  return modules
    .flatMap(({ lifecycleCauses = [] }) => lifecycleCauses)
    .filter((cause) => cause.eventType === eventType)
    .map(({ command }) => ({ command, concerned }));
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

/**
 * What one Module does with its command, if what it was sent for still stands: a command
 * whose cause was corrected meanwhile is withdrawn, and the Module changes nothing (BEH-014).
 */
export async function carryOut(
  modules: readonly BackendModuleManifest[],
  sent: { command: LifecycleCommandType; moduleId: string; event: RecordedEvent },
  context: HandlerContext,
): Promise<{ effect: readonly D1PreparedStatement[]; outcome: CommandOutcome }> {
  const { command, event } = sent;
  const cause = modules
    .flatMap(({ lifecycleCauses = [] }) => lifecycleCauses)
    .find((one) => one.command === command && one.eventType === event.payload.cause);
  const handler = modules
    .find(({ moduleId }) => moduleId === sent.moduleId)
    ?.lifecycleHandlers.find((one) => one.command === command);
  if (!cause || !handler) throw new UnknownCause();
  if (!(await cause.stillStands(event, context))) return { effect: [], outcome: 'withdrawn' };
  const effect = await handler.handle(
    {
      commandId: event.eventId,
      command,
      personId: event.aggregateId,
      issuedAt: event.occurredAt,
    },
    context,
  );
  return { effect, outcome: 'carried_out' };
}

/** No registered Module declares what the command was sent for, so nobody can say it still stands. */
class UnknownCause extends Error {
  readonly code = 'UNKNOWN_CAUSE';
}
