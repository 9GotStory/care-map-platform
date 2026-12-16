import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { dataQualityListQuerySchema, itemConfirmationSchema } from '@shared/schemas/work-queues';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, checkedQuery, refuse } from '../../../platform/http/refusal';
import { commitChange } from '../../../platform/transactions';
import { calendarDaysSince } from '../../../platform/thai-calendar';
import { registryAction } from '../people/person-operation';
import { QUEUE_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { QUEUE_PAGE_SIZE, whereFrom } from '../work-queues/queue-row';
import { listItems, placeInList, type ListedItemRow } from './data-quality-list';
import { DECIDE, ITEM_NOT_FOUND, itemResolvedEvent, itemToDecide } from './decision';
import { itemView } from './item-view';
import { currentVillageValues, isVillageItem } from './village-conflict';
import { confirmationStatement, DECISION_REFUSALS, findItem } from './work-item-repository';

const READ = registryAction(QUEUE_ACTIONS.read);

/** The protected fields an item's view is made of. */
const VIEW_FIELDS = ['identity', 'residence', 'care'] as const;

/** A row of the queue, without its item's ID: names and places, never an identifier (story 22). */
function rowOf(row: ListedItemRow, now: number) {
  return {
    ownerModuleId: row.ownerModuleId,
    itemType: row.itemType,
    subject: {
      kind: row.subjectKind,
      houseNumber: row.houseNumber,
      ...whereFrom(row),
      firstPerson: row.firstPerson,
      othersCount: Math.max(0, row.peopleCount - 1),
    },
    state: row.decidedAt === null ? ('open' as const) : ('resolved' as const),
    openedAt: row.openedAt,
    // A decided item no longer waits.
    waitedDays: row.decidedAt === null ? calendarDaysSince(row.openedAt, now) : null,
    decided:
      row.outcome === null || row.decidedAt === null
        ? null
        : { outcome: row.outcome, at: row.decidedAt },
  };
}

/**
 * Data Quality Review (Spec #4 stories 5–22, 41–46; #55): the office works the items one
 * at a time. Requests carry session-bound handles, never an item's or a Person's ID (story 19).
 */
export const dataQualityRoutes = new Hono<AppEnv>()
  .get(
    '/',
    requirePermission(REGISTRY_PERMISSIONS, QUEUE_ACTIONS.read, READ, ['identity', 'residence']),
    checkedQuery(dataQualityListQuerySchema, READ),
    zValidator('query', dataQualityListQuerySchema),
    async (c) => {
      const query = c.req.valid('query');
      const { rows, hasMore } = await listItems(c.env.DB, query, QUEUE_PAGE_SIZE);
      // A list read records the list, its filters and the count, before anything is returned.
      await c.var.audit.record({
        ...READ,
        outcome: 'granted',
        details: { list: 'data-quality', filters: query, resultCount: rows.length },
      });
      const items = await Promise.all(
        rows.map(async (row) => ({
          handle: await c.var.handles.issue('work-item', row.itemId),
          ...rowOf(row, c.var.now()),
        })),
      );
      c.header('Cache-Control', 'no-store');
      return c.json({ items, page: query.page, pageSize: QUEUE_PAGE_SIZE, hasMore });
    },
  )
  .get(
    '/:handle',
    requirePermission(REGISTRY_PERMISSIONS, QUEUE_ACTIONS.read, READ, VIEW_FIELDS),
    async (c) => {
      const itemId = await c.var.handles.resolve('work-item', c.req.param('handle'));
      const item = itemId ? await findItem(c.env.DB, itemId) : null;
      if (!item) return refuse(c, READ, { ...ITEM_NOT_FOUND, target: itemId });
      // The protected read is recorded before anything is returned (ADR-0029).
      await c.var.audit.record({ ...READ, outcome: 'granted', targetReference: item.itemId });
      c.header('Cache-Control', 'no-store');
      return c.json(await itemView(c, item));
    },
  )
  // Where an item stands in a list, for the row to mark and the item that follows it. A
  // place names nobody, so only refusals are recorded, as for the counts.
  .get(
    '/:handle/place',
    requirePermission(REGISTRY_PERMISSIONS, QUEUE_ACTIONS.read, READ),
    checkedQuery(dataQualityListQuerySchema, READ),
    zValidator('query', dataQualityListQuerySchema),
    async (c) => {
      const itemId = await c.var.handles.resolve('work-item', c.req.param('handle'));
      const item = itemId ? await findItem(c.env.DB, itemId) : null;
      if (!item) return refuse(c, READ, { ...ITEM_NOT_FOUND, target: itemId });
      const { before, listed } = await placeInList(c.env.DB, c.req.valid('query'), item);
      c.header('Cache-Control', 'no-store');
      return c.json({
        page: Math.floor(before / QUEUE_PAGE_SIZE) + 1,
        index: before % QUEUE_PAGE_SIZE,
        listed,
      });
    },
  )
  .post(
    '/:handle/confirmation',
    requirePermission(REGISTRY_PERMISSIONS, QUEUE_ACTIONS.decideItem, DECIDE, VIEW_FIELDS),
    checkedBody(itemConfirmationSchema, DECIDE),
    zValidator('json', itemConfirmationSchema),
    async (c) => {
      const { version, ...stated } = c.req.valid('json');
      const decision = await itemToDecide(c, c.req.param('handle'), stated.reason);
      if ('refusal' in decision) return refuse(c, DECIDE, decision.refusal);
      const { item, reason } = decision;
      const current = isVillageItem(item)
        ? await currentVillageValues(c.env.DB, item.subjectId)
        : undefined;
      await commitChange(c.env.DB, {
        changes: [
          confirmationStatement(c.env.DB, {
            itemId: item.itemId,
            version,
            valuesKey: current ?? item.valuesKey,
            reason,
            at: new Date(c.var.now()).toISOString(),
            by: c.var.account.userId,
          }),
        ],
        events: [itemResolvedEvent(c, item, 'confirmed')],
        audit: c.var.audit,
        entry: { ...DECIDE, outcome: 'granted', targetReference: item.itemId, reason },
        refusals: DECISION_REFUSALS,
      });
      return c.json({ decided: true as const });
    },
  );
