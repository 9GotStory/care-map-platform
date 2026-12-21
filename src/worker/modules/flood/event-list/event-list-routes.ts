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
import {
  FLOOD_ACTIONS,
  FLOOD_PERMISSIONS,
  decideEmergencyEnrollment,
  mayOverridePriority,
} from '../permissions';
import { evacuationLocations } from '../evacuation-status/status-view';
import { keptTo, notAssessedIn, ofUnit, statusCountsOf, unassignedIn } from './counts';
import {
  criteriaStatementOf,
  priorityCriteriaInForce,
  type PriorityCriteria,
} from '../priority/criteria';
import { membersOf, rowsOf, sortedBy } from './event-list';
import { locationsOf, mapOf } from './event-map';
import { overviewOf } from './overview';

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

/** A Flood Event's list (Spec #2 stories 13–28 and 33–38): a unit's own people in the area,
 * or everyone for the district, with the counts of them and the district's overview. */
export const eventListRoutes = (priorityCriteria: readonly PriorityCriteria[]) =>
  new Hono<AppEnv>().get(
    '/:eventId/people',
    requirePermission(FLOOD_PERMISSIONS, FLOOD_ACTIONS.viewList, VIEW_LIST, LIST_FIELDS),
    checkedQuery(eventListQuerySchema, VIEW_LIST),
    zValidator('query', eventListQuerySchema),
    async (c) => {
      const query = c.req.valid('query');
      const { page, unit } = query;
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
      const criteria = priorityCriteriaInForce(priorityCriteria, c.var.configuration);
      const everyone = await membersOf(reader, event, criteria);
      // Numbered over everyone this reader reaches, before any filter, so each Person keeps theirs
      // whatever the list is kept to or sorted by (stories 18 and 29; Product Owner, 2026-12-20).
      const orderNumbers = criteria
        ? new Map(everyone.members.map(({ personId }, index) => [personId, index + 1]))
        : null;
      // The statuses and the gaps are counted by unit alone; the rest only narrows the list (story 36).
      const counted = ofUnit(everyone, unit);
      const { members, devicesNotRecorded } = keptTo(counted.members, query);
      const destinations = await evacuationLocations(reader);
      const start = (page - 1) * LIST_PAGE_SIZE;
      const sorted = await sortedBy(reader, members, query.sort ?? 'order');
      const locations = await locationsOf(reader, members);
      const rows = await rowsOf(reader, sorted.slice(start, start + LIST_PAGE_SIZE), locations);
      const map = await mapOf(sorted, {
        pageSize: LIST_PAGE_SIZE,
        handles: c.var.handles,
        locations,
        orderNumbers,
      });
      const overview = ofDistrict ? await overviewOf(reader, event, everyone) : null;
      // A list read records the list, its filters and the count, before anything is returned.
      await c.var.audit.record({
        ...VIEW_LIST,
        outcome: 'granted',
        targetReference: eventId,
        details: {
          list: 'flood-event',
          filters: query,
          resultCount: rows.length,
          // The map tells where more people live than the page names.
          mappedCount: map.places.reduce((count, { people }) => count + people.length, 0),
        },
      });
      const people = await Promise.all(
        rows.map(async ({ personId, ...row }) => ({
          handle: await c.var.handles.issue('person', personId),
          personKey: await c.var.handles.mark('person', personId),
          // Only under criteria: until then the order is not one of urgency (DESIGN.md).
          orderNumber: orderNumbers?.get(personId) ?? null,
          ...row,
        })),
      );
      c.header('Cache-Control', 'no-store');
      return c.json({
        event: { eventId, name, area: areaDescription, startedAt },
        people,
        map,
        page,
        pageSize: LIST_PAGE_SIZE,
        total: members.length,
        statusCounts: statusCountsOf(counted.members),
        ...notAssessedIn(counted),
        ...unassignedIn(counted, { ofDistrict, unit }),
        devicesNotRecorded,
        overview,
        priorityCriteria: criteriaStatementOf(criteria),
        // With the list, so that a status can be chosen where the signal has gone since.
        evacuationLocations: destinations,
        mayEnrolInEmergency: decideEmergencyEnrollment(c.var.account).allowed,
        mayOverridePriority: mayOverridePriority(c.var.account),
        loadedAt,
      });
    },
  );

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type FloodEventListRoutes = ReturnType<typeof eventListRoutes>;
