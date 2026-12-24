import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { z } from 'zod';
import { VULNERABILITY_GROUPS } from '@shared/modules/adl-criteria';
import { moduleIdSchema } from '@shared/schemas/modules';
import { registerInEmergencySchema } from '@shared/schemas/person';
import { requirePermission } from '../platform/authorization/require-permission';
import type { ModulePermissions } from '../platform/authorization/authorization';
import { errorBody, type AppEnv } from '../platform/http/app-env';
import type { BackendModuleManifest } from '../platform/modules/manifest';
import type { ModuleChange } from '../platform/transactions';
import { registryContractOf } from '../modules/registry/public-contract';
import { exampleModule } from './example-module';
import { tablePrefixOf } from './modules';

/** What the Module notes of its own; null, which its table refuses, makes its change fail. */
const note = z.string().nullable();
/** The event and the reason reach the registry as given: refusing an empty one is its rule. */
const foundSchema = z.object({ person: registerInEmergencySchema, event: z.string(), note });
const endSchema = z.object({ event: z.string(), reason: z.string(), note });
const requestSchema = z.object({ group: z.enum(VULNERABILITY_GROUPS), note });

const foundTableOf = (moduleId: string) => `${tablePrefixOf(moduleId)}found`;

/**
 * A test-only Module that calls the commands of the registry's Public Contract (OI-40; #114),
 * as Flood will for a Person found during an event: each with a change of its own, which
 * commits with the registry's or not at all.
 */
export function commandingModule(moduleId: string): BackendModuleManifest {
  const table = foundTableOf(moduleId);
  const permissions: ModulePermissions = {
    namespace: moduleId,
    actions: ['command'],
    roleGrants: { service_unit_staff: ['command'], district_health_office_staff: ['command'] },
  };
  const audited = { moduleId, action: 'command' };
  const mayCommand = requirePermission(permissions, 'command', audited, [
    'identity',
    'residence',
    'care',
    'health',
  ]);
  /** The Module's own change: what it notes about a Person, and its own audit entry. */
  const noting = (db: D1Database, personId: string, note: string | null): ModuleChange => ({
    changes: [
      db.prepare(`INSERT INTO ${table} (person_id, note) VALUES (?, ?)`).bind(personId, note),
    ],
    entry: { ...audited, outcome: 'granted', targetReference: personId },
  });
  return {
    ...exampleModule,
    moduleId: moduleIdSchema.parse(moduleId),
    displayName: `โมดูลตัวอย่าง ${moduleId}`,
    ownedTables: { prefix: tablePrefixOf(moduleId), tables: [table] },
    permissions,
    openEvents: undefined,
    routes: new Hono<AppEnv>()
      .post('/found-people', mayCommand, zValidator('json', foundSchema), async (c) => {
        const { person, event, note } = c.req.valid('json');
        const { dwelling, registerAnyway, ...facts } = person;
        const result = await registryContractOf(c).registerInEmergency(c.var.authorization, {
          person: {
            ...facts,
            dwelling:
              'handle' in dwelling
                ? { dwellingId: (await c.var.handles.resolve('dwelling', dwelling.handle)) ?? null }
                : dwelling,
          },
          temporaryReason: { eventReference: event },
          seen:
            registerAnyway &&
            (await c.var.handles.resolve('possible-duplicates', registerAnyway.seen)),
          alongside: (personId) => noting(c.env.DB, personId, note),
        });
        if (result.outcome === 'possible_duplicate') {
          const { personIds, elsewhere, seen } = result;
          return c.json(
            errorBody('POSSIBLE_DUPLICATE', 'The Person may already be registered', {
              people: await Promise.all(personIds.map((id) => c.var.handles.issue('person', id))),
              elsewhere,
              seen: await c.var.handles.issue('possible-duplicates', seen),
            }),
            409,
          );
        }
        return c.json({ handle: await c.var.handles.issue('person', result.personId) }, 201);
      })
      .post(
        '/people/:handle/temporary-reason-end',
        mayCommand,
        zValidator('json', endSchema),
        async (c) => {
          const personId = (await c.var.handles.resolve('person', c.req.param('handle'))) ?? '';
          const { event, reason, note } = c.req.valid('json');
          const { underRegistrationReview } = await registryContractOf(c).endTemporaryReason(
            c.var.authorization,
            {
              personId,
              eventReference: event,
              reason,
              alongside: noting(c.env.DB, personId, note),
            },
          );
          return c.json({ underRegistrationReview });
        },
      )
      .post(
        '/people/:handle/membership-requests',
        mayCommand,
        zValidator('json', requestSchema),
        async (c) => {
          const personId = (await c.var.handles.resolve('person', c.req.param('handle'))) ?? '';
          const { group, note } = c.req.valid('json');
          const { outcome } = await registryContractOf(c).requestMembership(c.var.authorization, {
            personId,
            vulnerabilityGroup: group,
            alongside: (decided) =>
              noting(c.env.DB, personId, note === null ? null : `${note} ${decided}`),
          });
          return c.json({ outcome });
        },
      )
      .get('/people/:handle/notes', mayCommand, async (c) => {
        const personId = await c.var.handles.resolve('person', c.req.param('handle'));
        if (!personId) return c.json(errorBody('PERSON_NOT_FOUND', 'No such Person'), 404);
        const { results } = await c.env.DB.prepare(
          `SELECT note FROM ${table} WHERE person_id = ? ORDER BY rowid`,
        )
          .bind(personId)
          .all<{ note: string }>();
        return c.json({ notes: results.map(({ note }) => note) });
      }),
  };
}

/** Creates the Module's table, as its own migration would. */
export const createFoundTable = (db: D1Database, moduleId: string) =>
  db
    .prepare(`CREATE TABLE ${foundTableOf(moduleId)} (person_id TEXT NOT NULL, note TEXT NOT NULL)`)
    .run();
