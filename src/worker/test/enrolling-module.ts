import { Hono } from 'hono';
import { REGISTRATION_STATUS_CHANGED } from '@shared/modules/registry';
import { moduleIdSchema } from '@shared/schemas/modules';
import { requirePermission } from '../platform/authorization/require-permission';
import type { ModulePermissions } from '../platform/authorization/authorization';
import { errorBody, type AppEnv } from '../platform/http/app-env';
import type { BackendModuleManifest } from '../platform/modules/manifest';
import type { Statement } from '../platform/outbox/handler';
import { registryContractOf } from '../modules/registry/public-contract';
import { exampleModule } from './example-module';
import { tablePrefixOf } from './modules';

const enrollmentTableOf = (moduleId: string) => `${tablePrefixOf(moduleId)}enrollment`;

/**
 * A test-only Module that enrolls Persons in a table of its own (OI-40; #21), as a Feature
 * Module does, and ends their enrollment when the Lifecycle Coordinator tells it to, or when
 * the registry's Domain Event says they are no longer Active (#22).
 */
export function enrollingModule(
  moduleId: string,
  {
    failing = () => false,
    astray = () => undefined,
    handles = true,
  }: {
    /** Whether its handler fails now, as a broken Module's does. */
    failing?: () => boolean;
    /** SQL over tables not its own that its command handler reads or runs now too, as a faulty one might. */
    astray?: () => { read?: string; change?: string } | undefined;
    /** Whether it has a handler at all; Flood and PM2.5 have none until #38 and #52. */
    handles?: boolean;
  } = {},
): BackendModuleManifest {
  const table = enrollmentTableOf(moduleId);
  const permissions: ModulePermissions = {
    namespace: moduleId,
    actions: ['enroll'],
    roleGrants: { service_unit_staff: ['enroll'], district_health_office_staff: ['enroll'] },
  };
  const reach = requirePermission(permissions, 'enroll', { moduleId, action: 'enroll' }, [
    'identity',
  ]);
  /** Ends those made by the moment of what ends them: one made since is a decision of its own. */
  const endEnrollments = (personId: string, by: string): Statement => ({
    sql: `UPDATE ${table} SET ended = 1 WHERE person_id = ? AND ended = 0 AND enrolled_at <= ?`,
    binds: [personId, by],
  });
  return {
    ...exampleModule,
    moduleId: moduleIdSchema.parse(moduleId),
    displayName: `โมดูลตัวอย่าง ${moduleId}`,
    ownedTables: { prefix: tablePrefixOf(moduleId), tables: [table] },
    permissions,
    processingDeclaration: { ...exampleModule.processingDeclaration, requiredData: ['ชื่อสมมติ'] },
    openEvents: undefined,
    eventSubscriptions: [
      {
        eventType: REGISTRATION_STATUS_CHANGED.eventType,
        // A return to Active reopens nothing: enrolling again is a decision of its own.
        handle: async ({ aggregateId, payload, occurredAt }) =>
          payload.registrationStatus === 'active' ? [] : [endEnrollments(aggregateId, occurredAt)],
      },
    ],
    lifecycleHandlers: handles
      ? [
          {
            command: 'end-active-enrollments',
            handle: async ({ personId, issuedAt }, { read }) => {
              if (failing()) throw Object.assign(new Error('broken'), { code: 'ENROLLING_BROKEN' });
              const { read: foreignRead, change } = astray() ?? {};
              if (foreignRead) await read({ sql: foreignRead, binds: [] });
              return [
                endEnrollments(personId, issuedAt),
                ...(change ? [{ sql: change, binds: [] }] : []),
              ];
            },
          },
        ]
      : [],
    routes: new Hono<AppEnv>()
      // Acting on a Person, it asks the registry for their latest Vital Status first (BEH-014).
      .post('/people/:handle/enrollment', reach, async (c) => {
        const personId = await c.var.handles.resolve('person', c.req.param('handle'));
        const [state] = await registryContractOf(c).personStates(c.var.authorization, {
          personIds: personId ? [personId] : [],
        });
        if (!state) return c.json(errorBody('PERSON_NOT_FOUND', 'No such Person in reach'), 404);
        if (state.vitalStatus === 'deceased') {
          return c.json(errorBody('PERSON_DECEASED', 'The Person is Deceased'), 409);
        }
        await c.env.DB.prepare(
          `INSERT INTO ${table} (person_id, ended, enrolled_at) VALUES (?, 0, ?)`,
        )
          .bind(state.personId, new Date(c.var.now()).toISOString())
          .run();
        return c.json({ enrolled: true }, 201);
      })
      .get('/people/:handle/enrollment', reach, async (c) => {
        const personId = await c.var.handles.resolve('person', c.req.param('handle'));
        const { results } = await c.env.DB.prepare(
          `SELECT ended FROM ${table} WHERE person_id = ? ORDER BY rowid`,
        )
          .bind(personId ?? '')
          .all<{ ended: number }>();
        return c.json({
          enrollments: results.map(({ ended }) => (ended === 1 ? 'ended' : 'active')),
        });
      }),
  };
}

/** Creates the Module's table, as its own migration would. */
export const createEnrollmentTable = (db: D1Database, moduleId: string) =>
  db
    .prepare(
      `CREATE TABLE ${enrollmentTableOf(moduleId)} (person_id TEXT NOT NULL, ended INTEGER NOT NULL, enrolled_at TEXT NOT NULL)`,
    )
    .run();
