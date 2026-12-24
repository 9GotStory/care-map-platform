import { zValidator } from '@hono/zod-validator';
import { FLOOD_MODULE } from '@shared/modules/flood';
import {
  adjustFloodAreaSchema,
  correctFloodEventSchema,
  type AdjustFloodArea,
  type StartAfterStatusDetails,
} from '@shared/schemas/flood-event';
import { sameArea } from '@shared/schemas/master-data';
import { Hono, type Context } from 'hono';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { requirePermission } from '../../../platform/authorization/require-permission';
import { errorBody, type AppEnv } from '../../../platform/http/app-env';
import { requireEventCoordinator } from '../../../platform/http/permission-guard';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { ChangeRefusedError, commitChange } from '../../../platform/transactions';
import { registryContractOf, type ListReader } from '../../registry/public-contract';
import { earliestStatusAt } from '../evacuation-status/status-repository';
import { FLOOD_ACTIONS, FLOOD_PERMISSIONS } from '../permissions';
import { toTheMinute } from '../to-the-minute';
import type { ExpandedArea } from './area';
import { movementTo } from './area-movement';
import { PREVIEW_FIELDS, previewArea } from './area-preview';
import { correctionsOf, correctionStatements } from './correction-repository';
import {
  areaStatements,
  EVENT_NOT_FOUND,
  findFloodEvent,
  type ListedEventRow,
} from './event-repository';
import { answerRefused, OVERLAPPED_MEANWHILE, settleArea } from './settled-area';

const action = (name: string): AuditedAction => ({
  moduleId: FLOOD_MODULE.moduleId,
  action: name,
});

const ADJUST = action(FLOOD_ACTIONS.adjustArea);
const CORRECT = action(FLOOD_ACTIONS.correctEvent);

/** After closing, only a correction with a reason is added (Spec #2 stories 88 and 89, #37). */
const EVENT_CLOSED = {
  code: 'EVENT_CLOSED',
  message: 'A closed Flood Event is not changed',
  status: 409,
} as const satisfies Refusal;

/** An area is adjusted from the one its Event Coordinator saw, never over another's change. */
const AREA_CHANGED = {
  code: 'AREA_CHANGED',
  message: 'The area was changed since it was read',
  status: 409,
} as const satisfies Refusal;

/** Another correction came first: this one was decided on a name or start that no longer stands. */
const CHANGED_MEANWHILE = {
  code: 'CHANGED_MEANWHILE',
  message: 'The event was corrected since it was read',
  status: 409,
} as const satisfies Refusal;

/** So it is never in the future either (Spec #2 story 5). */
const START_AFTER_DECLARED: Refusal = {
  code: 'START_AFTER_DECLARED',
  message: 'A Flood Event starts when it is declared or earlier',
  status: 422,
};

/** No status takes effect before its event began (Spec #2; Product Owner, 2026-12-25, #33). */
const START_AFTER_STATUS = {
  code: 'START_AFTER_STATUS',
  message: 'An Evacuation Status took effect before this start',
  status: 422,
} as const satisfies Refusal;

const afterStatusDetails = (earliestStatusAt: string): StartAfterStatusDetails => ({
  earliestStatusAt,
});

/** Nothing is added to the history unless something changed. */
const NOTHING_CHANGED: Refusal = {
  code: 'NOTHING_CHANGED',
  message: 'The event is already as asked',
  status: 422,
};

/** Refused, and recorded, to anyone who is not an Event Coordinator, before the body is read. */
const mayAdjust = [
  requirePermission(FLOOD_PERMISSIONS, FLOOD_ACTIONS.adjustArea, ADJUST, PREVIEW_FIELDS),
  requireEventCoordinator(ADJUST),
  checkedBody(adjustFloodAreaSchema, ADJUST),
] as const;

const readerOf = (c: Context<AppEnv>): ListReader => ({
  db: c.env.DB,
  registry: registryContractOf(c),
  context: c.var.authorization,
});

/** The event, and the area it may take; or the refusal, already recorded. Asked alike of a preview and a save. */
async function settledFor(
  c: Context<AppEnv>,
  { area: chosen, version }: AdjustFloodArea,
  id: string,
): Promise<{ event: ListedEventRow; area: ExpandedArea } | Awaited<ReturnType<typeof refuse>>> {
  const event = await findFloodEvent(c.env.DB, id);
  if (!event) return refuse(c, ADJUST, EVENT_NOT_FOUND);
  const target = event.eventId;
  if (event.closedAt !== null) return refuse(c, ADJUST, { ...EVENT_CLOSED, target });
  if (version !== event.areaVersion) return refuse(c, ADJUST, { ...AREA_CHANGED, target });
  const settled = await settleArea(c, chosen, event.eventId);
  if ('refusal' in settled) return refuse(c, ADJUST, { ...settled.refusal, target });
  const { area } = settled;
  return sameArea(area.villageCodes, event.villageCodes)
    ? refuse(c, ADJUST, { ...NOTHING_CHANGED, target })
    : { event, area };
}

