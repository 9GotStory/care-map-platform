import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { Hono } from 'hono';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { moduleIdSchema } from '@shared/schemas/modules';
import { createApp, type AppDependencies, type AppEnv } from './app';
import { MODULES } from './modules';
import type { BackendModuleManifest } from './platform/modules/manifest';
import type { PayloadField } from './platform/outbox/event-declaration';
import type { EventHandler } from './platform/outbox/handler';
import type { DomainEvent } from './platform/outbox/outbox';
import { commitChange } from './platform/transactions';
import { createScheduledHandler } from './scheduled';
import { seedAccount } from './test/accounts';
import { exampleModule } from './test/example-module';
import worker from './index';
import { asDeclaredEarlier, recordedStatuses, withStatuses } from './test/modules';

const BASE = 'https://caremap.test';
const HEADERS = {
  'X-Test-Identity': 'test|outbox-staff',
  Origin: BASE,
  'X-Care-Map-Request': '1',
  'content-type': 'application/json',
};
const REVIEWER = { ...HEADERS, 'X-Test-Identity': 'test|delivery-reviewer' };
const OTHER_REVIEWER = { ...HEADERS, 'X-Test-Identity': 'test|delivery-reviewer-2' };
const AUDITOR = { ...HEADERS, 'X-Test-Identity': 'test|outbox-auditor' };

/** An event as a test has the publisher state it: everything but the aggregate. */
type AnnouncedEvent = Pick<DomainEvent, 'eventType' | 'schemaVersion' | 'payload'>;

/** Fields a declaration could only hold by getting past the compiler: none may take a value. */
const MISDECLARED = {
  'of-an-unknown-kind': { kind: 'text' },
  'from-an-unknown-list': { kind: 'code', from: 'names' },
  'of-an-unknown-level': { kind: 'area-code', level: 'house' },
  'from-a-list-that-is-a-word': { kind: 'code', oneOf: '990101 and more' },
};

/** Whether the publisher's scheduled job announces an event it never declared, as a test arranges. */
let jobAnnouncesUndeclared = false;

/**
 * A test Module standing in for one that changes its own data and announces it.
 * Its table is created by the test, as the Module's own migration would.
 */
const publisher: BackendModuleManifest = {
  ...exampleModule,
  moduleId: moduleIdSchema.parse('publisher'),
  ownedTables: { prefix: 'publisher_', tables: ['publisher_thing'] },
  permissions: { namespace: 'publisher', actions: [] },
  raisedEvents: [
    { eventType: 'publisher.thing-recorded', schemaVersion: 1, payloadSchema: {} },
    { eventType: 'publisher.thing-revised', schemaVersion: 1, payloadSchema: {} },
    {
      eventType: 'publisher.thing-described',
      schemaVersion: 1,
      payloadSchema: {
        ownerId: { kind: 'reference' },
        urgency: { kind: 'code', oneOf: ['urgent', 'routine'] },
        raisedBy: { kind: 'code', from: 'module-ids' },
        itemType: { kind: 'code', from: 'data-quality-item-types' },
        count: { kind: 'number' },
        checked: { kind: 'boolean' },
        seenAt: { kind: 'timestamp' },
        areas: { kind: 'list', of: { kind: 'area-code', level: 'subdistrict' } },
        village: { kind: 'area-code', level: 'village' },
      },
    },
    // Declarations that got past the compiler, each with one field no rule knows.
    ...Object.entries(MISDECLARED).map(([what, field]) => ({
      eventType: `publisher.thing-${what}`,
      schemaVersion: 1,
      payloadSchema: { label: field as PayloadField },
    })),
  ],
  scheduledJobs: [
    {
      jobId: 'announce',
      async run({ outbox }) {
        if (!jobAnnouncesUndeclared) return;
        outbox.event({
          eventType: 'publisher.thing-undeclared',
          schemaVersion: 1,
          aggregateId: 'J-1',
          aggregateVersion: 1,
          payload: {},
        });
      },
    },
  ],
  routes: new Hono<AppEnv>()
    .post('/things', async (c) => {
      const { thingId } = await c.req.json<{ thingId: string }>();
      await commitChange(c.env.DB, {
        changes: [
          c.env.DB.prepare('INSERT INTO publisher_thing (thing_id, version) VALUES (?, 1)').bind(
            thingId,
          ),
        ],
        events: [
          c.var.outbox.event({
            eventType: 'publisher.thing-recorded',
            schemaVersion: 1,
            aggregateId: thingId,
            aggregateVersion: 1,
            payload: {},
          }),
        ],
        audit: c.var.audit,
        entry: { action: 'thing.record', moduleId: 'publisher', outcome: 'granted' },
      });
      return c.json({ ok: true });
    })
    .post('/things/:thingId/revise', async (c) => {
      const thingId = c.req.param('thingId');
      const { expectedVersion } = await c.req.json<{ expectedVersion: number }>();
      // Optimistic concurrency: a stale version matches no row and changes nothing.
      await commitChange(c.env.DB, {
        changes: [
          c.env.DB.prepare(
            'UPDATE publisher_thing SET version = version + 1 WHERE thing_id = ? AND version = ?',
          ).bind(thingId, expectedVersion),
        ],
        events: [
          c.var.outbox.event({
            eventType: 'publisher.thing-revised',
            schemaVersion: 1,
            aggregateId: thingId,
            aggregateVersion: expectedVersion + 1,
            payload: {},
          }),
        ],
        audit: c.var.audit,
        entry: { action: 'thing.revise', moduleId: 'publisher', outcome: 'granted' },
      });
      return c.json({ ok: true });
    })
    // Records a thing and announces it with whatever event the request states.
    .post('/things/announced', async (c) => {
      const { thingId, event } = await c.req.json<{ thingId: string; event: AnnouncedEvent }>();
      await commitChange(c.env.DB, {
        changes: [
          c.env.DB.prepare('INSERT INTO publisher_thing (thing_id, version) VALUES (?, 1)').bind(
            thingId,
          ),
        ],
        events: [c.var.outbox.event({ ...event, aggregateId: thingId, aggregateVersion: 1 })],
        audit: c.var.audit,
        entry: { action: 'thing.announce', moduleId: 'publisher', outcome: 'granted' },
      });
      return c.json({ ok: true });
    })
    .get('/things/:thingId', async (c) => {
      const row = await c.env.DB.prepare('SELECT version FROM publisher_thing WHERE thing_id = ?')
        .bind(c.req.param('thingId'))
        .first<{ version: number }>();
      return row ? c.json(row) : c.json({ error: 'not found' }, 404);
    }),
};

