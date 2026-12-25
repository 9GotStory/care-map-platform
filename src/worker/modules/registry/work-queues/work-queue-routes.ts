import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { itemTypeKey } from '@shared/schemas/data-quality';
import { CARE_RESPONSIBILITY_CHANGED, REGISTRY_MODULE } from '@shared/modules/registry';
import { peopleListQuerySchema } from '@shared/schemas/person';
import { unitAssignmentSchema } from '@shared/schemas/work-queues';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, checkedQuery, refuse } from '../../../platform/http/refusal';
import { commitChange, type ExpectedRefusal } from '../../../platform/transactions';
import { duplicateRoutes } from '../duplicates/duplicate-routes';
import { exists, SERVICE_UNIT_NOT_FOUND } from '../master-data/master-data-repository';
import { DECEASED_MEANWHILE, NOT_ACTIVE_MEANWHILE } from '../people/person-operation';
import { QUEUE_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { countPendingTransfers } from '../transfers/transfer-queue';
import { transferQueueRoutes } from '../transfers/transfer-queue-routes';
import { countOpenItems } from '../work-items/data-quality-list';
import {
  countOpenPossibleDuplicates,
  openItemsAbout,
  openPossibleDuplicates,
} from '../work-items/open-items';
import { dataQualityRoutes } from '../work-items/data-quality-routes';
import {
  assignmentStatement,
  countUnassigned,
  listUnassigned,
  queueStandingOf,
  unitsCovering,
  type CoveringUnitRow,
} from './unassigned-repository';
import { QUEUE_PAGE_SIZE, whereFrom } from './queue-row';

const action = (name: string): AuditedAction => ({
  moduleId: REGISTRY_MODULE.moduleId,
  action: name,
});

/** The actions queue work records in the Audit Log. */
const ACTION = {
  read: action(QUEUE_ACTIONS.read),
  assignUnit: action(QUEUE_ACTIONS.assignUnit),
} satisfies Record<string, AuditedAction>;

/** What a refused or unknown handle gets: nothing that says whether a Person exists. */
const PERSON_NOT_FOUND = {
  code: 'PERSON_NOT_FOUND',
  message: 'No such Person in reach',
  status: 404,
} as const;

/** Another decision wrote the Person's Care Responsibility first; this one is not saved. */
const CHANGED_MEANWHILE: ExpectedRefusal = {
  matches: /UNIQUE constraint failed: registry_care_responsibility_version\./,
  code: 'NOT_UNASSIGNED',
  message: 'The Person was assigned while this was being decided',
};

/**
 * The units suggested from the Service Areas covering the village (stories 89, 90),
 * or none: with no village, or a village no Service Area covers, no unit is suggested.
 * A suggestion is never applied by itself.
 */
function suggestionFor(villageCode: string | null, covering: readonly CoveringUnitRow[]) {
  const units = covering
    .filter((unit) => unit.villageCode === villageCode)
    .map(({ serviceUnitId, name }) => ({ serviceUnitId, name }));
  return units.length > 0 ? { kind: 'units' as const, units } : { kind: 'none' as const };
}

/**
 * The District Health Office's work queues (Spec #4; #53): only holders of queue
 * work reach them, and every request is decided on the server (story 4). Addresses
 * and requests carry session-bound handles, never a Person ID (story 19).
 */
export const workQueueRoutes = new Hono<AppEnv>()
  // How many items each built queue holds (stories 2, 3). A count names nobody, so only
  // refusals are recorded. Nobody Unassigned can be asked about, so none waits for a unit.
  .get(
    '/counts',
    requirePermission(REGISTRY_PERMISSIONS, QUEUE_ACTIONS.read, ACTION.read),
    async (c) => {
      c.header('Cache-Control', 'no-store');
      const byType = await countOpenItems(c.env.DB);
      return c.json({
        unassigned: { open: await countUnassigned(c.env.DB) },
        possibleDuplicates: { open: await countOpenPossibleDuplicates(c.env.DB) },
        transfers: { open: await countPendingTransfers(c.env.DB) },
        dataQuality: { open: byType.reduce((sum, { open }) => sum + open, 0), byType },
      });
    },
  )
  .get(
    '/unassigned',
    requirePermission(REGISTRY_PERMISSIONS, QUEUE_ACTIONS.read, ACTION.read, [
      'identity',
      'residence',
    ]),
    checkedQuery(peopleListQuerySchema, ACTION.read),
    zValidator('query', peopleListQuerySchema),
    async (c) => {
      const { page } = c.req.valid('query');
      const { rows, hasMore } = await listUnassigned(c.env.DB, {
        number: page,
        size: QUEUE_PAGE_SIZE,
      });
      // A list read records the list, its filters and the count, before anything is returned.
      await c.var.audit.record({
        ...ACTION.read,
        outcome: 'granted',
        details: { list: 'unassigned', filters: { page }, resultCount: rows.length },
      });
      const covering = await unitsCovering(
        c.env.DB,
        rows.flatMap((row) => (row.villageCode === null ? [] : [row.villageCode])),
      );
      const reviews = await openItemsAbout(
        c.env.DB,
        c.var.organizationScope,
        rows.map((row) => row.personId),
      );
      const duplicates = await openPossibleDuplicates(
        c.env.DB,
        c.var.organizationScope,
        rows.map((row) => row.personId),
      );
      const people = await Promise.all(
        rows.map(async (row) => ({
          handle: await c.var.handles.issue('person', row.personId),
          fullName: row.fullName,
          ...whereFrom(row),
          suggestion: suggestionFor(row.villageCode, covering),
          // What else about them waits for the office, flagged (story 46).
          dataQualityReviews: (reviews.get(row.personId) ?? []).map(itemTypeKey),
          possibleDuplicate: duplicates.has(row.personId),
        })),
      );
      c.header('Cache-Control', 'no-store');
      return c.json({ people, page, pageSize: QUEUE_PAGE_SIZE, hasMore });
    },
  )
  .post(
    '/unassigned/:handle/assignment',
    requirePermission(REGISTRY_PERMISSIONS, QUEUE_ACTIONS.assignUnit, ACTION.assignUnit, ['care']),
    checkedBody(unitAssignmentSchema, ACTION.assignUnit),
    zValidator('json', unitAssignmentSchema),
    async (c) => {
      const personId = await c.var.handles.resolve('person', c.req.param('handle'));
      const standing = personId ? await queueStandingOf(c.env.DB, personId) : null;
      if (!personId || !standing) {
        return refuse(c, ACTION.assignUnit, { ...PERSON_NOT_FOUND, target: personId });
      }
      const { serviceUnitId } = c.req.valid('json');
      const reason = c.req.valid('json').reason.trim();
      // A Person who has a unit is out of the queue: a second decision never overwrites the first.
      if (!standing.inQueue) {
        return refuse(c, ACTION.assignUnit, {
          code: 'NOT_UNASSIGNED',
          message: 'The Person is not Unassigned',
          status: 409,
          target: personId,
        });
      }
      // Every decision states why (story 10): an empty reason is refused here, not only in the form.
      if (reason === '') {
        return refuse(c, ACTION.assignUnit, {
          code: 'REASON_REQUIRED',
          message: 'State the reason for this decision',
          status: 422,
          target: personId,
        });
      }
      const recorded = { at: new Date(c.var.now()).toISOString(), by: c.var.account.userId };
      // Only a Service Unit in master data: the District Health Office is never one (ADR-0007).
      if (!(await exists(c.env.DB, 'service-unit', serviceUnitId))) {
        return refuse(c, ACTION.assignUnit, { ...SERVICE_UNIT_NOT_FOUND, target: personId });
      }
      const version = standing.careVersion + 1;
      await commitChange(c.env.DB, {
        changes: [
          assignmentStatement(c.env.DB, {
            personId,
            version,
            serviceUnitId,
            reason,
            effectiveFrom: recorded.at,
            source: 'unit_assignment',
            ...recorded,
          }),
        ],
        events: [
          c.var.outbox.event({
            ...CARE_RESPONSIBILITY_CHANGED,
            aggregateId: personId,
            aggregateVersion: version,
            payload: {},
          }),
        ],
        audit: c.var.audit,
        // The decision is traced with its reason (Spec #4 story 120); never the values before or after.
        entry: { ...ACTION.assignUnit, outcome: 'granted', targetReference: personId, reason },
        // Two decisions at once both write the next version; the database keeps the first.
        refusals: [CHANGED_MEANWHILE, DECEASED_MEANWHILE, NOT_ACTIVE_MEANWHILE],
      });
      return c.json({ assigned: true as const });
    },
  )
  .route('/data-quality', dataQualityRoutes)
  .route('/duplicates', duplicateRoutes)
  .route('/transfers', transferQueueRoutes);

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type WorkQueueRoutes = typeof workQueueRoutes;
