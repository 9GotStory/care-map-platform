import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { PEOPLE_SEARCH_SIZE, peopleSearchSchema } from '@shared/schemas/person';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody } from '../../../platform/http/refusal';
import { registryAction } from '../people/person-operation';
import { inScope } from '../people/person-repository';
import { PERSON_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { BORN_IN, findPeople, foundPersonView } from './found-person';
import { nameAnswers } from './person-name';

const SEARCH = registryAction(PERSON_ACTIONS.search);

/**
 * Finding a Person before registering one (#14; #1 story 71), in the caller's scope only:
 * that someone may be at another unit is said when a registration meets them, never to a
 * search. Every Registration Status is found, its status shown (Spec #1, Lists and screens).
 */
export const peopleSearchRoutes = new Hono<AppEnv>().post(
  '/search',
  requirePermission(REGISTRY_PERMISSIONS, PERSON_ACTIONS.search, SEARCH, ['identity', 'residence']),
  checkedBody(peopleSearchSchema, SEARCH),
  zValidator('json', peopleSearchSchema),
  async (c) => {
    const query = c.req.valid('json');
    const { name, birthYear, village } = query;
    const reach = inScope(c.var.organizationScope);
    const conditions = [
      reach,
      ...(birthYear === undefined ? [] : [{ sql: BORN_IN, binds: [String(birthYear)] }]),
      ...(village === undefined ? [] : [{ sql: 'a.village_code = ?', binds: [village] }]),
    ];
    const inPlace = await findPeople(c.env.DB, c.var.organizationScope, {
      sql: conditions.map(({ sql }) => sql).join(' AND '),
      binds: conditions.flatMap(({ binds }) => binds),
    });
    const found = inPlace
      .filter((person) => name === undefined || nameAnswers(person.fullName, name))
      // Born in the year looked for first, then those whose birth year is unknown.
      .sort((a, b) =>
        birthYear === undefined ? 0 : Number(a.birthDate === null) - Number(b.birthDate === null),
      );
    const people = found.slice(0, PEOPLE_SEARCH_SIZE);
    // What was looked for by, never the name or the birth year typed (ADR-0029).
    await c.var.audit.record({
      ...SEARCH,
      outcome: 'granted',
      details: {
        list: 'people-search',
        filters: {
          by: Object.keys(query).join(','),
          ...(village === undefined ? {} : { village }),
        },
        resultCount: people.length,
      },
    });
    c.header('Cache-Control', 'no-store');
    return c.json({
      people: await Promise.all(people.map((row) => foundPersonView(c, row))),
      hasMore: found.length > people.length,
    });
  },
);
