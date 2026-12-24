import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { Hono } from 'hono';
import { beforeAll, describe, expect, it } from 'vitest';
import { moduleIdSchema } from '@shared/schemas/modules';
import { createApp, type AppDependencies, type AppEnv } from './app';
import { MODULES } from './modules';
import type { BackendModuleManifest } from './platform/modules/manifest';
import { commitChange } from './platform/transactions';
import { createScheduledHandler } from './scheduled';
import { seedAccount } from './test/accounts';
import { exampleModule } from './test/example-module';
import { activateModule, reviewsCitedFor, tablePrefixOf } from './test/modules';
import { overtakenBy } from './test/overtaken';
import { endHold, placeHold } from './test/retention-holds';

/**
 * Retirement (#25; Spec #1 story 46; BEH-010), through the Worker HTTP API and the scheduler
 * against Local D1. Synthetic Data only (ADR-0018).
 */

const BASE = 'https://caremap.test';
const NOW = Date.parse('2026-12-21T03:00:00.000Z');
const APPROVER_ID = '0b9f6a2e-0000-4000-8000-0000000025a1';
const APPROVER = { 'X-Test-Identity': 'test|retirement-approver' };
const AUDITOR = { 'X-Test-Identity': 'test|retirement-auditor' };

/** Whether the Modules' handlers fail now, as a broken Module's do. */
let broken = false;

/** A Module that keeps notes in a table of its own, and has a duty of each kind. */
function keepingModule(moduleId: string): BackendModuleManifest {
  const table = `${tablePrefixOf(moduleId)}note`;
  return {
    ...exampleModule,
    moduleId: moduleIdSchema.parse(moduleId),
    ownedTables: { prefix: tablePrefixOf(moduleId), tables: [table] },
    permissions: { namespace: moduleId, actions: [] },
    openEvents: undefined,
    processingDeclaration: { ...exampleModule.processingDeclaration, requiredData: ['ชื่อสมมติ'] },
    eventSubscriptions: [{ eventType: `source.${moduleId}-happened`, handle: async () => [] }],
    // An event of its own causes the command too, as the registry's does: the Module is still
    // sent the one another Module's event causes (#105).
    lifecycleCauses: [
      {
        eventType: `${moduleId}.ended`,
        command: 'end-active-enrollments',
        stillStands: async () => true,
      },
    ],
    lifecycleHandlers: [
      {
        command: 'end-active-enrollments',
        handle: async () => {
          if (broken) throw new Error('broken');
          return [];
        },
      },
    ],
    routes: new Hono<AppEnv>()
      .post('/notes', async (c) => {
        await c.env.DB.prepare(`INSERT INTO ${table} (text) VALUES ('ข้อความสมมติ')`).run();
        return c.json({ ok: true });
      })
      .post('/notes/clear', async (c) => {
        await c.env.DB.prepare(`DELETE FROM ${table}`).run();
        return c.json({ ok: true });
      }),
  };
}

const KEEPING = [
  'empty-care',
  'full-care',
  'listening-care',
  'obliged-care',
  'held-care',
  'raced-care',
  'gone-care',
].map(keepingModule);

/**
 * A Module whose events the others listen to, or are put under a command by. It declares Person
 * data as the registry does, and is not sent the command its own event causes (#105).
 */
const source: BackendModuleManifest = {
  ...exampleModule,
  moduleId: moduleIdSchema.parse('source'),
  ownedTables: { prefix: 'source_', tables: [] },
  permissions: { namespace: 'source', actions: [] },
  openEvents: undefined,
  processingDeclaration: { ...exampleModule.processingDeclaration, requiredData: ['ชื่อสมมติ'] },
  raisedEvents: ['ended', ...KEEPING.map(({ moduleId }) => `${moduleId}-happened`)].map((what) => ({
    eventType: `source.${what}`,
    schemaVersion: 1,
    payloadSchema: {},
  })),
  lifecycleCauses: [
    {
      eventType: 'source.ended',
      command: 'end-active-enrollments',
      stillStands: async () => true,
    },
  ],
  routes: new Hono<AppEnv>().post('/announce/:what', async (c) => {
    const id = c.var.newId();
    await commitChange(c.env.DB, {
      changes: [c.env.DB.prepare('INSERT INTO source_thing (thing_id) VALUES (?)').bind(id)],
      events: [
        c.var.outbox.event({
          eventType: `source.${c.req.param('what')}`,
          schemaVersion: 1,
          aggregateId: id,
          aggregateVersion: 1,
          payload: {},
        }),
      ],
      audit: c.var.audit,
      entry: { action: 'announce', moduleId: 'source', outcome: 'granted' },
    });
    return c.json({ ok: true });
  }),
};

