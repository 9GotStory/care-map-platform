import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { itemTypeKey } from '@shared/schemas/data-quality';
import {
  peopleListNameSchema,
  peopleListQuerySchema,
  type PeopleListQuery,
} from '@shared/schemas/person';
import type { ProtectedField } from '../../../platform/authorization/authorization';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, checkedQuery } from '../../../platform/http/refusal';
import { PERSON_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { openItemsAbout, openPossibleDuplicates } from '../work-items/open-items';
import { whereFrom } from '../work-queues/queue-row';
import { adlStateFrom, type AdlState } from './adl';
import { deviceDependencyFrom } from './fact-state';
import { listPeople, type PeopleListRow } from './people-list-repository';
import { ageFrom } from './person-age';
import { registryAction } from './person-operation';
import { namePartsFrom, responsibleUnitOf } from './person-repository';

const LIST = registryAction(PERSON_ACTIONS.list);

/** How many Persons one page of the people list holds. */
const PEOPLE_PAGE_SIZE = 50;

/** The protected fields a row is made of. */
const LIST_FIELDS: readonly ProtectedField[] = ['identity', 'residence', 'care', 'health'];

/** Not Assessed, Assessment Unknown or the level, without the score behind it. */
const dependencyLevelOf = (adl: AdlState) =>
  adl.state === 'assessed'
    ? { state: adl.state, level: adl.level, provisional: adl.provisional }
    : { state: adl.state };

/** One page of the list, with what about each Person waits for the office: flagged, never hidden. */
async function peoplePage(c: Context<AppEnv>, query: PeopleListQuery, name?: string) {
  const { page } = query;
  const scope = c.var.organizationScope;
  const now = c.var.now();
  const { rows, counts, leftOut } = await listPeople(c.env.DB, scope, query, {
    name,
    pageSize: PEOPLE_PAGE_SIZE,
    now,
  });
  // A list read records the list, its filters and the count, before anything is returned: that
  // a name was looked for, and never which (ADR-0029).
  await c.var.audit.record({
    ...LIST,
    outcome: 'granted',
    details: {
      list: 'people',
      filters: { ...query, ...(name === undefined ? {} : { by: 'name' }) },
      resultCount: rows.length,
    },
  });
  const personIds = rows.map((row) => row.personId);
  const [reviews, duplicates] = await Promise.all([
    openItemsAbout(c.env.DB, scope, personIds),
    openPossibleDuplicates(c.env.DB, scope, personIds),
  ]);
  const rowView = async (row: PeopleListRow) => ({
    handle: await c.var.handles.issue('person', row.personId),
    fullName: row.fullName,
    nameParts: namePartsFrom(row),
    age: ageFrom(row, now),
    responsibleUnit: responsibleUnitOf(row),
    // Null for someone with no Residence, as one whose mistaken death was corrected (#21).
    ...whereFrom(row),
    // A Dwelling with no location stays in the list, marked (#1 story 70).
    location: row.locationState ?? 'none',
    dependencyLevel: dependencyLevelOf(adlStateFrom(row)),
    medicalDeviceDependency: deviceDependencyFrom(row),
    incomplete: row.incomplete === 1,
    // No interval is set and no review can be recorded yet (#23), so nobody is due.
    reviewDue: false,
    // What about them waits for the office to review (#55).
    dataQualityReviews: (reviews.get(row.personId) ?? []).map(itemTypeKey),
    // Registered despite a possible duplicate, until the office decides (#14).
    possibleDuplicate: duplicates.has(row.personId),
  });
  const people = await Promise.all(rows.map(rowView));
  c.header('Cache-Control', 'no-store');
  return c.json({
    people,
    page,
    pageSize: PEOPLE_PAGE_SIZE,
    total: counts.people,
    hasMore: page * PEOPLE_PAGE_SIZE < counts.people,
    counts,
    // How many each filter leaves out because what it asks about is not known of them.
    leftOut,
    // No interval is set yet, so nobody is due for review, and the list says so (#23).
    reviewScheduled: false,
  });
}

/** The people a unit is responsible for, or everyone for the district (#12, #19). */
export const peopleListRoutes = new Hono<AppEnv>()
  .get(
    '/',
    requirePermission(REGISTRY_PERMISSIONS, PERSON_ACTIONS.list, LIST, LIST_FIELDS),
    checkedQuery(peopleListQuerySchema, LIST),
    zValidator('query', peopleListQuerySchema),
    (c) => peoplePage(c, c.req.valid('query')),
  )
  // The same list kept to a name as well, which travels in the body (Spec #1).
  .post(
    '/list',
    requirePermission(REGISTRY_PERMISSIONS, PERSON_ACTIONS.list, LIST, LIST_FIELDS),
    checkedQuery(peopleListQuerySchema, LIST),
    checkedBody(peopleListNameSchema, LIST),
    zValidator('query', peopleListQuerySchema),
    zValidator('json', peopleListNameSchema),
    (c) => peoplePage(c, c.req.valid('query'), c.req.valid('json').name),
  );