/** A handler failure as a Module reports it: a code, never data. */
class ExampleUnavailable extends Error {
  readonly code = 'EXAMPLE_UNAVAILABLE';
}

/** Things whose handling waits at a gate, so two dispatcher runs can be made to overlap. */
const gates = new Map<string, () => Promise<void>>();

/** A gate that opens once the given number of callers have reached it, or after a second. */
function barrier(parties: number): () => Promise<void> {
  let arrived = 0;
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
    setTimeout(resolve, 1_000);
  });
  return async () => {
    arrived += 1;
    if (arrived >= parties) open();
    await opened;
  };
}

/**
 * Two runs meet at the gate; the second then fails, but only once the first has
 * written its effect, so the failure lands on a delivery already delivered.
 */
function secondFailsAfterFirstLands(thingId: string): () => Promise<void> {
  const gate = barrier(2);
  let calls = 0;
  return async () => {
    calls += 1;
    const call = calls;
    await gate();
    if (call === 1) return;
    for (let tries = 0; tries < 100; tries += 1) {
      const landed = await env.DB.prepare('SELECT 1 FROM example_note WHERE text = ?')
        .bind(`recorded ${thingId}`)
        .first();
      if (landed) break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new ExampleUnavailable();
  };
}

/** Things named F- the example Module has stopped failing on, as if its fault were fixed. */
const recovered = new Set<string>();

/** Things the example Module handles in a way of their own, as a test arranges. */
const handledAs = new Map<string, EventHandler>();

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
      handle: async (event, context) => {
        const thingId = event.aggregateId;
        const ownWay = handledAs.get(thingId);
        if (ownWay) return ownWay(event, context);
        await gates.get(thingId)?.();
        if (thingId.startsWith('F-') && !recovered.has(thingId)) throw new ExampleUnavailable();
        return [
          {
            sql: 'INSERT INTO example_note (note_id, text) VALUES (?, ?)',
            binds: [crypto.randomUUID(), `recorded ${thingId}`],
          },
        ];
      },
    },
    {
      eventType: 'publisher.thing-revised',
      handle: async (event) => [
        {
          sql: 'INSERT INTO example_note (note_id, text) VALUES (?, ?)',
          binds: [crypto.randomUUID(), `revised ${event.aggregateId} v${event.aggregateVersion}`],
        },
      ],
    },
  ],
};

/** A second subscriber to the same event, which never fails. */
const bystander: BackendModuleManifest = {
  ...exampleModule,
  moduleId: moduleIdSchema.parse('bystander'),
  ownedTables: { prefix: 'bystander_', tables: ['bystander_seen'] },
  permissions: { namespace: 'bystander', actions: [] },
  routes: new Hono<AppEnv>().get('/seen', async (c) => {
    const { results } = await c.env.DB.prepare(
      'SELECT thing_id FROM bystander_seen ORDER BY thing_id',
    ).all<{ thing_id: string }>();
    return c.json({ seen: results.map((row) => row.thing_id) });
  }),
  eventSubscriptions: [
    {
      eventType: 'publisher.thing-recorded',
      handle: async (event) => [
        {
          sql: 'INSERT INTO bystander_seen (thing_id) VALUES (?)',
          binds: [event.aggregateId],
        },
      ],
    },
  ],
};

const MODULES_UNDER_TEST = [...MODULES, publisher, subscriber, bystander];

const dependencies = (extra: AppDependencies = {}): AppDependencies =>
  withStatuses(
    {
      modules: MODULES_UNDER_TEST,
      ...extra,
    },
    [
      ['publisher', 'activated'],
      ['example', 'activated'],
      ['bystander', 'activated'],
    ],
  );

function post(
  path: string,
  body: unknown,
  extra: AppDependencies = {},
  headers: Record<string, string> = HEADERS,
) {
  return createApp(dependencies(extra)).request(
    `${BASE}${path}`,
    { method: 'POST', headers, body: JSON.stringify(body) },
    env,
  );
}

function get(path: string, headers: Record<string, string> = HEADERS) {
  return createApp(dependencies()).request(`${BASE}${path}`, { headers }, env);
}

interface ListedDelivery {
  eventId: string;
  eventType: string;
  subscriber: string;
  state: string;
  attempts: number;
  lastErrorCode: string | null;
  occurredAt: string;
  lastAttemptAt: string | null;
}

/** The deliveries listed for review that belong to events which occurred at the given time. */
async function reviewList(occurredAt: string): Promise<ListedDelivery[]> {
  const response = await get('/api/deliveries', REVIEWER);
  expect(response.status).toBe(200);
  const { deliveries } = (await response.json()) as { deliveries: ListedDelivery[] };
  return deliveries.filter((delivery) => delivery.occurredAt === occurredAt);
}

/** What the Audit Log holds of the retries of one event's deliveries: each outcome and its reason. */
async function retriesAudited(eventId: string | undefined): Promise<string[]> {
  const response = await post(
    '/api/audit/search',
    { filters: { action: 'delivery.retry', targetReference: eventId } },
    {},
    AUDITOR,
  );
  expect(response.status).toBe(200);
  const { entries } = (await response.json()) as {
    entries: { outcome: string; reason: string | null }[];
  };
  return entries.map(({ outcome, reason }) => (reason ? `${outcome} ${reason}` : outcome)).sort();
}

