import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { moduleIdSchema } from '@shared/schemas/modules';
import { createApp, type AppDependencies, type AppEnv } from './app';
import { MODULES } from './modules';
import { commitChange } from './platform/transactions';
import { seedAccount } from './test/accounts';
import { exampleModule } from './test/example-module';
import { recordedStatuses } from './test/modules';

const BASE = 'https://caremap.test';
const USER_ID = '0b9f6a2e-0000-4000-8000-0000000000c1';
const HEADERS = {
  'X-Test-Identity': 'test|renamer',
  Origin: BASE,
  'X-Care-Map-Request': '1',
};

/** A test Module whose one route stands in for a Module's state change, served only while Activated. */
const renamer = {
  ...exampleModule,
  moduleId: moduleIdSchema.parse('renamer'),
  ownedTables: { prefix: 'renamer_', tables: [] },
  permissions: { namespace: 'renamer', actions: [] },
  routes: new Hono<AppEnv>().post('/rename', async (c) => {
    const { name } = (await c.req.json().catch(() => ({}))) as { name?: string };
    await commitChange(c.env.DB, {
      changes: [
        c.env.DB.prepare(
          'UPDATE platform_user_account SET display_name = ? WHERE user_id = ?',
        ).bind(name ?? 'ชื่อใหม่ ทดสอบ', c.var.account.userId),
      ],
      audit: c.var.audit,
      entry: {
        action: 'test.rename',
        moduleId: 'renamer',
        outcome: 'granted',
        targetReference: USER_ID,
      },
    });
    return c.json({ ok: true });
  }),
};

const withRenameRoute = (extra: AppDependencies = {}) =>
  createApp({
    ...extra,
    modules: [...MODULES, renamer],
    moduleStatuses: recordedStatuses([...MODULES, renamer], [['renamer', 'activated']]),
  });

async function displayName(): Promise<string> {
  const response = await createApp().request(`${BASE}/api/me`, { headers: HEADERS }, env);
  return ((await response.json()) as { user: { displayName: string } }).user.displayName;
}

beforeAll(async () => {
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000000c2',
    displayName: 'ผู้ตรวจสอบ ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: 'atomic-auditor',
    permissionSets: ['audit_viewer'],
  });
  await seedAccount(env.DB, {
    userId: USER_ID,
    displayName: 'ชื่อเดิม ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: 'renamer',
  });
});

describe('a state change and its audit entry commit together (BEH-048)', () => {
  it('saves nothing when the audit entry cannot be written', async () => {
    const brokenSink = {
      statementFor: (db: D1Database) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
    };
    const response = await withRenameRoute({ auditSink: brokenSink }).request(
      `${BASE}/api/modules/renamer/rename`,
      { method: 'POST', headers: HEADERS },
      env,
    );
    expect(response.status).toBe(503);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'AUDIT_UNAVAILABLE',
    );
    expect(await displayName()).toBe('ชื่อเดิม ทดสอบ');
  });

  it('saves the change with its audit entry when both can be written', async () => {
    const response = await withRenameRoute().request(
      `${BASE}/api/modules/renamer/rename`,
      { method: 'POST', headers: HEADERS },
      env,
    );
    expect(response.status).toBe(200);
    expect(await displayName()).toBe('ชื่อใหม่ ทดสอบ');
  });

  it('records a failed outcome when the change itself cannot be saved', async () => {
    const response = await withRenameRoute({
      now: () => Date.parse('2026-07-01T09:00:00.000Z'),
    }).request(
      `${BASE}/api/modules/renamer/rename`,
      {
        method: 'POST',
        headers: { ...HEADERS, 'content-type': 'application/json' },
        body: JSON.stringify({ name: '   ' }),
      },
      env,
    );
    expect(response.status).toBe(503);

    const search = await createApp().request(
      `${BASE}/api/audit/search`,
      {
        method: 'POST',
        headers: {
          ...HEADERS,
          'X-Test-Identity': 'test|atomic-auditor',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          filters: { action: 'test.rename', from: '2026-07-01', to: '2026-07-01' },
        }),
      },
      env,
    );
    const { entries } = (await search.json()) as { entries: { outcome: string; reason: string }[] };
    expect(entries).toEqual([
      expect.objectContaining({ outcome: 'failed', reason: 'SAVE_FAILED' }),
    ]);
  });
});