const dependencies: AppDependencies = {
  now: () => NOW,
  modules: [...MODULES, source, ...KEEPING],
};

function post(path: string, body: unknown = {}, headers = APPROVER, bindings: Env = env) {
  return createApp(dependencies).request(
    `${BASE}${path}`,
    {
      method: 'POST',
      headers: {
        ...headers,
        Origin: BASE,
        'X-Care-Map-Request': '1',
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    },
    bindings,
  );
}

const moveTo = (moduleId: string, status: string, bindings?: Env) =>
  post(
    `/api/module-activation/${moduleId}`,
    {
      status,
      processingDeclarationVersion: 'example-1',
      ...reviewsCitedFor(status),
      reason: 'เลิกใช้โมดูลนี้ (ข้อมูลสมมติ)',
    },
    APPROVER,
    bindings,
  );

async function statusOf(moduleId: string) {
  const response = await createApp(dependencies).request(
    `${BASE}/api/module-activation`,
    { headers: APPROVER },
    env,
  );
  const { modules } = (await response.json()) as {
    modules: { moduleId: string; status: string }[];
  };
  return modules.find((module) => module.moduleId === moduleId)?.status;
}

async function announce(what: string) {
  expect((await post(`/api/modules/source/announce/${what}`)).status).toBe(200);
}

/** One run of the scheduler, which hands out events and Lifecycle Commands. */
const tick = (now = NOW, overrides: AppDependencies = {}) =>
  createScheduledHandler({ ...dependencies, now: () => now, ...overrides })(
    createScheduledController(),
    env,
    createExecutionContext(),
  );

/** The deliveries not yet made to a Module: the review lists only those that were attempted. */
async function waitingFor(moduleId: string) {
  const row = await env.DB.prepare(
    "SELECT COUNT(*) AS waiting FROM platform_outbox_delivery WHERE subscriber = ? AND state <> 'delivered'",
  )
    .bind(moduleId)
    .first<{ waiting: number }>();
  return row?.waiting;
}

/** The refusal of a Retirement, naming what is still left in the Module. */
const stillPending = (...pending: string[]) => [409, 'RETIREMENT_NOT_AVAILABLE', { pending }];

async function refusalOf(response: Response) {
  const { error } = (await response.json()) as { error: { code: string; details?: unknown } };
  return [response.status, error.code, error.details];
}

beforeAll(async () => {
  for (const [userId, subject, permissionSet] of [
    [APPROVER_ID, 'retirement-approver', 'module_activation_approver'],
    ['0b9f6a2e-0000-4000-8000-0000000025a2', 'retirement-auditor', 'audit_viewer'],
  ] as const) {
    await seedAccount(env.DB, {
      userId,
      displayName: `ผู้ใช้สมมติ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      permissionSets: [permissionSet],
    });
  }
  await env.DB.prepare('CREATE TABLE source_thing (thing_id TEXT PRIMARY KEY)').run();
  for (const { moduleId, ownedTables } of KEEPING) {
    await env.DB.prepare(`CREATE TABLE ${ownedTables.tables[0]} (text TEXT NOT NULL)`).run();
    await activateModule(env.DB, moduleId, 'example-1', APPROVER_ID);
  }
  await activateModule(env.DB, 'source', 'example-1', APPROVER_ID);
});

describe('Retirement (#1 story 46; BEH-010)', () => {
  it('retires a Suspended Module that holds no data and has nothing pending, and records it', async () => {
    expect((await moveTo('empty-care', 'suspended')).status).toBe(200);

    expect((await moveTo('empty-care', 'retired')).status).toBe(200);

    expect(await statusOf('empty-care')).toBe('retired');
    const audit = await post(
      '/api/audit/search',
      { filters: { targetReference: 'empty-care' } },
      AUDITOR,
    );
    const { entries } = (await audit.json()) as { entries: unknown[] };
    expect(entries).toHaveLength(2);
    expect(entries).toContainEqual(
      expect.objectContaining({ action: 'module.status.change', outcome: 'granted' }),
    );
  });

  it('refuses while the Module holds any data, saying so, and retires it once that is gone', async () => {
    expect((await post('/api/modules/full-care/notes')).status).toBe(200);
    await moveTo('full-care', 'suspended');

    expect(await refusalOf(await moveTo('full-care', 'retired'))).toEqual(stillPending('data'));
    expect(await statusOf('full-care')).toBe('suspended');

    await moveTo('full-care', 'activated');
    await post('/api/modules/full-care/notes/clear');
    await moveTo('full-care', 'suspended');
    expect((await moveTo('full-care', 'retired')).status).toBe(200);
  });

  it('refuses while an event is still to reach the Module, whether or not it has been handed out', async () => {
    await moveTo('listening-care', 'suspended');
    await announce('listening-care-happened');

    expect(await refusalOf(await moveTo('listening-care', 'retired'))).toEqual(
      stillPending('events'),
    );
    await tick();
    expect(await refusalOf(await moveTo('listening-care', 'retired'))).toEqual(
      stillPending('events'),
    );

    // Delivered once it is Activated again, after which nothing is left.
    await moveTo('listening-care', 'activated');
    await tick();
    await moveTo('listening-care', 'suspended');
    expect((await moveTo('listening-care', 'retired')).status).toBe(200);
  });

  it('refuses while a Lifecycle Command is still to be confirmed, one not yet sent included', async () => {
    await moveTo('obliged-care', 'suspended');
    await announce('ended');

    expect(await refusalOf(await moveTo('obliged-care', 'retired'))).toEqual(
      stillPending('commands'),
    );
    broken = true;
    await tick();
    broken = false;
    expect(await refusalOf(await moveTo('obliged-care', 'retired'))).toEqual(
      stillPending('commands'),
    );

    // Its obligation is met while Suspended; the failed attempt is tried again a minute later.
    await tick(NOW + 60_000);
    expect((await moveTo('obliged-care', 'retired')).status).toBe(200);
  });

  it('refuses while a Retention Hold covers the Module, until the hold is ended', async () => {
    await placeHold(env.DB, { holdId: 'HOLD-SYN-25', moduleId: 'held-care' });
    await moveTo('held-care', 'suspended');

    expect(await refusalOf(await moveTo('held-care', 'retired'))).toEqual(stillPending('holds'));

    await endHold(env.DB, 'HOLD-SYN-25');
    expect((await moveTo('held-care', 'retired')).status).toBe(200);
  });

  it('is refused, saving nothing, when something is left in the Module as it is being saved', async () => {
    await moveTo('raced-care', 'suspended');
    const overtaken = overtakenBy(() =>
      placeHold(env.DB, { holdId: 'HOLD-SYN-25-RACE', moduleId: 'raced-care' }),
    );

    const response = await moveTo('raced-care', 'retired', overtaken);

    expect((await refusalOf(response)).slice(0, 2)).toEqual([409, 'RETIREMENT_NOT_AVAILABLE']);
    expect(await statusOf('raced-care')).toBe('suspended');
  });

  it('hands no later event to a Retired Module, so nothing is left waiting for it', async () => {
    await moveTo('gone-care', 'suspended');
    expect((await moveTo('gone-care', 'retired')).status).toBe(200);

    await announce('gone-care-happened');
    await tick();

    // Nobody listens any more: were it opened, its delivery would wait for good.
    expect(await waitingFor('gone-care')).toBe(0);
  });

  it('hands it none either while the statuses cannot be read, though everything else waits', async () => {
    await announce('gone-care-happened');
    await tick(NOW, {
      moduleStatuses: {
        read: async () => {
          throw new Error('status store unavailable');
        },
      },
    });

    expect(await waitingFor('gone-care')).toBe(0);
  });

  it('is refused to a Module still Activated, whose normal work has not stopped', async () => {
    expect((await refusalOf(await moveTo('source', 'retired'))).slice(0, 2)).toEqual([
      409,
      'TRANSITION_NOT_ALLOWED',
    ]);
  });

  // Last in this file: it stops the Module whose events the tests above announce.
  it('is not kept from a Module by the command its own event caused (#105)', async () => {
    await announce('ended');
    await tick();
    expect(await waitingFor('source')).toBe(0);

    expect((await moveTo('source', 'suspended')).status).toBe(200);
    expect((await moveTo('source', 'retired')).status).toBe(200);
  });
});
