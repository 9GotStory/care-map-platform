import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { moduleIdSchema } from '@shared/schemas/modules';
import type { ModulePermissions, ProtectedField } from '../platform/authorization/authorization';
import type { GrantBounds } from '../platform/authorization/bounded-grants';
import { requirePermission } from '../platform/authorization/require-permission';
import { errorBody, type AppEnv } from '../platform/http/app-env';
import type { BackendModuleManifest } from '../platform/modules/manifest';
import { registryContractOf } from '../modules/registry/public-contract';
import { exampleModule } from './example-module';
import { tablePrefixOf } from './modules';

/** What the Module notes as it closes an event; null, which its table refuses, makes that fail. */
const closingSchema = z.object({ note: z.string().nullable() });

const closingTableOf = (moduleId: string) => `${tablePrefixOf(moduleId)}closing`;

/**
 * A test-only Module with events of its own (OI-40; #115), as Flood has: it gives bounded
 * grants for them, and reads the registry within one of them. Synthetic Data only (ADR-0018).
 */
export function grantingModule(moduleId: string): BackendModuleManifest {
  const table = closingTableOf(moduleId);
  const permissions: ModulePermissions = {
    namespace: moduleId,
    actions: ['grant.give', 'person.assist', 'person.mark', 'person.export'],
    exportActions: ['person.export'],
    grantableActions: ['person.assist', 'person.mark'],
    // No role holds person.mark: only a grant can add it.
    roleGrants: {
      service_unit_staff: ['person.assist'],
      district_health_office_staff: ['grant.give', 'person.assist'],
    },
  };
  const audited = (action: string) => ({ moduleId, action });
  /** Its own check, within the event its path names, if any. */
  const within = (action: string, fields: readonly ProtectedField[]) =>
    requirePermission(permissions, action, audited(action), fields, (c) => c.req.param('event'));
  /** Whom the reader finds in the villages asked for. */
  const people = async (c: Context<AppEnv>) => {
    const { personIds } = await registryContractOf(c).personsByArea(c.var.authorization, {
      villageCodes: (c.req.query('villages') ?? '').split(','),
      page: { number: 1, size: 50 },
    });
    return c.json({
      people: await Promise.all(
        personIds.map((personId) => c.var.handles.issue('person', personId)),
      ),
    });
  };
  const mayGive = requirePermission(permissions, 'grant.give', audited('grant.give'));
  return {
    ...exampleModule,
    moduleId: moduleIdSchema.parse(moduleId),
    displayName: `โมดูลตัวอย่าง ${moduleId}`,
    ownedTables: { prefix: tablePrefixOf(moduleId), tables: [table] },
    permissions,
    openEvents: undefined,
    routes: new Hono<AppEnv>()
      // The bounds reach the service as given: refusing a bad one is its rule.
      .post('/grants', mayGive, zValidator('json', z.custom<GrantBounds>()), async (c) =>
        c.json(await c.var.boundedGrants.give(c.req.valid('json')), 201),
      )
      // Closing its event is the Module's own change, and ends the event's grants with it.
      .post('/events/:event/closing', mayGive, zValidator('json', closingSchema), async (c) => {
        const event = c.req.param('event');
        const { note } = c.req.valid('json');
        await c.var.boundedGrants.endForEvent(event, {
          changes: [
            c.env.DB.prepare(`INSERT INTO ${table} (event, note) VALUES (?, ?)`).bind(event, note),
          ],
          entry: { ...audited('event.close'), outcome: 'granted', targetReference: event },
        });
        return c.json({ closed: true });
      })
      .get('/events/:event/people', within('person.assist', ['identity', 'residence']), people)
      .get('/events/:event/people/:handle', within('person.assist', ['identity']), async (c) => {
        const personId = await c.var.handles.resolve('person', c.req.param('handle'));
        const [state] = await registryContractOf(c).personStates(c.var.authorization, {
          personIds: personId ? [personId] : [],
        });
        return state
          ? c.json({ vitalStatus: state.vitalStatus })
          : c.json(errorBody('PERSON_NOT_FOUND', 'No such Person in reach'), 404);
      })
      .get('/events/:event/marking', within('person.mark', ['identity', 'residence']), people)
      .get('/events/:event/export', within('person.export', ['identity', 'residence']), people)
      // A check on permissions that are not the Module's own.
      .get(
        '/events/:event/borrowed',
        requirePermission(
          { namespace: 'registry', actions: ['person.assist'] },
          'person.assist',
          audited('person.assist'),
          [],
          (c) => c.req.param('event'),
        ),
        (c) => c.json({ people: [] }),
      )
      // The same outside any event.
      .get('/people', within('person.assist', ['identity', 'residence']), people),
  };
}

/** Creates the Module's table, as its own migration would. */
export const createClosingTable = (db: D1Database, moduleId: string) =>
  db
    .prepare(`CREATE TABLE ${closingTableOf(moduleId)} (event TEXT NOT NULL, note TEXT NOT NULL)`)
    .run();
