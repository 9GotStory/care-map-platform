import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { Hono } from 'hono';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { moduleIdSchema } from '@shared/schemas/modules';
import { createApp, type AppDependencies, type AppEnv } from './app';
import { MODULES } from './modules';
import type { BackendModuleManifest } from './platform/modules/manifest';
import { BATCH_LIMIT } from './platform/outbox/dispatcher';
import { commitChange } from './platform/transactions';
import { createScheduledHandler } from './scheduled';
import { seedAccount } from './test/accounts';
import { exampleModule } from './test/example-module';
import { recordedStatuses, withStatuses } from './test/modules';

const BASE = 'https://caremap.test';
const HEADERS = {
  'X-Test-Identity': 'test|burst-staff',
  Origin: BASE,
  'X-Care-Map-Request': '1',
  'content-type': 'application/json',
};

/** Things recorded in one change, and the event each is announced with: one type for them all. */
interface Burst {
  thingIds: string[];
  eventType: string;
}

/** A test-only Module that records many things in one change, each with an event of its own. */
const publisher: BackendModuleManifest = {
  ...exampleModule,
  moduleId: moduleIdSchema.parse('publisher'),
  ownedTables: { prefix: 'publisher_', tables: ['publisher_burst'] },
  permissions: { namespace: 'publisher', actions: [] },
  raisedEvents: [
    { eventType: 'publisher.thing-recorded', schemaVersion: 1, payloadSchema: {} },
    { eventType: 'publisher.thing-unheard', schemaVersion: 1, payloadSchema: {} },
  ],
  routes: new Hono<AppEnv>().post('/bursts', async (c) => {
    const { thingIds, eventType } = await c.req.json<Burst>();
    await commitChange(c.env.DB, {
      changes: [
        c.env.DB.prepare('INSERT INTO publisher_burst (burst_id) VALUES (?)').bind(
          crypto.randomUUID(),
        ),
      ],
      events: thingIds.map((thingId) =>
        c.var.outbox.event({
          eventType,
          schemaVersion: 1,
          aggregateId: thingId,
          aggregateVersion: 1,
          payload: {},
        }),
      ),
      audit: c.var.audit,
      entry: { action: 'burst.record', moduleId: 'publisher', outcome: 'granted' },
    });
    return c.json({ ok: true });
  }),
};

/** What a test has happen while the example Module handles a thing, such as time passing. */
let whileHandling: (thingId: string) => unknown = () => undefined;

/** A handler failure as a Module reports it: a code, never data. */
class ExampleUnavailable extends Error {
  readonly code = 'EXAMPLE_UNAVAILABLE';
}

/** The example Module, subscribed: it notes each thing recorded, and fails on things named F-. */
const subscriber: BackendModuleManifest = {
  ...exampleModule,
  ownedTables: { prefix: 'example_', tables: ['example_note'] },
  routes: new Hono<AppEnv>().get('/notes', async (c) => {
    const { results } = await c.env.DB.prepare('SELECT text FROM example_note ORDER BY text').all<{
      text: string;
    }>();
    return c.json({ notes: results.map((row) => row.text) });
  }),
  eventSubscriptions: [
    {
      eventType: 'publisher.thing-recorded',
      handle: async ({ aggregateId }) => {
        await whileHandling(aggregateId);
        if (aggregateId.startsWith('F-')) throw new ExampleUnavailable();
        return [
          {
            sql: 'INSERT INTO example_note (note_id, text) VALUES (?, ?)',
            binds: [crypto.randomUUID(), aggregateId],
          },
        ];
      },
    },
  ],
};

const MODULES_UNDER_TEST = [...MODULES, publisher, subscriber];

const dependencies = (extra: AppDependencies = {}): AppDependencies =>
  withStatuses({ modules: MODULES_UNDER_TEST, ...extra }, [
    ['publisher', 'activated'],
    ['example', 'activated'],
  ]);

/** So many things, named in order: `T-000`, `T-001` and on. */
const things = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, index) => `${prefix}-${String(index).padStart(3, '0')}`);

/** Has the publisher record these things at one moment, as a burst. */
async function burst(
  thingIds: string[],
  at: number,
  eventType = 'publisher.thing-recorded',
): Promise<void> {
  const response = await createApp(dependencies({ now: () => at })).request(
    `${BASE}/api/modules/publisher/bursts`,
    { method: 'POST', headers: HEADERS, body: JSON.stringify({ thingIds, eventType }) },
    env,
  );
  expect(response.status).toBe(200);
}

/** The things delivered to the example Module, in the order of their names. */
async function delivered(): Promise<string[]> {
  const response = await createApp(dependencies()).request(
    `${BASE}/api/modules/example/notes`,
    { headers: HEADERS },
    env,
  );
  return ((await response.json()) as { notes: string[] }).notes;
}

/** Runs this while D1 saves no failed attempt at any delivery, and hides what is logged of it. */
async function whileFailedAttemptsAreRefused(during: () => Promise<void>): Promise<void> {
  const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  await env.DB.prepare(
    `CREATE TRIGGER test_refuse_failed_attempt BEFORE UPDATE ON platform_outbox_delivery
       WHEN NEW.last_error_code IS NOT NULL
     BEGIN SELECT RAISE(ABORT, 'D1 is unavailable'); END`,
  ).run();
  try {
    await during();
  } finally {
    await env.DB.prepare('DROP TRIGGER test_refuse_failed_attempt').run();
    errorLog.mockRestore();
  }
}