async function notes(): Promise<string[]> {
  return ((await (await get('/api/modules/example/notes')).json()) as { notes: string[] }).notes;
}

async function seenByBystander(): Promise<string[]> {
  return ((await (await get('/api/modules/bystander/seen')).json()) as { seen: string[] }).seen;
}

/** One run of the scheduler, as the cron trigger starts it. */
async function runScheduler(extra: AppDependencies = {}): Promise<void> {
  await createScheduledHandler(dependencies(extra))(
    createScheduledController(),
    env,
    createExecutionContext(),
  );
}

/**
 * One run of the scheduler while D1 refuses to save any failed attempt at delivering the
 * thing: what the Operational Log was given in that run.
 */
async function runWithFailedAttemptsRefused(
  thingId: string,
  extra: AppDependencies = {},
): Promise<unknown[][]> {
  await env.DB.prepare('INSERT INTO test_refused_failed_attempt (thing_id) VALUES (?)')
    .bind(thingId)
    .run();
  const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    await runScheduler(extra);
    return [...errorLog.mock.calls];
  } finally {
    errorLog.mockRestore();
    await env.DB.prepare('DELETE FROM test_refused_failed_attempt WHERE thing_id = ?')
      .bind(thingId)
      .run();
  }
}

beforeAll(async () => {
  await env.DB.batch([
    env.DB.prepare(
      'CREATE TABLE publisher_thing (thing_id TEXT PRIMARY KEY, version INTEGER NOT NULL)',
    ),
    env.DB.prepare('CREATE TABLE example_note (note_id TEXT PRIMARY KEY, text TEXT NOT NULL)'),
    env.DB.prepare('CREATE TABLE example_stray (stray_id TEXT PRIMARY KEY)'),
    env.DB.prepare('CREATE TABLE "bystander-odd" (odd_id TEXT PRIMARY KEY)'),
    env.DB.prepare('CREATE TABLE bystander_seen (thing_id TEXT PRIMARY KEY)'),
    // A fault a test arranges: while a thing is listed, D1 saves no failed attempt at delivering it.
    env.DB.prepare('CREATE TABLE test_refused_failed_attempt (thing_id TEXT PRIMARY KEY)'),
    env.DB.prepare(
      `CREATE TRIGGER test_refuse_failed_attempt
         BEFORE UPDATE ON platform_outbox_delivery
         WHEN NEW.last_error_code IS NOT NULL
          AND EXISTS (SELECT 1 FROM platform_outbox_event e
                        JOIN test_refused_failed_attempt r ON r.thing_id = e.aggregate_id
                       WHERE e.event_id = NEW.event_id)
       BEGIN SELECT RAISE(ABORT, 'D1 is unavailable'); END`,
    ),
  ]);
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000000f1',
    displayName: 'ผู้บันทึก ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: 'outbox-staff',
  });
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000000f2',
    displayName: 'ผู้ทบทวนการส่ง ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: 'delivery-reviewer',
    permissionSets: ['delivery_reviewer'],
  });
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000000f3',
    displayName: 'ผู้ทบทวนการส่งอีกคน ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: 'delivery-reviewer-2',
    permissionSets: ['delivery_reviewer'],
  });
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000000f4',
    displayName: 'ผู้ตรวจบันทึก ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: 'outbox-auditor',
    permissionSets: ['audit_viewer'],
  });
});

describe('a Domain Event is recorded with its change (BEH-011)', () => {
  it('reaches its subscriber when the scheduler runs', async () => {
    expect((await post('/api/modules/publisher/things', { thingId: 'T-1' })).status).toBe(200);
    expect(await notes()).toEqual([]);

    await runScheduler();

    expect(await notes()).toEqual(['recorded T-1']);
  });

  it('records no event when a conditional update matches no row', async () => {
    await post('/api/modules/publisher/things', { thingId: 'T-2' });
    await post('/api/modules/publisher/things/T-2/revise', { expectedVersion: 7 });
    await post('/api/modules/publisher/things/T-2/revise', { expectedVersion: 1 });

    await runScheduler();

    expect((await notes()).filter((note) => note.includes('T-2'))).toEqual([
      'recorded T-2',
      'revised T-2 v2',
    ]);
  });

  // Characterization: the batch was already atomic before the outbox existed.
  it('records neither the change nor its event when the audit entry cannot be written (BEH-048)', async () => {
    const brokenSink = {
      statementFor: (db: D1Database) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
    };
    const response = await post(
      '/api/modules/publisher/things',
      { thingId: 'T-3' },
      { auditSink: brokenSink },
    );
    expect(response.status).toBe(503);

    await runScheduler();

    expect((await notes()).filter((note) => note.includes('T-3'))).toEqual([]);
    // The change itself was not saved either: the same thing can still be recorded.
    expect((await post('/api/modules/publisher/things', { thingId: 'T-3' })).status).toBe(200);
  });
});

