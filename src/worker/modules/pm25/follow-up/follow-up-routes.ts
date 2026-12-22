import { zValidator } from '@hono/zod-validator';
import { PM25_MODULE } from '@shared/modules/pm25';
import { followUpListQuerySchema } from '@shared/schemas/pm25-follow-up';
import { Hono } from 'hono';
import type { ProtectedField } from '../../../platform/authorization/authorization';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedQuery, refuse, type Refusal } from '../../../platform/http/refusal';
import {
  dwellingMapOf,
  locationsOf,
  registryContractOf,
  unitKeyOf,
} from '../../registry/public-contract';
import { inForce, type DeclaredCriteria } from '../criteria/criteria';
import { visibleEpisode } from '../episodes/visible-episode';
import { MONITORING_ACTIONS, PM25_PERMISSIONS } from '../permissions';
import { inOrder, membersOf, rowsOf } from './follow-up-list';
import { progressOf } from './progress';

const VIEW_LIST = { moduleId: PM25_MODULE.moduleId, action: MONITORING_ACTIONS.viewList };

/** How many Persons one page of the list holds. */
const LIST_PAGE_SIZE = 50;

/** People are followed up only in an episode someone confirmed and nobody has closed (Spec #3). */
const EPISODE_NOT_OPEN: Refusal = {
  code: 'EPISODE_NOT_OPEN',
  message: 'Only a confirmed, open episode has a follow-up list',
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

/** An episode's follow-up list (Spec #3 stories 29–36): a unit's own people, or everyone for the district. */
export const followUpRoutes = (criteria: DeclaredCriteria) =>
  new Hono<AppEnv>().get(
    '/:episodeId/people',
    requirePermission(PM25_PERMISSIONS, MONITORING_ACTIONS.viewList, VIEW_LIST, LIST_FIELDS),
    checkedQuery(followUpListQuerySchema, VIEW_LIST),
    zValidator('query', followUpListQuerySchema),
    async (c) => {
      const query = c.req.valid('query');
      const { page, sort, unit } = query;
      const found = await visibleEpisode(c, c.req.param('episodeId'));
      if ('refusal' in found) return refuse(c, VIEW_LIST, found.refusal);
      const { episode } = found;
      const { episodeId, name, areaDescription, status } = episode;
      if (status !== 'confirmed') {
        return refuse(c, VIEW_LIST, { ...EPISODE_NOT_OPEN, target: episodeId });
      }
      const reader = {
        db: c.env.DB,
        registry: registryContractOf(c),
        context: c.var.authorization,
      };
      const loadedAt = new Date(c.var.now()).toISOString();
      const inReach = await membersOf(reader, episode);
      const members = inReach.filter(
        ({ responsibleUnit }) => unit === undefined || unitKeyOf(responsibleUnit) === unit,
      );
      const guidance = inForce(criteria.follow_up_guidance, c.var.configuration);
      const start = (page - 1) * LIST_PAGE_SIZE;
      const sorted = inOrder(members, sort);
      const rows = await rowsOf(reader, sorted.slice(start, start + LIST_PAGE_SIZE));
      const { places, unplacedDwellings } = await dwellingMapOf(sorted, {
        pageSize: LIST_PAGE_SIZE,
        handles: c.var.handles,
        locations: await locationsOf(reader, members),
        shown: ({ followUp: { state } }) => ({ state }),
      });
      // A list read records the list, its filters and the count, before anything is returned.
      await c.var.audit.record({
        ...VIEW_LIST,
        outcome: 'granted',
        targetReference: episodeId,
        details: {
          list: 'pm25-follow-up',
          filters: query,
          resultCount: rows.length,
          // The map tells where more people live than the page names.
          mappedCount: places.reduce((count, { people }) => count + people.length, 0),
        },
      });
      const people = await Promise.all(
        rows.map(async ({ personId, ...row }) => ({
          handle: await c.var.handles.issue('person', personId),
          personKey: await c.var.handles.mark('person', personId),
          ...row,
        })),
      );
      c.header('Cache-Control', 'no-store');
      return c.json({
        episode: { episodeId, name, area: areaDescription },
        guidance: guidance
          ? { version: guidance.version, synthetic: guidance.synthetic, text: guidance.text }
          : null,
        people,
        /** Everyone the filter keeps, on any page, by state and never by name (story 37). */
        map: { places, unplacedDwellings },
        page,
        pageSize: LIST_PAGE_SIZE,
        /** In the episode's area; those whose Primary Residence is not recorded are counted apart. */
        total: members.filter(({ dwelling }) => dwelling !== null).length,
        withoutResidence: members.filter(({ dwelling }) => dwelling === null).length,
        /** Of everyone this reader reaches, whichever unit the list keeps to. */
        progress: progressOf(inReach),
        loadedAt,
      });
    },
  );

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type FollowUpRoutes = ReturnType<typeof followUpRoutes>;