/** What an Event Coordinator changes of an open Flood Event (Spec #2 stories 8–10). */
export const eventChangeRoutes = new Hono<AppEnv>()
  // Counts name nobody, so only refusals are recorded.
  .post(
    '/:eventId/area/preview',
    ...mayAdjust,
    zValidator('json', adjustFloodAreaSchema),
    async (c) => {
      const settled = await settledFor(c, c.req.valid('json'), c.req.param('eventId'));
      if (settled instanceof Response) return settled;
      const { event, area } = settled;
      const movement = await movementTo(readerOf(c), event, area.villageCodes);
      c.header('Cache-Control', 'no-store');
      return c.json({ area: area.description, ...movement });
    },
  )
  .post('/:eventId/area', ...mayAdjust, zValidator('json', adjustFloodAreaSchema), async (c) => {
    const adjustment = c.req.valid('json');
    const settled = await settledFor(c, adjustment, c.req.param('eventId'));
    if (settled instanceof Response) return settled;
    const { event, area } = settled;
    const { eventId } = event;
    const changedAt = new Date(c.var.now()).toISOString();
    const reader = readerOf(c);
    const { db, registry, context } = reader;
    // Counted again as it is saved, so the history never rests on figures the browser sent.
    const [held, moved] = await Promise.all([
      previewArea(db, registry, context, area.villageCodes),
      movementTo(reader, event, area.villageCodes),
    ]);
    try {
      await commitChange(db, {
        changes: areaStatements(db, {
          eventId,
          version: adjustment.version + 1,
          area,
          previewCounts: { ...held, moved },
          changedAt,
          changedBy: c.var.account.userId,
        }),
        audit: c.var.audit,
        entry: { ...ADJUST, outcome: 'granted', targetReference: eventId },
        refusals: [
          // Two adjustments of the same version: the second finds the first already written.
          { matches: /UNIQUE constraint failed: flood_event_area_version\./, ...AREA_CHANGED },
          { matches: /a closed Flood Event is read-only/, ...EVENT_CLOSED },
          OVERLAPPED_MEANWHILE,
        ],
      });
    } catch (error) {
      return answerRefused(c, error, area, eventId);
    }
    return c.json({ eventId, changedAt, moved });
  })
  .post(
    '/:eventId/correction',
    requirePermission(FLOOD_PERMISSIONS, FLOOD_ACTIONS.correctEvent, CORRECT),
    requireEventCoordinator(CORRECT),
    checkedBody(correctFloodEventSchema, CORRECT),
    zValidator('json', correctFloodEventSchema),
    async (c) => {
      const { name, startedAt, reason, version } = c.req.valid('json');
      const event = await findFloodEvent(c.env.DB, c.req.param('eventId'));
      if (!event) return refuse(c, CORRECT, EVENT_NOT_FOUND);
      const { eventId } = event;
      const refused = (refusal: Refusal) => refuse(c, CORRECT, { ...refusal, target: eventId });
      if (event.closedAt !== null) return refused(EVENT_CLOSED);
      if (version !== (await correctionsOf(c.env.DB, eventId)).length) {
        return refused(CHANGED_MEANWHILE);
      }
      const after = {
        name,
        startedAt: new Date(toTheMinute(Date.parse(startedAt))).toISOString(),
      };
      if (after.name === event.name && after.startedAt === event.startedAt) {
        return refused(NOTHING_CHANGED);
      }
      if (after.startedAt > event.declaredAt) return refused(START_AFTER_DECLARED);
      const earliest = await earliestStatusAt(c.env.DB, eventId);
      if (earliest !== null && after.startedAt > earliest) {
        return refused({ ...START_AFTER_STATUS, details: afterStatusDetails(earliest) });
      }
      const changedAt = new Date(c.var.now()).toISOString();
      try {
        await commitChange(c.env.DB, {
          changes: correctionStatements(c.env.DB, eventId, {
            version: version + 1,
            before: { name: event.name, startedAt: event.startedAt },
            after,
            reason,
            changedAt,
            changedBy: c.var.account.userId,
          }),
          audit: c.var.audit,
          entry: { ...CORRECT, outcome: 'granted', targetReference: eventId },
          refusals: [
            // Two corrections of the same version: the second finds the first already written.
            { matches: /UNIQUE constraint failed: flood_event_correction\./, ...CHANGED_MEANWHILE },
            { matches: /a closed Flood Event is read-only/, ...EVENT_CLOSED },
            { matches: /a Flood Event starts before its statuses/, ...START_AFTER_STATUS },
          ],
        });
      } catch (error) {
        if (!(error instanceof ChangeRefusedError)) throw error;
        // Already recorded as refused.
        const meanwhile =
          error.code === START_AFTER_STATUS.code ? await earliestStatusAt(c.env.DB, eventId) : null;
        const details = meanwhile === null ? undefined : afterStatusDetails(meanwhile);
        return c.json(errorBody(error.code, error.message, details), error.status);
      }
      return c.json({ eventId, changedAt });
    },
  );

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type FloodEventChangeRoutes = typeof eventChangeRoutes;