describe('an event a Module did not declare is refused with its change (BEH-063)', () => {
  /** Has the publisher record a thing and announce it with the stated event. */
  async function announce(thingId: string, event: AnnouncedEvent) {
    const response = await post('/api/modules/publisher/things/announced', { thingId, event });
    const saved = (await get(`/api/modules/publisher/things/${thingId}`)).status === 200;
    return { status: response.status, body: await response.json(), saved };
  }

  it('refuses an event type no manifest declares, and saves nothing', async () => {
    const refused = await announce('U-1', {
      eventType: 'publisher.thing-undeclared',
      schemaVersion: 1,
      payload: {},
    });

    expect(refused).toMatchObject({
      status: 500,
      body: { error: { code: 'EVENT_NOT_DECLARED' } },
      saved: false,
    });
  });

  it("refuses another Module's event, which the publisher did not declare, and saves nothing", async () => {
    const refused = await announce('U-4', {
      eventType: 'registry.person-registered',
      schemaVersion: 1,
      payload: {},
    });

    expect(refused).toMatchObject({
      status: 500,
      body: { error: { code: 'EVENT_NOT_DECLARED' } },
      saved: false,
    });
  });

  it('refuses a schema version its type is not declared at, and saves nothing', async () => {
    const refused = await announce('U-2', {
      eventType: 'publisher.thing-recorded',
      schemaVersion: 2,
      payload: {},
    });

    expect(refused).toMatchObject({
      status: 500,
      body: { error: { code: 'EVENT_SCHEMA_VERSION_UNKNOWN' } },
      saved: false,
    });
  });

  it('refuses a payload holding a field its schema does not declare, and saves nothing', async () => {
    const refused = await announce('U-3', {
      eventType: 'publisher.thing-recorded',
      schemaVersion: 1,
      payload: { note: 'นายสมมติ ทดสอบ' },
    });

    expect(refused).toMatchObject({
      status: 500,
      body: { error: { code: 'EVENT_PAYLOAD_REFUSED' } },
      saved: false,
    });
  });

  /** A payload of every kind of field the publisher declares, each as its kind allows. */
  const DESCRIBED = {
    ownerId: '0b9f6a2e-0000-4000-8000-0000000000a1',
    urgency: 'urgent',
    raisedBy: 'publisher',
    itemType: 'village_location_mismatch',
    count: 3,
    checked: true,
    seenAt: '2027-03-01T08:00:00.000Z',
    areas: ['990101', '990102'],
    village: '99010101',
  };
  const described = (thingId: string, payload: Record<string, unknown>) =>
    announce(thingId, {
      eventType: 'publisher.thing-described',
      schemaVersion: 1,
      payload: payload as AnnouncedEvent['payload'],
    });

  it('takes a payload whose every field is of its declared kind', async () => {
    expect(await described('D-0', DESCRIBED)).toMatchObject({ status: 200, saved: true });
  });

  it('names the rule, the Module and the event type in the Operational Log, and nothing of the payload', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await post('/api/modules/publisher/things/announced', {
      thingId: 'U-5',
      event: {
        eventType: 'publisher.thing-recorded',
        schemaVersion: 1,
        payload: { note: 'นายสมมติ ทดสอบ' },
      },
    });
    const logged = errorLog.mock.calls;
    errorLog.mockRestore();

    expect(logged).toEqual([
      [
        {
          level: 'error',
          code: 'EVENT_PAYLOAD_REFUSED',
          message: 'publisher raised publisher.thing-recorded',
          correlationId: response.headers.get('X-Correlation-Id'),
        },
      ],
    ]);
  });

  it('names them too when a scheduled job raised the event', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    jobAnnouncesUndeclared = true;
    await runScheduler({ newId: () => 'correlation-0081' });
    jobAnnouncesUndeclared = false;
    const logged = errorLog.mock.calls;
    errorLog.mockRestore();

    expect(logged).toEqual([
      [
        {
          level: 'error',
          code: 'SCHEDULED_JOB_FAILED',
          message:
            'publisher/announce: EVENT_NOT_DECLARED, publisher raised publisher.thing-undeclared',
          correlationId: 'correlation-0081',
        },
      ],
    ]);
  });

  it.each(Object.keys(MISDECLARED))(
    'refuses whatever a field %s holds, and saves nothing',
    async (what) => {
      const refused = await announce(`M-${what}`, {
        eventType: `publisher.thing-${what}`,
        schemaVersion: 1,
        payload: { label: '990101' },
      });

      expect(refused).toMatchObject({
        status: 500,
        body: { error: { code: 'EVENT_PAYLOAD_REFUSED' } },
        saved: false,
      });
    },
  );

  it.each([
    ['a name where a reference is declared', { ownerId: 'นายสมมติ ทดสอบ' }],
    ['a code outside the list its field spells out', { urgency: 'ข้อความอิสระ' }],
    ['a Module ID no manifest registers', { raisedBy: 'nobody' }],
    ['an item type no manifest declares', { itemType: 'free_text' }],
    ['a text where a number is declared', { count: '3' }],
    ['nothing where a number is declared', { count: null }],
    ['a text where a boolean is declared', { checked: 'yes' }],
    ['a date not written as ISO 8601', { seenAt: '1 มีนาคม 2570' }],
    ['a moment that never was', { seenAt: '2027-02-31T08:00:00.000Z' }],
    ['thirteen digits where a subdistrict code is declared', { areas: ['0000000000001'] }],
    ['one value where a list is declared', { areas: '990101' }],
    ['a subdistrict code where a village code is declared', { village: '990101' }],
    ['a declared field left out', { count: undefined }],
  ])('refuses %s, and saves nothing', async (what, wrong) => {
    const thingId = `D-${what}`;

    expect(await described(thingId, { ...DESCRIBED, ...wrong })).toMatchObject({
      status: 500,
      body: { error: { code: 'EVENT_PAYLOAD_REFUSED' } },
      saved: false,
    });
  });
});

describe('delivery is isolated from the change and from other subscribers (BEH-012)', () => {
  it("keeps the change, and still delivers to others, when the example Module's handler fails", async () => {
    expect((await post('/api/modules/publisher/things', { thingId: 'F-1' })).status).toBe(200);

    await runScheduler();

    expect(await (await get('/api/modules/publisher/things/F-1')).json()).toEqual({ version: 1 });
    expect(await seenByBystander()).toContain('F-1');
    expect((await notes()).filter((note) => note.includes('F-1'))).toEqual([]);
  });
});