/** One run of the scheduler, as the cron trigger starts it. */
async function runScheduler(extra: AppDependencies): Promise<void> {
  await createScheduledHandler(dependencies(extra))(
    createScheduledController(),
    env,
    createExecutionContext(),
  );
}

beforeAll(async () => {
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE publisher_burst (burst_id TEXT PRIMARY KEY)'),
    env.DB.prepare('CREATE TABLE example_note (note_id TEXT PRIMARY KEY, text TEXT NOT NULL)'),
  ]);
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000000e1',
    displayName: 'ผู้บันทึก ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: 'burst-staff',
  });
});

/** Each test starts with nothing to deliver and nothing noted, so its batches hold its own alone. */
beforeEach(async () => {
  whileHandling = () => undefined;
  await env.DB.batch(
    ['platform_outbox_delivery', 'platform_outbox_event', 'example_note'].map((table) =>
      env.DB.prepare(`DELETE FROM ${table}`),
    ),
  );
});

const T0 = Date.parse('2027-03-01T08:00:00.000Z');

describe('one run of the dispatcher drains a burst within its time budget (#82)', () => {
  it('delivers 120 due deliveries in one run', async () => {
    const burstOf120 = things('T', 120);
    await burst(burstOf120, T0);

    await runScheduler({ now: () => T0 });

    expect(await delivered()).toEqual(burstOf120);
  });

  it('stops after the batch in which its budget runs out, and the next run continues', async () => {
    const moreThanABatch = things('T', BATCH_LIMIT + 20);
    await burst(moreThanABatch, T0);
    let clock = T0;
    whileHandling = () => {
      clock = T0 + 10 * 60_000;
    };

    await runScheduler({ now: () => clock });

    expect(await delivered()).toHaveLength(BATCH_LIMIT);

    whileHandling = () => undefined;
    await runScheduler({ now: () => clock });

    expect(await delivered()).toEqual(moreThanABatch);
  });

  it('delivers in the same run what is recorded while it handles a batch, though not a full one', async () => {
    await burst(['T-000'], T0);
    whileHandling = async (thingId) => {
      if (thingId === 'T-000') await burst(['T-001'], T0);
    };

    await runScheduler({ now: () => T0 });

    expect(await delivered()).toEqual(['T-000', 'T-001']);
  });

  it('attempts a delivery once in a run, though its failure could not be recorded, and goes on to the rest', async () => {
    // More of them than a batch holds: attempted again, they would take every place in the next.
    const failing = things('F', BATCH_LIMIT + 10);
    const others = things('T', 20);
    await burst(failing, T0);
    await burst(others, T0 + 1_000);
    let clock = T0 + 1_000;
    const attempted: string[] = [];
    whileHandling = (thingId) => {
      attempted.push(thingId);
      // Were they attempted again and again, the budget would end the run, and so the test.
      if (attempted.length > 4 * BATCH_LIMIT) clock = T0 + 10 * 60_000;
    };

    await whileFailedAttemptsAreRefused(() => runScheduler({ now: () => clock }));

    expect(attempted.sort()).toEqual([...failing, ...others]);
    expect(await delivered()).toEqual(others);
  });

  it('reaches an event behind more than a batch of events nobody subscribes to', async () => {
    await burst(things('U', BATCH_LIMIT + 10), T0, 'publisher.thing-unheard');
    await burst(['T-000'], T0 + 1_000);

    await runScheduler({ now: () => T0 + 1_000 });

    expect(await delivered()).toEqual(['T-000']);
  });

  // Characterization: each batch asks for what is due at that moment, as a run of one batch did.
  it('leaves a failed delivery to its backoff while it drains the others', async () => {
    const attempted: string[] = [];
    whileHandling = (thingId) => attempted.push(thingId);
    await burst(['F-000'], T0);
    await runScheduler({ now: () => T0 });
    const others = things('T', BATCH_LIMIT + 20);
    await burst(others, T0 + 30_000);

    await runScheduler({ now: () => T0 + 30_000 });

    expect(attempted.sort()).toEqual(['F-000', ...others]);

    // Its first wait is a minute: then it is attempted again, and the once.
    await runScheduler({ now: () => T0 + 60_000 });

    expect(attempted.filter((thingId) => thingId === 'F-000')).toHaveLength(2);
  });

  // Characterization: each batch reads the Modules' statuses for itself, as a run of one did.
  it('hands no further batch to a Module Suspended while the run goes on (BEH-008)', async () => {
    await burst(things('T', BATCH_LIMIT + 20), T0);
    let status = 'activated';
    whileHandling = () => {
      status = 'suspended';
    };
    const moduleStatuses = {
      read: (db: D1Database) =>
        recordedStatuses(MODULES_UNDER_TEST, [
          ['publisher', 'activated'],
          ['example', status],
        ]).read(db),
    };

    await runScheduler({ now: () => T0, moduleStatuses });

    expect(await delivered()).toHaveLength(BATCH_LIMIT);
  });
});
