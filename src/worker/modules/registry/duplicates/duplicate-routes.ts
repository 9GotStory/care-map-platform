import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { POSSIBLE_DUPLICATE_RESOLVED } from '@shared/modules/registry';
import { duplicateListQuerySchema, notTheSameSchema } from '@shared/schemas/work-queues';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, checkedQuery, refuse } from '../../../platform/http/refusal';
import { commitChange, type ExpectedRefusal } from '../../../platform/transactions';
import { DISPOSITION_STARTED_MEANWHILE, registryAction } from '../people/person-operation';
import { responsibleUnitOf } from '../people/person-repository';
import { PERSON_ACTIONS, QUEUE_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { itemBehind, itemToDecide } from '../work-items/decision';
import { standingOf } from '../work-items/queue-list';
import { ALREADY_DECIDED, resolvedByStatement } from '../work-items/work-item-repository';
import { placeOf, QUEUE_PAGE_SIZE, whereFrom } from '../work-queues/queue-row';
import { listPairs, placeOfPair, type ListedPair } from './duplicate-queue';
import { notSameStatement } from './not-same-mark';
import { pairRows, pairView, personIdsOf } from './pair-view';

const READ = registryAction(QUEUE_ACTIONS.read);
const MARK_NOT_SAME = registryAction(QUEUE_ACTIONS.markNotSame);
const READ_PERSON = registryAction(PERSON_ACTIONS.read);

/** The protected fields a comparison is made of: all that a person page shows. */
const VIEW_FIELDS = ['identity', 'residence', 'care', 'health'] as const;

/** Two decisions at once: the database keeps the first, and its mark (story 18). */
const DECIDED_MEANWHILE: ExpectedRefusal = {
  matches: /UNIQUE constraint failed: registry_(not_same_mark|work_item_resolution)\./,
  ...ALREADY_DECIDED,
};

/** A row of the queue, without its item's ID: names, places and units, never an identifier (story 22). */
const rowOf = (pair: ListedPair, now: number) => ({
  people: pair.people.map((person) => ({
    fullName: person.fullName,
    ...whereFrom(person),
    responsibleUnit: responsibleUnitOf(person),
  })),
  origin: pair.origin,
  ...standingOf(pair, now),
});

/**
 * Possible duplicate Persons (Spec #4 stories 56–58; #60): the office decides each pair.
 * Requests carry session-bound handles, never an item's or a Person's ID (story 19).
 */
export const duplicateRoutes = new Hono<AppEnv>()
  .get(
    '/',
    requirePermission(REGISTRY_PERMISSIONS, QUEUE_ACTIONS.read, READ, [
      'identity',
      'residence',
      'care',
    ]),
    checkedQuery(duplicateListQuerySchema, READ),
    zValidator('query', duplicateListQuerySchema),
    async (c) => {
      const query = c.req.valid('query');
      const { rows, hasMore } = await listPairs(
        c.env.DB,
        c.var.organizationScope,
        query,
        QUEUE_PAGE_SIZE,
      );
      // A list read records the list, its filters and the count, before anything is returned.
      await c.var.audit.record({
        ...READ,
        outcome: 'granted',
        details: { list: 'possible-duplicate-pairs', filters: query, resultCount: rows.length },
      });
      const items = await Promise.all(
        rows.map(async (pair) => ({
          handle: await c.var.handles.issue('work-item', pair.itemId),
          ...rowOf(pair, c.var.now()),
        })),
      );
      c.header('Cache-Control', 'no-store');
      return c.json({ items, page: query.page, pageSize: QUEUE_PAGE_SIZE, hasMore });
    },
  )
  .get(
    '/:handle',
    // Each record is shown whole, so reading a Person is decided too, not only the queue.
    requirePermission(REGISTRY_PERMISSIONS, PERSON_ACTIONS.read, READ_PERSON, VIEW_FIELDS),
    requirePermission(REGISTRY_PERMISSIONS, QUEUE_ACTIONS.read, READ, VIEW_FIELDS),
    async (c) => {
      const found = await itemBehind(c, 'possible_duplicate', c.req.param('handle'));
      if ('refusal' in found) return refuse(c, READ, found.refusal);
      const { item } = found;
      const people = await pairRows(c.env.DB, c.var.organizationScope, item);
      // The protected reads are recorded before anything is returned (ADR-0029): the pair's, and
      // each Person's, for their record is shown whole.
      await c.var.audit.record({ ...READ, outcome: 'granted', targetReference: item.itemId });
      for (const { personId } of people) {
        await c.var.audit.record({ ...READ_PERSON, outcome: 'granted', targetReference: personId });
      }
      c.header('Cache-Control', 'no-store');
      return c.json(await pairView(c, item, people));
    },
  )
  // Where a pair stands in a list, for the row to mark and the pair that follows it. A place
  // names nobody, so only refusals are recorded, as for the counts.
  .get(
    '/:handle/place',
    requirePermission(REGISTRY_PERMISSIONS, QUEUE_ACTIONS.read, READ),
    checkedQuery(duplicateListQuerySchema, READ),
    zValidator('query', duplicateListQuerySchema),
    async (c) => {
      const found = await itemBehind(c, 'possible_duplicate', c.req.param('handle'));
      if ('refusal' in found) return refuse(c, READ, found.refusal);
      const { item } = found;
      c.header('Cache-Control', 'no-store');
      return c.json(placeOf(await placeOfPair(c.env.DB, c.req.valid('query'), item)));
    },
  )
  .post(
    '/:handle/not-the-same',
    requirePermission(REGISTRY_PERMISSIONS, QUEUE_ACTIONS.markNotSame, MARK_NOT_SAME, VIEW_FIELDS),
    checkedBody(notTheSameSchema, MARK_NOT_SAME),
    zValidator('json', notTheSameSchema),
    async (c) => {
      const decision = await itemToDecide(
        c,
        'possible_duplicate',
        c.req.param('handle'),
        c.req.valid('json').reason,
      );
      if ('refusal' in decision) return refuse(c, MARK_NOT_SAME, decision.refusal);
      const { item, reason } = decision;
      const decided = {
        reason,
        at: new Date(c.var.now()).toISOString(),
        by: c.var.account.userId,
      };
      await commitChange(c.env.DB, {
        changes: [
          notSameStatement(c.env.DB, { personIds: personIdsOf(item), ...decided }),
          resolvedByStatement(c.env.DB, {
            itemId: item.itemId,
            outcome: 'not_same',
            operation: { action: QUEUE_ACTIONS.markNotSame, reference: item.valuesKey },
            ...decided,
          }),
        ],
        events: [
          c.var.outbox.event({
            ...POSSIBLE_DUPLICATE_RESOLVED,
            aggregateId: item.itemId,
            aggregateVersion: 1,
            payload: { outcome: 'not_same' },
          }),
        ],
        audit: c.var.audit,
        entry: { ...MARK_NOT_SAME, outcome: 'granted', targetReference: item.itemId, reason },
        refusals: [DECIDED_MEANWHILE, DISPOSITION_STARTED_MEANWHILE],
      });
      return c.json({ decided: true as const });
    },
  );