describe('failed deliveries are reviewable (BEH-012)', () => {
  it('lists a failing delivery with its attempts and error code, never its payload', async () => {
    const t0 = Date.parse('2027-03-01T08:00:00.000Z');
    await post('/api/modules/publisher/things', { thingId: 'F-2' }, { now: () => t0 });

    await runScheduler({ now: () => t0 });

    expect(await reviewList('2027-03-01T08:00:00.000Z')).toEqual([
      {
        eventId: expect.any(String),
        eventType: 'publisher.thing-recorded',
        subscriber: 'example',
        state: 'retrying',
        attempts: 1,
        lastErrorCode: 'EXAMPLE_UNAVAILABLE',
        occurredAt: '2027-03-01T08:00:00.000Z',
        lastAttemptAt: '2027-03-01T08:00:00.000Z',
      },
    ]);
  });

  it('retries with backoff and gives up as failed after five attempts', async () => {
    const occurredAt = '2027-04-01T08:00:00.000Z';
    const t0 = Date.parse(occurredAt);
    const minutes = (n: number) => t0 + n * 60_000;
    await post('/api/modules/publisher/things', { thingId: 'F-3' }, { now: () => t0 });
    const attemptsAt = async (at: number) => {
      await runScheduler({ now: () => at });
      return (await reviewList(occurredAt)).map(({ state, attempts }) => ({ state, attempts }));
    };

    expect(await attemptsAt(t0)).toEqual([{ state: 'retrying', attempts: 1 }]);
    // Each wait is twice the last: 1, 2, 4, then 8 minutes.
    expect(await attemptsAt(minutes(0.5))).toEqual([{ state: 'retrying', attempts: 1 }]);
    expect(await attemptsAt(minutes(1))).toEqual([{ state: 'retrying', attempts: 2 }]);
    expect(await attemptsAt(minutes(2.5))).toEqual([{ state: 'retrying', attempts: 2 }]);
    expect(await attemptsAt(minutes(3))).toEqual([{ state: 'retrying', attempts: 3 }]);
    expect(await attemptsAt(minutes(7))).toEqual([{ state: 'retrying', attempts: 4 }]);
    expect(await attemptsAt(minutes(15))).toEqual([{ state: 'failed', attempts: 5 }]);
    expect(await attemptsAt(minutes(600))).toEqual([{ state: 'failed', attempts: 5 }]);
  });

  it('lets the reviewer retry a failed delivery, which is then delivered', async () => {
    const occurredAt = '2027-05-01T08:00:00.000Z';
    const t0 = Date.parse(occurredAt);
    await post('/api/modules/publisher/things', { thingId: 'F-4' }, { now: () => t0 });
    for (const minute of [0, 1, 3, 7, 15]) await runScheduler({ now: () => t0 + minute * 60_000 });
    const [failed] = await reviewList(occurredAt);
    expect(failed).toMatchObject({ state: 'failed', attempts: 5 });

    recovered.add('F-4');
    const retry = await post(
      '/api/deliveries/retry',
      { eventId: failed?.eventId, subscriber: 'example' },
      { now: () => t0 + 60 * 60_000 },
      REVIEWER,
    );
    expect(retry.status).toBe(200);
    await runScheduler({ now: () => t0 + 60 * 60_000 });

    expect(await notes()).toContain('recorded F-4');
    expect(await reviewList(occurredAt)).toEqual([]);
  });

  it('refuses to retry a delivery that has not failed, or does not exist', async () => {
    const occurredAt = '2027-06-01T08:00:00.000Z';
    const t0 = Date.parse(occurredAt);
    await post('/api/modules/publisher/things', { thingId: 'F-5' }, { now: () => t0 });
    await runScheduler({ now: () => t0 });
    const [retrying] = await reviewList(occurredAt);
    expect(retrying).toMatchObject({ state: 'retrying' });

    const notFailed = await post(
      '/api/deliveries/retry',
      { eventId: retrying?.eventId, subscriber: 'example' },
      {},
      REVIEWER,
    );
    expect(notFailed.status).toBe(409);
    expect(((await notFailed.json()) as { error: { code: string } }).error.code).toBe(
      'DELIVERY_NOT_FAILED',
    );

    const unknown = await post(
      '/api/deliveries/retry',
      { eventId: retrying?.eventId, subscriber: 'bystander-nobody' },
      {},
      REVIEWER,
    );
    expect(unknown.status).toBe(404);
    expect(((await unknown.json()) as { error: { code: string } }).error.code).toBe(
      'DELIVERY_NOT_FOUND',
    );
  });

  it('counts only one of two retries of a failed delivery made at the same time (#83)', async () => {
    const occurredAt = '2027-05-02T08:00:00.000Z';
    const t0 = Date.parse(occurredAt);
    await post('/api/modules/publisher/things', { thingId: 'F-10' }, { now: () => t0 });
    for (const minute of [0, 1, 3, 7, 15]) await runScheduler({ now: () => t0 + minute * 60_000 });
    const [failed] = await reviewList(occurredAt);
    expect(failed).toMatchObject({ state: 'failed', attempts: 5 });
    const eventId = failed?.eventId;
    const anHourOn = { now: () => t0 + 60 * 60_000 };
    const retry = (reviewer: Record<string, string>) =>
      post('/api/deliveries/retry', { eventId, subscriber: 'example' }, anHourOn, reviewer);

    const responses = await Promise.all([retry(REVIEWER), retry(OTHER_REVIEWER)]);

    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const refused = responses.find((response) => response.status === 409);
    expect(((await refused?.json()) as { error: { code: string } }).error.code).toBe(
      'DELIVERY_NOT_FAILED',
    );
    expect(await retriesAudited(eventId)).toEqual(['granted', 'refused DELIVERY_NOT_FAILED']);
    // One fresh round of attempts: the next run makes the first of it.
    await runScheduler(anHourOn);
    expect(await reviewList(occurredAt)).toEqual([
      expect.objectContaining({ state: 'retrying', attempts: 1 }),
    ]);
  });

  it('fails, for review, a delivery whose subscriber no longer subscribes', async () => {
    const occurredAt = '2027-08-01T08:00:00.000Z';
    const t0 = Date.parse(occurredAt);
    await post('/api/modules/publisher/things', { thingId: 'S-1' }, { now: () => t0 });
    const exampleHeld = recordedStatuses(MODULES_UNDER_TEST, [
      ['publisher', 'activated'],
      ['example', 'suspended'],
      ['bystander', 'activated'],
    ]);
    await runScheduler({ now: () => t0, moduleStatuses: exampleHeld });

    const unsubscribed = { ...subscriber, eventSubscriptions: [] };
    await runScheduler({
      now: () => t0,
      modules: [...MODULES, publisher, unsubscribed, bystander],
    });

    expect(await reviewList(occurredAt)).toEqual([
      expect.objectContaining({
        subscriber: 'example',
        state: 'failed',
        attempts: 1,
        lastErrorCode: 'NO_SUBSCRIPTION',
      }),
    ]);
  });

  // Characterization: the permission guard came with the list itself.
  it('refuses the list to anyone without the delivery reviewer permission', async () => {
    const response = await get('/api/deliveries');
    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe('FORBIDDEN');
  });
});

