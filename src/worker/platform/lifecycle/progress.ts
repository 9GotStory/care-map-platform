import { commandDeliveries, type CommandDelivery } from '../outbox/delivery-repository';
import type { LifecycleCommandType, LifecycleProgress, LifecycleProgressState } from './lifecycle';

/**
 * Where each Module concerned stands with a Lifecycle Command (#1 story 50), for the Module
 * whose event raised it. This is the platform's port to it: no Module reads the outbox.
 */

export { carriedOutByAll } from '../outbox/delivery-repository';

function progressState({ state, outcome }: CommandDelivery): LifecycleProgressState {
  if (state === 'failed') return 'failed';
  if (state !== 'delivered') return 'waiting';
  return outcome === 'withdrawn' ? 'withdrawn' : 'confirmed';
}

/**
 * The progress of the command that this version of the Person's record raised; none while it
 * raised none, or the command is still to be sent.
 */
export async function lifecycleProgress(
  db: D1Database,
  command: LifecycleCommandType,
  { personId, aggregateVersion }: { personId: string; aggregateVersion: number | undefined },
): Promise<LifecycleProgress[]> {
  if (aggregateVersion === undefined) return [];
  return (await commandDeliveries(db, command, { personId, aggregateVersion })).map((delivery) => ({
    moduleId: delivery.moduleId,
    state: progressState(delivery),
    settledAt: delivery.state === 'delivered' ? delivery.lastAttemptAt : null,
  }));
}
