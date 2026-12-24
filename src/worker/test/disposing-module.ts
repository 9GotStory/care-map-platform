import { Hono } from 'hono';
import { moduleIdSchema } from '@shared/schemas/modules';
import { requirePermission } from '../platform/authorization/require-permission';
import type { ModulePermissions } from '../platform/authorization/authorization';
import type { AppEnv } from '../platform/http/app-env';
import type { BackendModuleManifest } from '../platform/modules/manifest';
import { registryContractOf } from '../modules/registry/public-contract';
import { commitChange } from '../platform/transactions';
import { exampleModule } from './example-module';
import { tablePrefixOf } from './modules';

const noteTableOf = (moduleId: string) => `${tablePrefixOf(moduleId)}note`;

/**
 * A test-only Module that keeps notes about Persons in a table of its own (OI-40; #25), and
 * disposes of them when the Lifecycle Coordinator tells it to. Synthetic Data only (ADR-0018).
 */
export function disposingModule(
  moduleId: string,
  {
    behaviour = () => 'disposes',
    tells = true,
  }: {
    /** What its handler does now: a broken Module fails, or confirms and leaves its data. */
    behaviour?: () => 'disposes' | 'fails' | 'leaves';
    /** Whether it declares how to tell that it holds something about a Person. */
    tells?: boolean;
  } = {},
): BackendModuleManifest {
  const table = noteTableOf(moduleId);
  const permissions: ModulePermissions = {
    namespace: moduleId,
    actions: ['note'],
    roleGrants: { service_unit_staff: ['note'], district_health_office_staff: ['note'] },
  };
  const mayNote = requirePermission(permissions, 'note', { moduleId, action: 'note' }, [
    'identity',
  ]);
  return {
    ...exampleModule,
    moduleId: moduleIdSchema.parse(moduleId),
    displayName: `โมดูลตัวอย่าง ${moduleId}`,
    ownedTables: { prefix: tablePrefixOf(moduleId), tables: [table] },
    permissions,
    processingDeclaration: { ...exampleModule.processingDeclaration, requiredData: ['ชื่อสมมติ'] },
    openEvents: undefined,
    lifecycleHandlers: [
      {
        command: 'data-disposition',
        handle: async ({ personId }) => {
          if (behaviour() === 'fails') throw Object.assign(new Error('broken'), { code: 'BROKEN' });
          if (behaviour() === 'leaves') return [];
          return [{ sql: `DELETE FROM ${table} WHERE person_id = ?`, binds: [personId] }];
        },
      },
    ],
    recordsAbout: tells
      ? (personId) => ({
          sql: `EXISTS (SELECT 1 FROM ${table} WHERE person_id = ?)`,
          binds: [personId],
        })
      : undefined,
    routes: new Hono<AppEnv>().post('/people/:handle/notes', mayNote, async (c) => {
      const personId = (await c.var.handles.resolve('person', c.req.param('handle'))) ?? '';
      const guard = await registryContractOf(c).newReferences(c.var.authorization, {
        personIds: [personId],
      });
      await commitChange(c.env.DB, {
        changes: [
          ...guard.changes,
          c.env.DB.prepare(`INSERT INTO ${table} (person_id, text) VALUES (?, 'ข้อความสมมติ')`).bind(
            personId,
          ),
        ],
        audit: c.var.audit,
        entry: { moduleId, action: 'note', outcome: 'granted', targetReference: personId },
        refusals: guard.refusals,
      });
      return c.json({ noted: true }, 201);
    }),
  };
}

/** Creates the Module's table, as its own migration would. */
export const createNoteTable = (db: D1Database, moduleId: string) =>
  db
    .prepare(`CREATE TABLE ${noteTableOf(moduleId)} (person_id TEXT NOT NULL, text TEXT NOT NULL)`)
    .run();