describe('a failed attempt that cannot be recorded stays with its delivery (BEH-012)', () => {
  /** Where the example Module's deliveries of the events of that time stand, as the review lists them. */
  const outcomes = async (occurredAt: string) =>
    (await reviewList(occurredAt)).map(({ state, attempts, lastErrorCode }) => ({
      state,
      attempts,
      lastErrorCode,
    }));
  /** The one entry the Operational Log is given for the example Module's delivery of the event. */
  const notRecorded = (eventId: string | undefined) => [
    [
      {
        level: 'error',
        code: 'DELIVERY_ATTEMPT_NOT_RECORDED',
        message: `${eventId} to example`,
        correlationId: 'correlation-0084',
      },
    ],
  ];

  it('still attempts the deliveries after it in the same run', async () => {
    const occurredAt = '2027-10-01T08:00:00.000Z';
    const t0 = Date.parse(occurredAt);
    await post('/api/modules/publisher/things', { thingId: 'F-6' }, { now: () => t0 });
    await post('/api/modules/publisher/things', { thingId: 'T-6' }, { now: () => t0 + 1_000 });
    await post('/api/modules/publisher/things', { thingId: 'T-7' }, { now: () => t0 + 2_000 });

    const logged = await runWithFailedAttemptsRefused('F-6', { now: () => t0 + 2_000 });

    // The first of the three did fail, and its failure was not saved: the review lists nothing.
    expect(logged).toHaveLength(1);
    expect(await outcomes(occurredAt)).toEqual([]);
    const delivered = await notes();
    expect(delivered).not.toContain('recorded F-6');
    expect(delivered).toEqual(expect.arrayContaining(['recorded T-6', 'recorded T-7']));
  });

  it('names the event and its subscriber in the Operational Log, and nothing of the payload', async () => {
    const occurredAt = '2027-10-02T08:00:00.000Z';
    const t0 = Date.parse(occurredAt);
    await post('/api/modules/publisher/things', { thingId: 'F-7' }, { now: () => t0 });

    const logged = await runWithFailedAttemptsRefused('F-7', {
      now: () => t0,
      newId: () => 'correlation-0084',
    });

    // The review lists it, and so tells its event ID, once a later attempt is recorded.
    await runScheduler({ now: () => t0 });
    const [recorded] = await reviewList(occurredAt);
    expect(logged).toEqual(notRecorded(recorded?.eventId));
  });

  // Characterization: once its failure no longer ends the run, the delivery is due as it was.
  it('leaves the delivery as last recorded, and a later run attempts it again', async () => {
    const occurredAt = '2027-10-03T08:00:00.000Z';
    const t0 = Date.parse(occurredAt);
    await post('/api/modules/publisher/things', { thingId: 'F-8' }, { now: () => t0 });

    await runWithFailedAttemptsRefused('F-8', { now: () => t0 });

    // Still pending, with no attempt counted: the review has nothing of it to list.
    expect(await outcomes(occurredAt)).toEqual([]);

    await runScheduler({ now: () => t0 });

    expect(await outcomes(occurredAt)).toEqual([
      { state: 'retrying', attempts: 1, lastErrorCode: 'EXAMPLE_UNAVAILABLE' },
    ]);
  });

  // Characterization: the count is only ever what a recorded attempt set it to.
  it('invents no attempt for a delivery that had one counted already', async () => {
    const occurredAt = '2027-10-05T08:00:00.000Z';
    const t0 = Date.parse(occurredAt);
    const aMinuteLater = () => t0 + 60_000;
    await post('/api/modules/publisher/things', { thingId: 'F-9' }, { now: () => t0 });
    await runScheduler({ now: () => t0 });
    const afterOne = [{ state: 'retrying', attempts: 1, lastErrorCode: 'EXAMPLE_UNAVAILABLE' }];
    expect(await outcomes(occurredAt)).toEqual(afterOne);

    const logged = await runWithFailedAttemptsRefused('F-9', { now: aMinuteLater });

    expect(logged).toHaveLength(1);
    expect(await outcomes(occurredAt)).toEqual(afterOne);

    await runScheduler({ now: aMinuteLater });

    expect(await outcomes(occurredAt)).toEqual([
      { state: 'retrying', attempts: 2, lastErrorCode: 'EXAMPLE_UNAVAILABLE' },
    ]);
  });

  // Characterization: giving up on a delivery is recorded by the same step as any failed attempt.
  it('does the same for a delivery whose subscriber no longer subscribes', async () => {
    const [first, second] = ['2027-10-04T08:00:00.000Z', '2027-10-04T08:00:01.000Z'];
    const now = () => Date.parse(second);
    await post(
      '/api/modules/publisher/things',
      { thingId: 'S-2' },
      { now: () => Date.parse(first) },
    );
    await post('/api/modules/publisher/things', { thingId: 'S-3' }, { now });
    const exampleHeld = recordedStatuses(MODULES_UNDER_TEST, [
      ['publisher', 'activated'],
      ['example', 'suspended'],
      ['bystander', 'activated'],
    ]);
    await runScheduler({ now, moduleStatuses: exampleHeld });
    const unsubscribed = {
      now,
      modules: [...MODULES, publisher, { ...subscriber, eventSubscriptions: [] }, bystander],
    };
    const gaveUp = [{ state: 'failed', attempts: 1, lastErrorCode: 'NO_SUBSCRIPTION' }];

    const logged = await runWithFailedAttemptsRefused('S-2', {
      ...unsubscribed,
      newId: () => 'correlation-0084',
    });

    expect(await outcomes(first)).toEqual([]);
    expect(await outcomes(second)).toEqual(gaveUp);

    await runScheduler(unsubscribed);

    expect(await outcomes(first)).toEqual(gaveUp);
    const [recorded] = await reviewList(first);
    expect(logged).toEqual(notRecorded(recorded?.eventId));
  });
});

