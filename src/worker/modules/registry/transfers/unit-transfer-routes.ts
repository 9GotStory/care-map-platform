import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { ownTransferListQuerySchema } from '@shared/schemas/transfer';
import { transferDecisionSchema } from '@shared/schemas/work-queues';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, checkedQuery } from '../../../platform/http/refusal';
import { registryAction } from '../people/person-operation';
import { REGISTRY_PERMISSIONS, TRANSFER_ACTIONS } from '../permissions';
import { QUEUE_PAGE_SIZE } from '../work-queues/queue-row';
import { DECISION_ACTION, ownTransferBehind, settleTransfer } from './transfer-decision';
import { listOwnTransfers, type OwnTransferRow } from './transfer-queue';

const LIST = registryAction(TRANSFER_ACTIONS.listOwn);

/**
 * A request as its unit reads it. Of a Person it reaches no more it is told the name it asked
 * about, to which unit, and what became of it, and is given no way to them.
 */
const ownRequestView = async (c: Context<AppEnv>, row: OwnTransferRow) => ({
  handle: await c.var.handles.issue('transfer-request', row.requestId),
  fullName: row.fullName,
  personHandle: row.inReach === 1 ? await c.var.handles.issue('person', row.personId) : null,
  receivingUnit: { serviceUnitId: row.receivingUnitId, name: row.receivingUnitName },
  state: row.outcome === null ? ('open' as const) : ('resolved' as const),
  openedAt: row.openedAt,
  outcome:
    row.outcome === null || row.decidedAt === null
      ? null
      : {
          kind: row.outcome,
          reason: row.outcomeReason,
          cancelledBecause: row.cancelledBecause,
          at: row.decidedAt,
        },
});

/**
 * The Transfer requests a unit made (Spec #4 stories 110, 115; #59), reached by their own
 * session-bound handles and not through the Person: the unit that asked keeps them, also once it
 * is responsible for the Person no more.
 */
export const unitTransferRoutes = new Hono<AppEnv>()
  .get(
    '/',
    requirePermission(REGISTRY_PERMISSIONS, TRANSFER_ACTIONS.listOwn, LIST, ['identity', 'care']),
    checkedQuery(ownTransferListQuerySchema, LIST),
    zValidator('query', ownTransferListQuerySchema),
    async (c) => {
      const { page } = c.req.valid('query');
      const scope = c.var.organizationScope;
      // Only unit staff hold this action, so the scope is theirs; the whole district asked for none.
      const { rows, hasMore } =
        scope.kind === 'service-units'
          ? await listOwnTransfers(c.env.DB, scope, { page, size: QUEUE_PAGE_SIZE })
          : { rows: [], hasMore: false };
      // A list read records the list, its filters and the count, before anything is returned.
      await c.var.audit.record({
        ...LIST,
        outcome: 'granted',
        details: { list: 'own-transfer-requests', filters: { page }, resultCount: rows.length },
      });
      const requests = await Promise.all(rows.map((row) => ownRequestView(c, row)));
      c.header('Cache-Control', 'no-store');
      return c.json({ requests, page, pageSize: QUEUE_PAGE_SIZE, hasMore });
    },
  )
  .post(
    '/:handle/withdrawal',
    requirePermission(REGISTRY_PERMISSIONS, TRANSFER_ACTIONS.withdraw, DECISION_ACTION.withdrawn, [
      'care',
    ]),
    checkedBody(transferDecisionSchema, DECISION_ACTION.withdrawn),
    zValidator('json', transferDecisionSchema),
    async (c) =>
      settleTransfer(
        c,
        'withdrawn',
        await ownTransferBehind(c, c.req.param('handle')),
        c.req.valid('json').reason,
      ),
  );

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type UnitTransferRoutes = typeof unitTransferRoutes;
