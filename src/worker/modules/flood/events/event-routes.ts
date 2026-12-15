import { zValidator } from '@hono/zod-validator';
import { FLOOD_EVENT_DECLARED, FLOOD_MODULE } from '@shared/modules/flood';
import {
  declareFloodEventSchema,
  floodAreaSchema,
  type FloodArea,
  type OverlapDetails,
} from '@shared/schemas/flood-event';
import { Hono, type Context } from 'hono';
import { displayNamesOf } from '../../../platform/accounts/account-repository';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { COORDINATOR_SET } from '../../../platform/authorization/event-coordinator';
import { requirePermission } from '../../../platform/authorization/require-permission';
import { errorBody, type AppEnv } from '../../../platform/http/app-env';
import { requirePermissionSet } from '../../../platform/http/permission-guard';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import {
  ChangeRefusedError,
  commitChange,
  type ExpectedRefusal,
} from '../../../platform/transactions';
import { registryContractOf } from '../../registry/public-contract';
import { FLOOD_ACTIONS, FLOOD_PERMISSIONS, mayCoordinate } from '../permissions';
import { expandArea, type SettledArea } from './area';
import { PREVIEW_FIELDS, previewArea } from './area-preview';
import { declarationStatements, listFloodEvents, openEventNamesOver } from './event-repository';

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

/** Nobody is in two open events at once (Spec #2 story 3); answered with the events in the way. */
const AREA_OVERLAPS = {
  code: 'AREA_OVERLAPS',
  message: 'The area overlaps an open Flood Event',
  status: 409,
} as const satisfies Refusal;

/** Another declaration took a village first; the database refused this one, whole. */
const OVERLAPPED_MEANWHILE: ExpectedRefusal = {
  matches: /open flood events share a village/,
  code: AREA_OVERLAPS.code,
  message: AREA_OVERLAPS.message,
};

/** The chosen area as an event may hold it: its places known, and none in another open event. */
async function settleArea(c: Context<AppEnv>, chosen: FloodArea): Promise<SettledArea> {
  const expanded = expandArea(
    await registryContractOf(c).subdistricts(c.var.authorization),
    chosen,
  );
  if ('refusal' in expanded) return expanded;
  const events = await openEventNamesOver(c.env.DB, expanded.area.villageCodes);
  return events.length > 0
    ? { refusal: { ...AREA_OVERLAPS, details: { events } satisfies OverlapDetails } }
    : expanded;
}

/** Refused, and recorded, to anyone whose account does not hold the Event Coordinator permission set. */
const requireCoordinator = requirePermissionSet(
  COORDINATOR_SET,
  DECLARE,
  'The Event Coordinator permission is required',
);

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
            startedAt: new Date(startedAt).toISOString(),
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
        if (!(error instanceof ChangeRefusedError)) throw error;
        // Already recorded as refused; the event that took the village is named here too.
        const events = await openEventNamesOver(c.env.DB, area.villageCodes);
        return c.json(
          errorBody(error.code, error.message, { events } satisfies OverlapDetails),
          error.status,
        );
      }
      return c.json({ eventId }, 201);
    },
  );

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type FloodEventRoutes = typeof eventRoutes;