describe('a Module that is not Activated receives nothing (BEH-008)', () => {
  it('holds its deliveries as pending, unknown status included, until it is Activated', async () => {
    const statuses = (example: string) =>
      recordedStatuses(MODULES_UNDER_TEST, [
        ['publisher', 'activated'],
        ['example', example],
        ['bystander', 'activated'],
      ]);
    await post('/api/modules/publisher/things', { thingId: 'H-1' });

    await runScheduler({ moduleStatuses: statuses('suspended') });
    await runScheduler({ moduleStatuses: statuses('no-such-status') });
    await runScheduler({
      moduleStatuses: { read: () => Promise.reject(new Error('status unreadable')) },
    });

    expect((await notes()).filter((note) => note.includes('H-1'))).toEqual([]);

    await runScheduler({ moduleStatuses: statuses('activated') });

    expect((await notes()).filter((note) => note.includes('H-1'))).toEqual(['recorded H-1']);
  });
  // Characterization: the dispatcher reads the same standing as the activation gate.
  it('holds the deliveries of a Module Awaiting Re-approval until the version it declares is approved (ADR-0040)', async () => {
    const approvedEarlier = recordedStatuses(
      [...MODULES, publisher, asDeclaredEarlier(subscriber), bystander],
      [
        ['publisher', 'activated'],
        ['example', 'activated'],
        ['bystander', 'activated'],
      ],
    );
    await post('/api/modules/publisher/things', { thingId: 'RA-1' });

    await runScheduler({ moduleStatuses: approvedEarlier });

    expect((await notes()).filter((note) => note.includes('RA-1'))).toEqual([]);

    await runScheduler();

    expect((await notes()).filter((note) => note.includes('RA-1'))).toEqual(['recorded RA-1']);
  });
});

describe('handling an event twice does no harm (BEH-013)', () => {
  it('writes the effect once when two dispatcher runs deliver the same event', async () => {
    const occurredAt = '2027-07-01T08:00:00.000Z';
    const t0 = Date.parse(occurredAt);
    await post('/api/modules/publisher/things', { thingId: 'I-1' }, { now: () => t0 });
    gates.set('I-1', barrier(2));

    await Promise.all([runScheduler({ now: () => t0 }), runScheduler({ now: () => t0 })]);

    expect((await notes()).filter((note) => note.includes('I-1'))).toEqual(['recorded I-1']);
    expect(await reviewList(occurredAt)).toEqual([]);
  });

  it('keeps a delivery delivered when an overlapping run fails on it afterwards', async () => {
    const occurredAt = '2027-07-02T08:00:00.000Z';
    const t0 = Date.parse(occurredAt);
    await post('/api/modules/publisher/things', { thingId: 'I-2' }, { now: () => t0 });
    gates.set('I-2', secondFailsAfterFirstLands('I-2'));

    await Promise.all([runScheduler({ now: () => t0 }), runScheduler({ now: () => t0 })]);
    await runScheduler({ now: () => t0 + 60 * 60_000 });

    expect((await notes()).filter((note) => note.includes('I-2'))).toEqual(['recorded I-2']);
    expect(await reviewList(occurredAt)).toEqual([]);
  });
});

