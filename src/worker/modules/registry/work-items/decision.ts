import type { Context } from 'hono';
import { DATA_QUALITY_ITEM_RESOLVED } from '@shared/modules/registry';
import type { ItemOutcome } from '@shared/schemas/work-queues';
import { authorize } from '../../../platform/authorization/authorization';
import type { AppEnv } from '../../../platform/http/app-env';
import type { Refusal } from '../../../platform/http/refusal';
import { registryAction } from '../people/person-operation';
import { QUEUE_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import {
  ALREADY_DECIDED,
  findItem,
  type WorkItemQueue,
  type WorkItemRow,
} from './work-item-repository';

/** How deciding an item is recorded, whichever operation resolves it. */
export const DECIDE = registryAction(QUEUE_ACTIONS.decideItem);

/** What a refused or unknown handle gets: nothing that says whether an item exists. */
export const ITEM_NOT_FOUND = {
  code: 'ITEM_NOT_FOUND',
  message: 'No such item',
  status: 404,
} as const;

/** Whether the signed-in account may decide items. */
export const mayDecide = (c: Context<AppEnv>): boolean =>
  authorize(c.var.account, {
    permissions: REGISTRY_PERMISSIONS,
    action: QUEUE_ACTIONS.decideItem,
  }).allowed;

/** The item of this queue behind a handle, or the refusal that says there is none. */
export async function itemBehind<Q extends WorkItemQueue>(
  c: Context<AppEnv>,
  queue: Q,
  handle: string,
): Promise<{ item: WorkItemRow<Q> } | { refusal: Refusal }> {
  const itemId = await c.var.handles.resolve('work-item', handle);
  const item = itemId ? await findItem(c.env.DB, queue, itemId) : null;
  return item ? { item } : { refusal: { ...ITEM_NOT_FOUND, target: itemId } };
}

/**
 * The item a decision is for, with its reason; or why it cannot be decided: no such item,
 * already decided (story 18), or no reason stated (story 10), refused here and not only
 * in the form. Two decisions at once are settled by the database.
 */
export async function itemToDecide<Q extends WorkItemQueue>(
  c: Context<AppEnv>,
  queue: Q,
  handle: string,
  stated: string,
): Promise<{ item: WorkItemRow<Q>; reason: string } | { refusal: Refusal }> {
  const found = await itemBehind(c, queue, handle);
  if ('refusal' in found) return found;
  const { item } = found;
  if (item.outcome !== null) {
    return { refusal: { ...ALREADY_DECIDED, status: 409, target: item.itemId } };
  }
  const reason = stated.trim();
  if (reason === '') {
    return {
      refusal: {
        code: 'REASON_REQUIRED',
        message: 'State the reason for this decision',
        status: 422,
        target: item.itemId,
      },
    };
  }
  return { item, reason };
}

/** The event that tells an item's owner it was decided, and how. */
export const itemResolvedEvent = (c: Context<AppEnv>, item: WorkItemRow, outcome: ItemOutcome) =>
  c.var.outbox.event({
    ...DATA_QUALITY_ITEM_RESOLVED,
    aggregateId: item.itemId,
    // An item is decided once, so its decision is its only version.
    aggregateVersion: 1,
    payload: { ownerModuleId: item.ownerModuleId, itemType: item.itemType, outcome },
  });
