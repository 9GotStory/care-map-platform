import { zValidator } from '@hono/zod-validator';
import { FLOOD_MODULE } from '@shared/modules/flood';
import { eventListQuerySchema } from '@shared/schemas/flood-event';
import { Hono } from 'hono';
import type { ProtectedField } from '../../../platform/authorization/authorization';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedQuery, refuse, type Refusal } from '../../../platform/http/refusal';
import { registryContractOf } from '../../registry/public-contract';
import { EVENT_NOT_FOUND, findFloodEvent } from '../events/event-repository';
import { FLOOD_ACTIONS, FLOOD_PERMISSIONS } from '../permissions';
import { lastSavedByUnit } from '../evacuation-status/status-repository';
import { evacuationLocations } from '../evacuation-status/status-view';
import {
  gapsOf,
  ofUnit,
  statusCountsOf,
  unassignedIn,
  unitOverviewOf,
  villageOverviewOf,
} from './counts';
import { membersOf, rowsOf } from './event-list';

const VIEW_LIST = { moduleId: FLOOD_MODULE.moduleId, action: FLOOD_ACTIONS.viewList };

/** How many Persons one page of the list holds. */
const LIST_PAGE_SIZE = 50;

/** Who was on it, and how it ended, is the after-event summary's to say (#37). */
const EVENT_CLOSED: Refusal = {
  code: 'EVENT_CLOSED',
  message: 'A closed Flood Event has no working list',
  status: 409,
};

/** The protected fields a row is made of. */
const LIST_FIELDS: readonly ProtectedField[] = [
  'identity',
  'residence',
  'care',
  'health',
  'contact',
];

/** A Flood Event's list (Spec #2 stories 13–25): a unit's own people in the area, or everyone for the district. */
export const eventListRoutes = new Hono<AppEnv>().get(
  '/:eventId/people',
  requirePermission(FLOOD_PERMISSIONS, FLOOD_ACTIONS.viewList, VIEW_LIST, LIST_FIELDS),
  checkedQuery(eventListQuerySchema, VIEW_LIST),
  zValidator('query', eventListQuerySchema),
  async (c) => {
    const query = c.req.valid('query');
    const { page, unit, village, status, device } = query;
    const event = await findFloodEvent(c.env.DB, c.req.param('eventId'));
    if (!event) return refuse(c, VIEW_LIST, EVENT_NOT_FOUND);
    const { eventId, name, areaDescription, startedAt, closedAt } = event;
    if (closedAt !== null) return refuse(c, VIEW_LIST, { ...EVENT_CLOSED, target: eventId });
    const reader = {
      db: c.env.DB,
      registry: registryContractOf(c),
      context: c.var.authorization,
    };
    const ofDistrict = reader.context.organizationScope.kind === 'geographic-scope';
    const loadedAt = new Date(c.var.now()).toISOString();
    // What is counted follows the unit; anything else narrows the list alone (Spec #2 story 36).
    const inReach = await membersOf(reader, event);
    const counted = ofUnit(inReach, unit);
    const asked = counted.members.filter(
      (member) =>
        (village === undefined || member.dwelling.villageCode === village) &&
        (status === undefined || member.status === status),
    );
    const members = asked.filter(({ devices }) => device === undefined || devices === 'recorded');
    const locations = await evacuationLocations(reader);
    const start = (page - 1) * LIST_PAGE_SIZE;
    const rows = await rowsOf(reader, members.slice(start, start + LIST_PAGE_SIZE));
    // The whole area whatever is asked of the list, for the district to compare.
    const overview = ofDistrict
      ? {
          units: unitOverviewOf(inReach.members, await lastSavedByUnit(c.env.DB, eventId)),
          villages: villageOverviewOf(
            inReach.members,
            event.villageCodes,
            await reader.registry.subdistricts(reader.context),
          ),
        }
      : null;
    // A list read records the list, its filters and the count, before anything is returned.
    await c.var.audit.record({
      ...VIEW_LIST,
      outcome: 'granted',
      targetReference: eventId,
      details: { list: 'flood-event', filters: query, resultCount: rows.length },
    });
    const people = await Promise.all(
      rows.map(async ({ personId, ...row }) => ({
        handle: await c.var.handles.issue('person', personId),
        ...row,
      })),
    );
    c.header('Cache-Control', 'no-store');
    return c.json({
      event: { eventId, name, area: areaDescription, startedAt },
      people,
      page,
      pageSize: LIST_PAGE_SIZE,
      total: members.length,
      statusCounts: statusCountsOf(counted.members),
      ...gapsOf(counted),
      // Nobody Unassigned is a unit's, so nought there would only mislead.
      unassigned:
        ofDistrict && (unit ?? 'unassigned') === 'unassigned' ? unassignedIn(counted) : null,
      /** Of those the other filters keep: whom asking for devices leaves out unasked. */
      devicesNotRecorded: asked.filter(({ devices }) => devices === 'not_recorded').length,
      overview,
      // With the list, so that a status can be chosen where the signal has gone since.
      evacuationLocations: locations,
      loadedAt,
    });
  },
);

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type FloodEventListRoutes = typeof eventListRoutes;