describe("a handler reaches its own Module's tables alone (ADR-0014)", () => {
  it('reads its own table, and its change lands once however often the event comes', async () => {
    const occurredAt = '2027-09-01T08:00:00.000Z';
    const t0 = Date.parse(occurredAt);
    await post('/api/modules/publisher/things', { thingId: 'P-1' }, { now: () => t0 });
    await runScheduler({ now: () => t0 });
    await post('/api/modules/publisher/things', { thingId: 'P-2' }, { now: () => t0 });
    const gate = barrier(2);
    handledAs.set('P-2', async (_event, { read }) => {
      const [earlier] = await read<{ text: string }>({
        sql: 'SELECT text FROM example_note WHERE text = ?',
        binds: ['recorded P-1'],
      });
      await gate();
      return [
        {
          sql: 'INSERT INTO example_note (note_id, text) VALUES (?, ?)',
          binds: [crypto.randomUUID(), `P-2 after ${String(earlier?.text)}`],
        },
      ];
    });

    await Promise.all([runScheduler({ now: () => t0 }), runScheduler({ now: () => t0 })]);
    await runScheduler({ now: () => t0 + 60 * 60_000 });

    expect((await notes()).filter((note) => note.includes('P-2'))).toEqual([
      'P-2 after recorded P-1',
    ]);
    expect(await reviewList(occurredAt)).toEqual([]);
  });

  /** How the example Module's delivery of a thing ends when it is handled this way. */
  let things = 0;
  async function handled(thingId: string, handler: EventHandler) {
    // Each thing at a minute of its own, so the review lists this delivery alone.
    things += 1;
    const occurredAt = new Date(
      Date.parse('2027-09-02T08:00:00.000Z') + things * 60_000,
    ).toISOString();
    const now = () => Date.parse(occurredAt);
    await post('/api/modules/publisher/things', { thingId }, { now });
    handledAs.set(thingId, handler);
    await runScheduler({ now });
    return {
      deliveries: (await reviewList(occurredAt)).map(({ state, attempts, lastErrorCode }) => ({
        state,
        attempts,
        lastErrorCode,
      })),
      notes: (await notes()).filter((note) => note.includes(thingId)),
    };
  }
  const refusedWith = (lastErrorCode: string) => ({
    deliveries: [{ state: 'retrying', attempts: 1, lastErrorCode }],
    notes: [],
  });
  const noteOf = (text: string) => ({
    sql: 'INSERT INTO example_note (note_id, text) VALUES (?, ?)',
    binds: [crypto.randomUUID(), text],
  });

  it.each([
    ["another Module's table", 'W-1', "INSERT INTO bystander_seen (thing_id) VALUES ('W-1-x')"],
    ['a platform table', 'W-2', "UPDATE platform_outbox_event SET payload = '{}'"],
    [
      "another Module's table read on the way, quoted and in capitals",
      'W-3',
      `INSERT INTO example_note (note_id, text) SELECT 'W-3', thing_id FROM "BYSTANDER_SEEN"`,
    ],
    ['a table whose name is more than one word', 'W-5', 'DELETE FROM "bystander-odd"'],
    [
      'a table under its prefix that its manifest does not declare',
      'W-4',
      'DELETE FROM example_stray',
    ],
  ])('refuses a change to %s, and applies nothing of the attempt', async (_label, thingId, sql) => {
    expect(
      await handled(thingId, async () => [noteOf(`${thingId} beside it`), { sql, binds: [] }]),
    ).toEqual(refusedWith('FOREIGN_TABLE'));

    expect(await seenByBystander()).not.toContain('W-1-x');
  });

  // Characterization: a read is prepared as a change is, so the same check refuses it.
  it.each([
    ["another Module's table", 'R-1', 'SELECT thing_id FROM bystander_seen'],
    ['a platform table', 'R-2', 'SELECT text FROM example_note, main.[platform_user_account]'],
    ['the list of every table', 'R-3', 'SELECT name FROM sqlite_master'],
  ])('refuses a read of %s, and applies nothing of the attempt', async (_label, thingId, sql) => {
    expect(
      await handled(thingId, async (_event, { read }) => {
        const rows = await read({ sql, binds: [] });
        return [noteOf(`${thingId} read ${rows.length}`)];
      }),
    ).toEqual(refusedWith('FOREIGN_TABLE'));
  });

  it('fails the attempt though the handler caught the refusal and went on', async () => {
    expect(
      await handled('Q-1', async (_event, { read }) => {
        const seen = await read({ sql: 'SELECT thing_id FROM bystander_seen', binds: [] }).catch(
          () => [],
        );
        return [noteOf(`Q-1 went on with ${seen.length}`)];
      }),
    ).toEqual(refusedWith('FOREIGN_TABLE'));
  });

  // Characterization: a change behind a common table is a change of rows like any other.
  it('applies a change that stands behind a common table', async () => {
    expect(
      await handled('C-5', async () => [
        {
          sql: `WITH n AS (SELECT ? AS text)
                INSERT INTO example_note (note_id, text) SELECT ?, text FROM n`,
          binds: ['C-5 behind a common table', crypto.randomUUID()],
        },
      ]),
    ).toEqual({ deliveries: [], notes: ['C-5 behind a common table'] });
  });

  it('refuses a read behind a common table as an effect', async () => {
    expect(
      await handled('C-4', async () => [
        noteOf('C-4 beside it'),
        { sql: 'WITH n AS (SELECT text FROM example_note) SELECT text FROM n', binds: [] },
      ]),
    ).toEqual(refusedWith('NOT_A_CHANGE'));
  });

  it.each([
    [
      'a write',
      'N-1',
      "INSERT INTO example_note (note_id, text) VALUES ('N-1', 'N-1') RETURNING *",
    ],
    [
      'a write behind a common table',
      'N-2',
      "WITH n AS (SELECT 'N-2' AS t) INSERT INTO example_note SELECT t, t FROM n RETURNING *",
    ],
    [
      'a second statement',
      'N-3',
      "SELECT 1; INSERT INTO example_note (note_id, text) VALUES ('N-3', 'N-3')",
    ],
  ])('refuses %s where a handler may only read', async (_label, thingId, sql) => {
    expect(
      await handled(thingId, async (_event, { read }) => {
        await read({ sql, binds: [] });
        return [];
      }),
    ).toEqual(refusedWith('NOT_A_READ'));
  });

  it.each([
    ['a change of the schema', 'C-1', 'ALTER TABLE example_note ADD COLUMN stray TEXT'],
    ['a new table', 'C-2', 'CREATE TABLE example_new (id TEXT)'],
    [
      'a second statement',
      'C-3',
      "DELETE FROM example_note WHERE text = ''; DROP TABLE example_note",
    ],
  ])('refuses %s as an effect', async (_label, thingId, sql) => {
    expect(
      await handled(thingId, async () => [noteOf(`${thingId} beside it`), { sql, binds: [] }]),
    ).toEqual(refusedWith('NOT_A_CHANGE'));
  });
});

describe('the scheduler port', () => {
  it("is the deployed Worker's cron entry, which runs the dispatcher", async () => {
    await expect(
      worker.scheduled?.(createScheduledController(), env, createExecutionContext()),
    ).resolves.toBeUndefined();
    expect(worker.scheduled).toBeTypeOf('function');
  });
});
