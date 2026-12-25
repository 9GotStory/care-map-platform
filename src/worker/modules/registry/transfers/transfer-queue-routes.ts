import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { transferDecisionSchema, transferListQuerySchema } from '@shared/schemas/work-queues';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, checkedQuery, refuse } from '../../../platform/http/refusal';
import { registryAction } from '../people/person-operation';
import { QUEUE_ACTIONS, REGISTRY_PERMISSIONS, TRANSFER_DECISION_ACTIONS } from '../permissions';
import { standingOf } from '../work-items/queue-list';
import { placeOf, QUEUE_PAGE_SIZE, whereFrom } from '../work-queues/queue-row';
import { DECISION_ACTION, settleTransfer, transferBehind } from './transfer-decision';
import { listTransfers, placeOfTransfer, type ListedTransferRow } from './transfer-queue';
import { transferView } from './transfer-view';

const READ = registryAction(QUEUE_ACTIONS.read);

/** The protected fields a request is shown with: who, where they live, and whose care they are in. */
const FIELDS = ['identity', 'residence', 'care'] as const;

/** A row of the queue, without its request's ID: names, places and units, never an identifier (story 22). */
const rowOf = (row: ListedTransferRow, now: number) => ({
  fullName: row.fullName,
  ...whereFrom(row),
  currentUnit: { serviceUnitId: row.currentUnitId, name: row.currentUnitName },
  receivingUnit: { serviceUnitId: row.receivingUnitId, name: row.receivingUnitName },
  ...standingOf(row, now),
});

/**
 * Transfer requests (Spec #4 stories 107–119; #59): the office decides each one. Requests to the
 * server carry session-bound handles, never a Transfer request's or a Person's ID (story 19).
 */
export const transferQueueRoutes = new Hono<AppEnv>()
  .get(
    '/',
    requirePermission(REGISTRY_PERMISSIONS, QUEUE_ACTIONS.read, READ, FIELDS),
    checkedQuery(transferListQuerySchema, READ),
    zValidator('query', transferListQuerySchema),
    async (c) => {
      const query = c.req.valid('query');
      const { rows, hasMore } = await listTransfers(c.env.DB, query, QUEUE_PAGE_SIZE);
      // A list read records the list, its filters and the count, before anything is returned.
      await c.var.audit.record({
        ...READ,
        outcome: 'granted',
        details: { list: 'transfer-requests', filters: query, resultCount: rows.length },
      });
      const items = await Promise.all(
        rows.map(async (row) => ({
          handle: await c.var.handles.issue('transfer-request', row.requestId),
          ...rowOf(row, c.var.now()),
        })),
      );
      c.header('Cache-Control', 'no-store');
      return c.json({ items, page: query.page, pageSize: QUEUE_PAGE_SIZE, hasMore });
    },
  )
  .get(
    '/:handle',
    requirePermission(REGISTRY_PERMISSIONS, QUEUE_ACTIONS.read, READ, FIELDS),
    async (c) => {
      const found = await transferBehind(c, c.req.param('handle'));
      if ('refusal' in found) return refuse(c, READ, found.refusal);
      const { row } = found;
      // The protected read is recorded before anything is returned (ADR-0029).
      await c.var.audit.record({ ...READ, outcome: 'granted', targetReference: row.requestId });
      c.header('Cache-Control', 'no-store');
      return c.json(await transferView(c, row));
    },
  )
  // Where a request stands in a list, for the row to mark and the one that follows it. A place
  // names nobody, so only refusals are recorded, as for the counts.
  .get(
    '/:handle/place',
    requirePermission(REGISTRY_PERMISSIONS, QUEUE_ACTIONS.read, READ),
    checkedQuery(transferListQuerySchema, READ),
    zValidator('query', transferListQuerySchema),
    async (c) => {
      const found = await transferBehind(c, c.req.param('handle'));
      if ('refusal' in found) return refuse(c, READ, found.refusal);
      const { requestId, openedAt, decidedAt } = found.row;
      const item = { itemId: requestId, openedAt, decidedAt };
      c.header('Cache-Control', 'no-store');
      return c.json(placeOf(await placeOfTransfer(c.env.DB, c.req.valid('query'), item)));
    },
  )
  .post(
    '/:handle/approval',
    requirePermission(
      REGISTRY_PERMISSIONS,
      TRANSFER_DECISION_ACTIONS.approve,
      DECISION_ACTION.approved,
      FIELDS,
    ),
    checkedBody(transferDecisionSchema, DECISION_ACTION.approved),
    zValidator('json', transferDecisionSchema),
    async (c) =>
      settleTransfer(
        c,
        'approved',
        await transferBehind(c, c.req.param('handle')),
        c.req.valid('json').reason,
      ),
  )
  .post(
    '/:handle/rejection',
    requirePermission(
      REGISTRY_PERMISSIONS,
      TRANSFER_DECISION_ACTIONS.reject,
      DECISION_ACTION.rejected,
      FIELDS,
    ),
    checkedBody(transferDecisionSchema, DECISION_ACTION.rejected),
    zValidator('json', transferDecisionSchema),
    async (c) =>
      settleTransfer(
        c,
        'rejected',
        await transferBehind(c, c.req.param('handle')),
        c.req.valid('json').reason,
      ),
  );
