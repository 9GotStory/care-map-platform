import { zValidator } from '@hono/zod-validator';
import { FLOOD_EVENT_DECLARED, FLOOD_MODULE } from '@shared/modules/flood';
import { declareFloodEventSchema, floodAreaSchema } from '@shared/schemas/flood-event';
import { Hono } from 'hono';
import { displayNamesOf } from '../../../platform/accounts/account-repository';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { requireEventCoordinator } from '../../../platform/http/permission-guard';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { commitChange } from '../../../platform/transactions';
import { registryContractOf } from '../../registry/public-contract';
import { FLOOD_ACTIONS, FLOOD_PERMISSIONS, mayCoordinate } from '../permissions';
import { toTheMinute } from '../to-the-minute';
import { PREVIEW_FIELDS, previewArea } from './area-preview';
import { historyOf } from './event-history';
import {
  declarationStatements,
  EVENT_NOT_FOUND,
  findFloodEvent,
  listFloodEvents,
} from './event-repository';
import { answerRefused, OVERLAPPED_MEANWHILE, settleArea } from './settled-area';

const action = (name: string): AuditedAction => ({
  moduleId: FLOOD_MODULE.moduleId,
  action: name,
});

const VIEW = action(FLOOD_ACTIONS.viewEvents);
const DECLARE = action(FLOOD_ACTIONS.declareEvent);

const START_IN_FUTURE: Refusal = {
  code: 'START_IN_FUTURE',
  message: 'A Flood Event starts now or earlier',
  status: 422,
};

const requireCoordinator = requireEventCoordinator(DECLARE);

/** Flood Events (Spec #2 stories 1–7 and 11): listed for staff, declared by an Event Coordinator. */
export const eventRoutes = new Hono<AppEnv>()
  // The list names no Person, so only refusals are recorded.
  .get('/', requirePermission(FLOOD_PERMISSIONS, FLOOD_ACTIONS.viewEvents, VIEW), async (c) => {
    const rows = await listFloodEvents(c.env.DB);
    const names = await displayNamesOf(
      c.env.DB,
      rows.map((row) => row.declaredBy),
    );
    const viewOf = (closed: boolean) =>
      rows
        .filter((row) => (row.closedAt !== null) === closed)
        .map(({ closedAt, declaredBy, areaDescription, ...event }) => ({
          ...event,
          area: areaDescription,
          declaredBy: names.get(declaredBy) ?? null,
          ...(closedAt === null ? {} : { closedAt }),
        }));
    return c.json({
      open: viewOf(false),
      closed: viewOf(true),
      mayDeclare: mayCoordinate(c.var.account),
    });
  })
  // What an area is chosen from: master data, so only refusals are recorded.
  .get(
    '/area-options',
    requirePermission(FLOOD_PERMISSIONS, FLOOD_ACTIONS.declareEvent, DECLARE),
    requireCoordinator,
    async (c) =>
      c.json({ subdistricts: await registryContractOf(c).subdistricts(c.var.authorization) }),
  )
  // One event and its history. It names no Person, so only refusals are recorded.
  .get(
    '/:eventId',
    requirePermission(FLOOD_PERMISSIONS, FLOOD_ACTIONS.viewEvents, VIEW),
    async (c) => {
      const event = await findFloodEvent(c.env.DB, c.req.param('eventId'));
      if (!event) return refuse(c, VIEW, EVENT_NOT_FOUND);
      const { eventId, name, areaDescription, startedAt, closedAt, areaVersion, villageCodes } =
        event;
      const mayChange = closedAt === null && mayCoordinate(c.var.account);
      const ofDistrict = c.var.authorization.organizationScope.kind === 'geographic-scope';
      const { history, correctionVersion } = await historyOf(c.env.DB, eventId, { ofDistrict });
      return c.json({
        eventId,
        name,
        area: areaDescription,
        startedAt,
        history,
        // What a change is made from, given only to whoever may make it.
        coordination: mayChange
          ? {
              areaVersion,
              correctionVersion,
              villageCodes,
              subdistricts: await registryContractOf(c).subdistricts(c.var.authorization),
            }
          : null,
      });
    },
  )
  // Counts name nobody, so only refusals are recorded.
  .post(
    '/preview',
    requirePermission(FLOOD_PERMISSIONS, FLOOD_ACTIONS.declareEvent, DECLARE, PREVIEW_FIELDS),
    requireCoordinator,
    checkedBody(floodAreaSchema, DECLARE),
    zValidator('json', floodAreaSchema),
    async (c) => {
      const settled = await settleArea(c, c.req.valid('json'));
      if ('refusal' in settled) return refuse(c, DECLARE, settled.refusal);
      const { description, villageCodes } = settled.area;
      c.header('Cache-Control', 'no-store');
      return c.json({
        area: description,
        ...(await previewArea(c.env.DB, registryContractOf(c), c.var.authorization, villageCodes)),
      });
    },
  )
  .post(
    '/',
    requirePermission(FLOOD_PERMISSIONS, FLOOD_ACTIONS.declareEvent, DECLARE, PREVIEW_FIELDS),
    requireCoordinator,
    checkedBody(declareFloodEventSchema, DECLARE),
    zValidator('json', declareFloodEventSchema),
    async (c) => {
      const { name, startedAt, area: chosen } = c.req.valid('json');
      const declaredAt = c.var.now();
      if (Date.parse(startedAt) > declaredAt) return refuse(c, DECLARE, START_IN_FUTURE);
      const settled = await settleArea(c, chosen);
      if ('refusal' in settled) return refuse(c, DECLARE, settled.refusal);
      const { area } = settled;
      const eventId = c.var.newId();
      // Counted again as it is declared, so the history never rests on figures the browser sent.
      const previewCounts = await previewArea(
        c.env.DB,
        registryContractOf(c),
        c.var.authorization,
        area.villageCodes,
      );
      try {
        await commitChange(c.env.DB, {
          changes: declarationStatements(c.env.DB, {
            eventId,
            name,
            startedAt: new Date(toTheMinute(Date.parse(startedAt))).toISOString(),
            area,
            previewCounts,
            declaredAt: new Date(declaredAt).toISOString(),
            declaredBy: c.var.account.userId,
          }),
          events: [
            c.var.outbox.event({
              ...FLOOD_EVENT_DECLARED,
              aggregateId: eventId,
              aggregateVersion: 1,
              payload: {},
            }),
          ],
          audit: c.var.audit,
          entry: { ...DECLARE, outcome: 'granted', targetReference: eventId },
          refusals: [OVERLAPPED_MEANWHILE],
        });
      } catch (error) {
        return answerRefused(c, error, area);
      }
      return c.json({ eventId }, 201);
    },
  );

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type FloodEventRoutes = typeof eventRoutes;
