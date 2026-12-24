import { moduleIdSchema } from '@shared/schemas/modules';
import { env } from 'cloudflare:workers';
import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { Hono } from 'hono';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp, type AppDependencies, type AppEnv } from './app';
import { MODULES } from './modules';
import { registryModule } from './modules/registry/manifest';
import { registryContractOf } from './modules/registry/public-contract';
import type { ModulePermissions } from './platform/authorization/authorization';
import { requirePermission } from './platform/authorization/require-permission';
import type { BackendModuleManifest } from './platform/modules/manifest';
import { commitChange } from './platform/transactions';
import { createScheduledHandler } from './scheduled';
import { moveToServiceUnit, seedAccount } from './test/accounts';
import { exampleModule } from './test/example-module';
import { activateModule, recordedStatuses } from './test/modules';
import {
  mergeAway,
  named,
  recordedIdOf,
  recordStatus,
  registeringAnyway,
  startDisposition,
} from './test/registry';

/**
 * Work Items and Data Quality Review (#55; Spec #4 stories 5–16, 18–22, 41–46, 51),
 * through the Worker HTTP API against Local D1. Synthetic Data only (ADR-0018): every
 * name, code and position is made up; positions fall in the synthetic boundaries of
 * vitest.worker.config.ts.
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const QUEUE = `${REGISTRY}/work-queues/data-quality`;
const NOW = Date.parse('2026-12-14T03:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000055a1';
const DHO_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000055a2';
const UNIT_A_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000055a3';
const AUDITOR_ID = '0b9f6a2e-0000-4000-8000-0000000055a4';

const MOVING_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000055a5';

const as = (subject: string, session = 'session-1') => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': session,
});
const ADMIN = as('dq-admin');
const DHO = as('dq-dho');
const UNIT_A = as('dq-unit-a');
const MOVING = as('dq-moving');

const UNIT_A_ID = 'SU-T55-A';
const UNIT_B_ID = 'SU-T55-B';
/** Their configured boundaries are the squares from 0°E to 0.1°E and 0.1°E to 0.2°E. */
const WEST = '990170';
const EAST = '990171';
const WEST_VILLAGE = '99017001';
const OTHER_WEST_VILLAGE = '99017002';
const EAST_VILLAGE = '99017101';
const IN_WEST = { latitude: 0.05, longitude: 0.05 };
const IN_EAST = { latitude: 0.05, longitude: 0.15 };
const MISMATCH = 'village_location_mismatch';

const at = (now: number): AppDependencies => ({ now: () => now });

function send(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  dependencies: AppDependencies = at(NOW),
) {
  return createApp(dependencies).request(
    url,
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
    env,
  );
}

function read(
  url: string,
  headers: Record<string, string>,
  dependencies: AppDependencies = at(NOW),
) {
  return createApp(dependencies).request(url, { headers }, env);
}

async function bodyOf<T>(response: Response | Promise<Response>, status = 200): Promise<T> {
  const answered = await response;
  expect(answered.status).toBe(status);
  return (await answered.json()) as T;
}

const codeOf = async (response: Response) => ({
  status: response.status,
  code: ((await response.json()) as { error: { code: string } }).error.code,
});

/** A registration by the office, at a house whose pin falls in the east unless said otherwise. */
const registration = (
  fullName: string,
  {
    houseNumber = '1',
    villageCode = WEST_VILLAGE,
    location = { state: 'unverified', ...IN_EAST } as unknown,
    dwelling = undefined as unknown,
    unit = UNIT_A_ID as string | null,
  } = {},
) => ({
  ...named(fullName),
  sex: 'female',
  dateOfBirth: { precision: 'year', year: 1946 },
  dwelling: dwelling ?? { houseNumber, villageCode, location },
  nationalId: { answer: 'reason', reason: 'no_card' },
  adl: { totalScore: 5, carriedOutOn: '2026-12-01' },
  responsibleUnit: unit === null ? { kind: 'unassigned' } : { kind: 'unit', serviceUnitId: unit },
});

async function register(
  fullName: string,
  options?: Parameters<typeof registration>[1],
  now = NOW,
): Promise<string> {
  const { handle } = await bodyOf<{ handle: string }>(
    registeringAnyway(
      (body) => send(`${REGISTRY}/people`, DHO, body, at(now)),
      registration(fullName, options),
    ),
    201,
  );
  return handle;
}

interface ListedItem {
  handle: string;
  ownerModuleId: string;
  itemType: string;
  subject: {
    kind: 'person' | 'dwelling';
    houseNumber: string | null;
    village: { code: string; villageNumber: number; name: string } | null;
    subdistrict: { code: string; name: string } | null;
    firstPerson: string | null;
    othersCount: number;
  };
  state: string;
  openedAt: string;
  waitedDays: number;
}

/** Every item of the queue, all its pages read: how many the tests before left open never matters. */
async function items(query = '', now = NOW) {
  const all: ListedItem[] = [];
  for (let page = 1; ; page += 1) {
    const url = `${QUEUE}${query === '' ? '?' : `${query}&`}page=${page}`;
    const answer = await bodyOf<{ items: ListedItem[]; hasMore: boolean }>(read(url, DHO, at(now)));
    all.push(...answer.items);
    if (!answer.hasMore) return all;
  }
}

/** The item about the house where this is the first person living there, by name. */
async function itemOf(fullName: string, query = '') {
  const item = (await items(query)).find((row) => row.subject.firstPerson === fullName);
  expect(item).toBeDefined();
  return item!;
}

beforeAll(async () => {
  for (const [userId, subject, roles, permissionSets] of [
    [ADMIN_ID, 'dq-admin', [{ role: 'system_administrator' }], []],
    [DHO_STAFF_ID, 'dq-dho', [{ role: 'district_health_office_staff' }], []],
    [UNIT_A_STAFF_ID, 'dq-unit-a', [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }], []],
    [MOVING_STAFF_ID, 'dq-moving', [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }], []],
    [AUDITOR_ID, 'dq-auditor', [], ['audit_viewer']],
  ] as const) {
    await seedAccount(env.DB, {
      userId,
      displayName: `เจ้าหน้าที่ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [...roles],
      permissionSets: [...permissionSets],
    });
  }
  await activateModule(
    env.DB,
    registryModule.moduleId,
    registryModule.processingDeclaration.version,
    ADMIN_ID,
  );
  const masterData = `${REGISTRY}/master-data`;
  for (const [path, body] of [
    ['/subdistricts', { code: WEST, name: 'ตำบลตะวันตก' }],
    ['/subdistricts', { code: EAST, name: 'ตำบลตะวันออก' }],
    ['/villages', { subdistrictCode: WEST, villageNumber: 1, name: 'บ้านทบทวนหนึ่ง' }],
    ['/villages', { subdistrictCode: WEST, villageNumber: 2, name: 'บ้านทบทวนสอง' }],
    ['/villages', { subdistrictCode: EAST, villageNumber: 1, name: 'บ้านทบทวนตะวันออก' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_A_ID, name: 'รพ.สต.ทบทวนเอ', kind: 'health_promoting_hospital' },
    ],
    [
      '/service-units',
      { serviceUnitId: UNIT_B_ID, name: 'รพ.สต.ทบทวนบี', kind: 'health_promoting_hospital' },
    ],
  ] as const) {
    expect((await send(`${masterData}${path}`, ADMIN, body)).status).toBe(201);
  }
});

describe('the Data Quality Review queue (Spec #4 stories 5, 22, 41)', () => {
  it('lists a house whose village does not match its location, with who lives there, where, and how long it has waited', async () => {
    await register('นางสมมติ ก.คนแรก', { houseNumber: '10' });
    const house = (await personPage('นางสมมติ ก.คนแรก')).dwelling.handle;
    await register('นางสมมติ ข.คนที่สอง', { dwelling: { handle: house } });

    const item = (await items('', NOW + 5 * DAY)).find(
      (row) => row.subject.firstPerson === 'นางสมมติ ก.คนแรก',
    );

    expect(item).toEqual({
      handle: expect.any(String),
      ownerModuleId: 'registry',
      itemType: MISMATCH,
      subject: {
        kind: 'dwelling',
        houseNumber: '10',
        village: { code: WEST_VILLAGE, villageNumber: 1, name: 'บ้านทบทวนหนึ่ง' },
        subdistrict: { code: WEST, name: 'ตำบลตะวันตก' },
        firstPerson: 'นางสมมติ ก.คนแรก',
        othersCount: 1,
      },
      state: 'open',
      openedAt: new Date(NOW).toISOString(),
      waitedDays: 5,
      decided: null,
    });
  });

  it.each([
    ['Service Unit Staff', UNIT_A],
    ['a System Administrator', ADMIN],
  ])('is refused to %s', async (_, headers) => {
    expect(await codeOf(await read(QUEUE, headers))).toEqual({ status: 403, code: 'FORBIDDEN' });
  });
});

interface PersonPage {
  fullName: string;
  openItems: { kind: string; itemType?: string; handle?: string | null }[];
  dwelling: { handle: string; dataQualityReviews: string[]; village: { code: string } };
}

/** The handle each name was listed under, so a test can open a person page by name. */
async function personPage(fullName: string, headers: Record<string, string> = DHO) {
  const { people } = await bodyOf<{ people: { handle: string; fullName: string }[] }>(
    read(`${REGISTRY}/people`, headers),
  );
  const handle = people.find((person) => person.fullName === fullName)?.handle;
  return (await bodyOf<{ person: PersonPage }>(read(`${REGISTRY}/people/${handle}`, headers)))
    .person;
}

interface ItemView {
  item: {
    ownerModuleId: string;
    itemType: string;
    origin: string;
    state: string;
    opened: { at: string; by: string | null };
    waitedDays: number;
    resolution: {
      outcome: string;
      reason: string;
      decided: { at: string; by: string | null };
      operation: string | null;
    } | null;
  };
  version: number | null;
  subject: { kind: string; handle: string | null };
  conflict: unknown;
  people: { handle: string; fullName: string }[];
}

const view = (handle: string, headers = DHO, now = NOW) =>
  bodyOf<ItemView>(read(`${QUEUE}/${handle}`, headers, at(now)));

const BY_DHO = 'เจ้าหน้าที่ dq-dho';
const REASON = 'โทรถามหน่วยแล้ว บ้านอยู่ติดเขตตำบลจริง';

/** Confirms an item as it stands, for the values its view showed. */
async function confirm(
  handle: string,
  body: Record<string, unknown> = {},
  headers = DHO,
  dependencies = at(NOW),
) {
  const { version } = await view(handle);
  return send(
    `${QUEUE}/${handle}/confirmation`,
    headers,
    { reason: REASON, version, ...body },
    dependencies,
  );
}

describe('confirming a record as it stands (Spec #4 stories 10–12, 43)', () => {
  it('resolves the item with its outcome, reason, decider and time, and takes it off the open list', async () => {
    await register('นางสมมติ ยืนยันหนึ่ง', { houseNumber: '20' });
    const { handle } = await itemOf('นางสมมติ ยืนยันหนึ่ง');

    expect((await confirm(handle, {}, DHO, at(NOW + DAY))).status).toBe(200);

    expect((await view(handle)).item).toMatchObject({
      state: 'resolved',
      resolution: {
        outcome: 'confirmed',
        reason: REASON,
        decided: { at: new Date(NOW + DAY).toISOString(), by: BY_DHO },
        operation: null,
      },
    });
    const open = await items();
    expect(open.map((row) => row.subject.firstPerson)).not.toContain('นางสมมติ ยืนยันหนึ่ง');
    expect(await itemOf('นางสมมติ ยืนยันหนึ่ง', '?state=resolved')).toMatchObject({
      state: 'resolved',
      decided: { outcome: 'confirmed', at: new Date(NOW + DAY).toISOString() },
    });
  });
});

interface Place {
  page: number;
  index: number;
  listed: boolean;
}

describe("an item's place in the queue, so the next one can follow it (Spec #4 story 9)", () => {
  const placeOf = (handle: string, query = '', headers = DHO) =>
    bodyOf<Place>(read(`${QUEUE}/${handle}/place${query}`, headers));
  /** Who stands at a place, read from the list itself. */
  const whoIsAt = async ({ page, index }: Place, query = '?') => {
    const list = await bodyOf<{ items: ListedItem[] }>(read(`${QUEUE}${query}&page=${page}`, DHO));
    return list.items[index]?.subject.firstPerson;
  };

  it.each([
    ['longest waiting first', '?sort=longest_waiting', 'นางสมมติ ลำดับสาม'],
    ['newest first', '?sort=newest', 'นางสมมติ ลำดับหนึ่ง'],
  ])('finds the item itself, then the one that followed it once decided, %s', async (...row) => {
    const [, query, follower] = row;
    const names = ['นางสมมติ ลำดับหนึ่ง', 'นางสมมติ ลำดับสอง', 'นางสมมติ ลำดับสาม'];
    const run = query.includes('newest') ? 2 : 1;
    for (const [i, name] of names.entries()) {
      await register(
        `${name} ${run}`,
        { houseNumber: `2${i}/${run}` },
        NOW + (run * 10 + i) * 1000,
      );
    }
    const { handle } = await itemOf(`${names[1]} ${run}`);

    const place = await placeOf(handle, query);
    expect(place.listed).toBe(true);
    expect(await whoIsAt(place, query)).toBe(`${names[1]} ${run}`);

    expect((await confirm(handle)).status).toBe(200);
    const after = await placeOf(handle, query);
    expect(after.listed).toBe(false);
    expect(await whoIsAt(after, query)).toBe(`${follower} ${run}`);
  });

  it('counts only what the filters show', async () => {
    const village = OTHER_WEST_VILLAGE;
    await register('นางสมมติ อยู่หมู่สอง', { houseNumber: '29', villageCode: village });
    const { handle } = await itemOf('นางสมมติ อยู่หมู่สอง');

    const query = `?village=${village}`;
    expect(await whoIsAt(await placeOf(handle, query), query)).toBe('นางสมมติ อยู่หมู่สอง');
    expect((await placeOf(handle, `?village=${EAST_VILLAGE}`)).listed).toBe(false);
  });

  it("is refused to a unit, and answers another session's handle as no such item", async () => {
    await register('นางสมมติ ถามลำดับ', { houseNumber: '28' });
    const { handle } = await itemOf('นางสมมติ ถามลำดับ');

    expect(await codeOf(await read(`${QUEUE}/${handle}/place`, UNIT_A))).toEqual({
      status: 403,
      code: 'FORBIDDEN',
    });
    expect(await codeOf(await read(`${QUEUE}/${handle}/place`, as('dq-dho', 'session-2')))).toEqual(
      { status: 404, code: 'ITEM_NOT_FOUND' },
    );
  });
});

const AUDITOR = as('dq-auditor');

interface Entry {
  action: string;
  actorId: string;
  outcome: string;
  targetReference: string | null;
  reason: string | null;
}

async function auditEntries(action: string): Promise<Entry[]> {
  const { entries } = await bodyOf<{ entries: Entry[] }>(
    send(`${BASE}/api/audit/search`, AUDITOR, { filters: { moduleId: 'registry', action } }),
  );
  return entries;
}

const DECIDE = 'queue.decide-item';

/** Registers someone at a house of their own in question, and gives the item raised. */
async function raised(fullName: string, options?: Parameters<typeof registration>[1]) {
  await register(fullName, options);
  return (await itemOf(fullName)).handle;
}

const unavailableAudit: AppDependencies = {
  ...at(NOW),
  auditSink: {
    statementFor: (db) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
  },
};

// Characterization: the race, the changed record, the audit failure, the roles and the
// session were settled by the confirmation statement and the platform's own checks above.
describe('a decision that is refused changes nothing (Spec #4 stories 10, 17, 18, 120–123)', () => {
  it('is refused without a reason, and the refusal is audited', async () => {
    const handle = await raised('นางสมมติ ไม่มีเหตุผล');

    expect(await codeOf(await confirm(handle, { reason: '   ' }))).toEqual({
      status: 422,
      code: 'REASON_REQUIRED',
    });

    expect((await view(handle)).item.state).toBe('open');
    expect(await auditEntries(DECIDE)).toContainEqual(
      expect.objectContaining({
        outcome: 'refused',
        reason: 'REASON_REQUIRED',
        targetReference: expect.any(String),
      }),
    );
  });

  it('is refused when a colleague decided first, and the first decision stands', async () => {
    const handle = await raised('นางสมมติ ตัดสินซ้ำ');
    expect((await confirm(handle)).status).toBe(200);

    expect(await codeOf(await confirm(handle, { reason: 'เหตุผลที่สอง' }))).toEqual({
      status: 409,
      code: 'ITEM_ALREADY_DECIDED',
    });

    expect((await view(handle)).item.resolution?.reason).toBe(REASON);
  });

  it('lets one of two decisions made at once through', async () => {
    const handle = await raised('นางสมมติ ตัดสินพร้อมกัน');

    const statuses = (await Promise.all([confirm(handle), confirm(handle)])).map((r) => r.status);

    expect(statuses.sort()).toEqual([200, 409]);
  });

  it('is refused when the record changed since it was shown', async () => {
    const handle = await raised('นางสมมติ เปลี่ยนระหว่างดู', { houseNumber: '31' });
    const shown = await view(handle);
    await correct(shown.subject.handle!, { houseNumber: '31/1' });

    expect(await codeOf(await confirm(handle, { version: shown.version }))).toEqual({
      status: 409,
      code: 'VALUES_CHANGED',
    });
    expect((await view(handle)).item.state).toBe('open');
  });

  it('is refused whole when the Audit Log cannot be written', async () => {
    const handle = await raised('นางสมมติ บันทึกล่ม');

    const response = await confirm(handle, {}, DHO, unavailableAudit);

    expect(response.status).toBe(503);
    expect((await view(handle)).item.state).toBe('open');
  });

  it.each([
    ['Service Unit Staff', UNIT_A],
    ['a System Administrator', ADMIN],
  ])('is refused to %s, who can neither read nor decide an item', async (_, headers) => {
    const handle = await raised(`นางสมมติ ห้าม ${headers['X-Test-Identity']}`);

    expect((await codeOf(await read(`${QUEUE}/${handle}`, headers))).status).toBe(403);
    expect((await codeOf(await confirm(handle, {}, headers))).status).toBe(403);
    expect((await view(handle)).item.state).toBe('open');
  });

  it("answers another session's handle as no such item", async () => {
    const handle = await raised('นางสมมติ เซสชันอื่น');

    const response = await read(`${QUEUE}/${handle}`, as('dq-dho', 'session-2'));

    expect(await codeOf(response)).toEqual({ status: 404, code: 'ITEM_NOT_FOUND' });
  });
});

describe('a decision is recorded and announced (ADR-0013, ADR-0029)', () => {
  it('names the actor, the item by reference and the reason in the Audit Log, and no value', async () => {
    const handle = await raised('นางสมมติ บันทึกตรวจสอบ');
    const reason = 'เหตุผลเฉพาะของการทบทวนนี้';

    await confirm(handle, { reason });

    const entry = (await auditEntries(DECIDE)).find((e) => e.reason === reason);
    expect(entry).toMatchObject({
      actorId: DHO_STAFF_ID,
      outcome: 'granted',
      targetReference: expect.any(String),
    });
    expect(JSON.stringify(entry)).not.toContain('บันทึกตรวจสอบ');
    expect(JSON.stringify(entry)).not.toContain(WEST_VILLAGE);
  });

  it('tells subscribing Modules whose item was decided and how, once, and nothing more', async () => {
    const handle = await raised('นางสมมติ ประกาศผล');
    await confirm(handle);
    await confirm(handle);

    const itemId = (await auditEntries(DECIDE)).find(
      (e) => e.outcome === 'granted',
    )!.targetReference;

    expect((await heardEvents()).filter((event) => event.startsWith(itemId!))).toEqual([
      `${itemId} v1 ${JSON.stringify({ ownerModuleId: 'registry', itemType: MISMATCH, outcome: 'confirmed' })}`,
    ]);
  });
});

/** A Dwelling Correction as the page sends it: for the residents it read just before. */
async function correct(
  dwelling: string,
  change: Record<string, unknown>,
  headers = DHO,
  dependencies = at(NOW),
) {
  const shown = (
    await bodyOf<{
      dwelling: { houseNumber: string; village: { code: string }; residentsSeen: string };
    }>(read(`${REGISTRY}/dwellings/${dwelling}`, headers))
  ).dwelling;
  return send(
    `${REGISTRY}/dwellings/${dwelling}/correction`,
    headers,
    {
      houseNumber: shown.houseNumber,
      villageCode: shown.village.code,
      residentsSeen: shown.residentsSeen,
      ...change,
    },
    dependencies,
  );
}

/** A test-only Module that notes every item it hears was decided (OI-40). */
const listener: BackendModuleManifest = {
  ...exampleModule,
  moduleId: moduleIdSchema.parse('decision-listener'),
  ownedTables: { prefix: 'decision_listener_', tables: ['decision_listener_heard'] },
  permissions: { namespace: 'decision-listener', actions: [] },
  routes: new Hono<AppEnv>().get('/heard', async (c) => {
    const { results } = await c.env.DB.prepare('SELECT heard FROM decision_listener_heard').all<{
      heard: string;
    }>();
    return c.json({ heard: results.map((row) => row.heard) });
  }),
  eventSubscriptions: [
    {
      eventType: 'registry.data-quality-item-resolved',
      handle: async (event) => [
        {
          sql: 'INSERT INTO decision_listener_heard (heard) VALUES (?)',
          binds: [
            `${event.aggregateId} v${event.aggregateVersion} ${JSON.stringify(event.payload)}`,
          ],
        },
      ],
    },
  ],
};

const withListener: AppDependencies = {
  ...at(NOW),
  modules: [...MODULES, listener],
  moduleStatuses: recordedStatuses(
    [...MODULES, listener],
    [
      ['registry', 'activated'],
      ['decision-listener', 'activated'],
    ],
  ),
};

/** Delivers what waits in the outbox, then what the listener heard. */
async function heardEvents() {
  await env.DB.prepare(
    'CREATE TABLE IF NOT EXISTS decision_listener_heard (heard TEXT PRIMARY KEY)',
  ).run();
  // A run delivers a batch; how many events the tests before left waiting never matters.
  for (let run = 0; run < 4; run += 1) {
    await createScheduledHandler(withListener)(
      createScheduledController(),
      env,
      createExecutionContext(),
    );
  }
  return (
    await bodyOf<{ heard: string[] }>(
      read(`${BASE}/api/modules/decision-listener/heard`, DHO, withListener),
    )
  ).heard;
}

describe('the resolution view (Spec #4 stories 8, 41, 45, 51)', () => {
  it('shows the village and where the location falls side by side, each with who recorded it and when, choosing neither, and everyone it is about as they stand now', async () => {
    await register('นางสมมติ ดูเทียบ', { houseNumber: '40' });
    const { handle } = await itemOf('นางสมมติ ดูเทียบ');

    const shown = await view(handle, DHO, NOW + 2 * DAY);

    const recorded = { at: new Date(NOW).toISOString(), by: BY_DHO };
    const side = {
      address: {
        houseNumber: '40',
        village: { code: WEST_VILLAGE, villageNumber: 1, name: 'บ้านทบทวนหนึ่ง' },
        subdistrict: { code: WEST, name: 'ตำบลตะวันตก' },
        source: 'registration',
        recorded,
        sourceRecord: null,
      },
      location: {
        state: 'unverified',
        accuracyMeters: null,
        position: IN_EAST,
        locatedIn: { code: EAST, name: 'ตำบลตะวันออก' },
        source: 'registration',
        recorded,
        sourceRecord: null,
      },
      conflicts: true,
    };
    expect(shown).toEqual({
      item: {
        ownerModuleId: 'registry',
        itemType: MISMATCH,
        origin: 'automatic_check',
        state: 'open',
        opened: recorded,
        waitedDays: 2,
        resolution: null,
      },
      version: 1,
      subject: { kind: 'dwelling', handle: expect.any(String) },
      conflict: {
        kind: 'village_location',
        raised: side,
        current: side,
        changedSinceRaised: false,
      },
      people: [
        {
          handle: expect.any(String),
          fullName: 'นางสมมติ ดูเทียบ',
          age: { years: 80, basis: 'year' },
          responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_A_ID, name: 'รพ.สต.ทบทวนเอ' },
          registrationStatus: 'active',
          vitalStatus: 'alive',
        },
      ],
    });
  });

  it('keeps what it was raised on beside what the record says now, with each value under whoever recorded it', async () => {
    const handle = await raised('นางสมมติ แก้จากหน้าบุคคล', { houseNumber: '41' });
    const { subject } = await view(handle);

    // A unit puts the village right from the person page: the item is not decided by it.
    await correct(subject.handle!, { villageCode: EAST_VILLAGE }, DHO, at(NOW + DAY));

    const { item, conflict } = await view(handle);
    expect(item.state).toBe('open');
    expect(conflict).toMatchObject({
      changedSinceRaised: true,
      raised: { address: { village: { code: WEST_VILLAGE } }, conflicts: true },
      current: {
        address: {
          village: { code: EAST_VILLAGE },
          source: 'dwelling_correction',
          recorded: { at: new Date(NOW + DAY).toISOString() },
        },
        location: { source: 'registration', recorded: { at: new Date(NOW).toISOString() } },
        conflicts: false,
      },
    });
  });
});

describe('a Dwelling Correction that resolves the item (Spec #4 story 42)', () => {
  it('saves the correction and the decision together, the item recording which operation resolved it', async () => {
    const handle = await raised('นางสมมติ แก้จากคิว', { houseNumber: '50' });
    const { subject } = await view(handle);

    const response = await correct(subject.handle!, {
      villageCode: EAST_VILLAGE,
      resolves: { item: handle, version: 1, reason: 'ที่อยู่เดิมพิมพ์ผิดตำบล' },
    });

    expect(response.status).toBe(200);
    const { item, conflict } = await view(handle);
    expect(item).toMatchObject({
      state: 'resolved',
      resolution: {
        outcome: 'corrected',
        reason: 'ที่อยู่เดิมพิมพ์ผิดตำบล',
        decided: { by: BY_DHO },
        operation: 'dwelling.correct',
      },
    });
    expect(conflict).toMatchObject({ current: { address: { village: { code: EAST_VILLAGE } } } });
  });
});

const openCountOf = async (fullName: string) =>
  (await items()).filter((row) => row.subject.firstPerson === fullName).length;

describe('when the same house is checked again (Spec #4 stories 42, 44; #138)', () => {
  it('closes the item and opens a new one when the values corrected from the queue still do not match', async () => {
    const handle = await raised('นางสมมติ ยังไม่ตรง', { houseNumber: '60' });
    const { subject } = await view(handle);

    await correct(subject.handle!, {
      villageCode: OTHER_WEST_VILLAGE,
      resolves: { item: handle, version: 1, reason: 'หมู่บ้านที่ถูกคือหมู่ 2' },
    });

    expect((await view(handle)).item.state).toBe('resolved');
    const next = await itemOf('นางสมมติ ยังไม่ตรง');
    expect(next.handle).not.toBe(handle);
    expect((await view(next.handle)).conflict).toMatchObject({
      raised: { address: { village: { code: OTHER_WEST_VILLAGE } } },
    });
  });

  it('says in its answer whether the house is back in the queue', async () => {
    const handle = await raised('นางสมมติ บอกว่ากลับมา', { houseNumber: '65' });
    const { subject } = await view(handle);
    const resolves = { item: handle, version: 1, reason: 'ตรวจแล้ว' };

    const still = await correct(subject.handle!, { villageCode: OTHER_WEST_VILLAGE, resolves });
    expect(await bodyOf(still)).toEqual({ corrected: true, raisedAgain: true });

    const { handle: again } = await itemOf('นางสมมติ บอกว่ากลับมา');
    const settled = await correct(subject.handle!, {
      villageCode: EAST_VILLAGE,
      resolves: { ...resolves, item: again, version: 2 },
    });
    expect(await bodyOf(settled)).toEqual({ corrected: true, raisedAgain: false });
  });

  it('does not say so when the values it went back to were confirmed before', async () => {
    const handle = await raised('นางสมมติ กลับค่าเดิม', { houseNumber: '66' });
    const { subject } = await view(handle);
    await confirm(handle);
    await correct(subject.handle!, { villageCode: OTHER_WEST_VILLAGE });

    const { handle: again } = await itemOf('นางสมมติ กลับค่าเดิม');
    const back = await correct(subject.handle!, {
      villageCode: WEST_VILLAGE,
      resolves: { item: again, version: 2, reason: 'หมู่เดิมถูกแล้ว' },
    });
    expect(await bodyOf(back)).toEqual({ corrected: true, raisedAgain: false });
    expect(await openCountOf('นางสมมติ กลับค่าเดิม')).toBe(0);
  });

  it('raises no second item while one is open, whatever is corrected from the person page', async () => {
    const handle = await raised('นางสมมติ ไม่ซ้ำ', { houseNumber: '61' });
    const { subject } = await view(handle);

    await correct(subject.handle!, { villageCode: OTHER_WEST_VILLAGE });

    expect(await openCountOf('นางสมมติ ไม่ซ้ำ')).toBe(1);
  });

  it('does not raise a confirmed item again while the village and location are unchanged', async () => {
    const handle = await raised('นางสมมติ ยืนยันแล้ว', { houseNumber: '62' });
    const { subject } = await view(handle);
    await confirm(handle);

    await correct(subject.handle!, { houseNumber: '62/1' });

    expect(await openCountOf('นางสมมติ ยืนยันแล้ว')).toBe(0);
  });

  it('raises it again once either of them changes and still does not match', async () => {
    const handle = await raised('นางสมมติ เปลี่ยนแล้ว', { houseNumber: '63' });
    const { subject } = await view(handle);
    await confirm(handle);

    await correct(subject.handle!, { villageCode: OTHER_WEST_VILLAGE });

    expect(await openCountOf('นางสมมติ เปลี่ยนแล้ว')).toBe(1);
  });

  it('remembers the values that were confirmed, not the ones the item was raised on', async () => {
    const handle = await raised('นางสมมติ ยืนยันค่าใหม่', { houseNumber: '64' });
    const { subject } = await view(handle);
    await correct(subject.handle!, { villageCode: OTHER_WEST_VILLAGE });
    await confirm(handle);

    await correct(subject.handle!, { houseNumber: '64/1' });

    expect(await openCountOf('นางสมมติ ยืนยันค่าใหม่')).toBe(0);
  });
});

// Characterization: settled by itemToDecide and the single batch of the slices above.
describe('a correction from the queue that is refused changes neither the house nor the item', () => {
  const villageNow = async (handle: string) =>
    ((await view(handle)).conflict as { current: { address: { village: { code: string } } } })
      .current.address.village.code;

  it('is refused without a reason', async () => {
    const handle = await raised('นางสมมติ แก้ไม่มีเหตุผล', { houseNumber: '70' });
    const { subject } = await view(handle);

    const response = await correct(subject.handle!, {
      villageCode: EAST_VILLAGE,
      resolves: { item: handle, version: 1, reason: ' ' },
    });

    expect(await codeOf(response)).toEqual({ status: 422, code: 'REASON_REQUIRED' });
    expect(await villageNow(handle)).toBe(WEST_VILLAGE);
    expect((await view(handle)).item.state).toBe('open');
  });

  it('is refused once the item is decided', async () => {
    const handle = await raised('นางสมมติ แก้หลังตัดสิน', { houseNumber: '71' });
    const { subject } = await view(handle);
    await confirm(handle);

    const response = await correct(subject.handle!, {
      villageCode: EAST_VILLAGE,
      resolves: { item: handle, version: 1, reason: REASON },
    });

    expect(await codeOf(response)).toEqual({ status: 409, code: 'ITEM_ALREADY_DECIDED' });
    expect(await villageNow(handle)).toBe(WEST_VILLAGE);
  });

  it('is refused for an item about another house', async () => {
    const one = await raised('นางสมมติ บ้านหนึ่ง', { houseNumber: '72' });
    const other = await raised('นางสมมติ บ้านสอง', { houseNumber: '73' });

    const response = await correct((await view(one)).subject.handle!, {
      villageCode: EAST_VILLAGE,
      resolves: { item: other, version: 1, reason: REASON },
    });

    expect(await codeOf(response)).toEqual({ status: 404, code: 'ITEM_NOT_FOUND' });
    expect(await villageNow(one)).toBe(WEST_VILLAGE);
    expect((await view(other)).item.state).toBe('open');
  });

  it('is refused to Service Unit Staff, who may correct the house but not decide the item', async () => {
    const handle = await raised('นางสมมติ หน่วยตัดสินไม่ได้', { houseNumber: '74' });
    const { dwelling } = await personPage('นางสมมติ หน่วยตัดสินไม่ได้', UNIT_A);

    const response = await correct(
      dwelling.handle,
      { villageCode: EAST_VILLAGE, resolves: { item: handle, version: 1, reason: REASON } },
      UNIT_A,
    );

    expect(await codeOf(response)).toEqual({ status: 403, code: 'FORBIDDEN' });
    expect(await villageNow(handle)).toBe(WEST_VILLAGE);
  });

  it('is refused when the house was corrected since the item was shown, and that correction stands', async () => {
    const handle = await raised('นางสมมติ แก้ทับ', { houseNumber: '77' });
    const shown = await view(handle);
    await correct(shown.subject.handle!, { villageCode: OTHER_WEST_VILLAGE });

    const response = await correct(shown.subject.handle!, {
      villageCode: EAST_VILLAGE,
      resolves: { item: handle, version: shown.version, reason: REASON },
    });

    expect(await codeOf(response)).toEqual({ status: 409, code: 'VALUES_CHANGED' });
    expect(await villageNow(handle)).toBe(OTHER_WEST_VILLAGE);
    expect((await view(handle)).item.state).toBe('open');
  });

  it('saves neither when the Audit Log cannot be written', async () => {
    const handle = await raised('นางสมมติ แก้บันทึกล่ม', { houseNumber: '75' });

    const response = await correct(
      (await view(handle)).subject.handle!,
      { villageCode: EAST_VILLAGE, resolves: { item: handle, version: 1, reason: REASON } },
      DHO,
      unavailableAudit,
    );

    expect(response.status).toBe(503);
    expect(await villageNow(handle)).toBe(WEST_VILLAGE);
    expect((await view(handle)).item.state).toBe('open');
  });

  it('is announced and audited as both a correction and a decision when it is saved', async () => {
    const handle = await raised('นางสมมติ แก้ประกาศ', { houseNumber: '76' });
    const reason = 'เหตุผลเฉพาะของการแก้จากคิว';

    await correct((await view(handle)).subject.handle!, {
      villageCode: EAST_VILLAGE,
      resolves: { item: handle, version: 1, reason },
    });

    const decided = (await auditEntries(DECIDE)).find((entry) => entry.reason === reason);
    expect(decided).toMatchObject({ outcome: 'granted', actorId: DHO_STAFF_ID });
    expect((await auditEntries('dwelling.correct')).map((entry) => entry.outcome)).toContain(
      'granted',
    );
    expect(await heardEvents()).toContain(
      `${decided!.targetReference} v1 ${JSON.stringify({ ownerModuleId: 'registry', itemType: MISMATCH, outcome: 'corrected' })}`,
    );
  });
});

describe('an item about a house nobody lives in any more', () => {
  it('can still be resolved by correcting the house, by the office only', async () => {
    const handle = await raised('นางสมมติ บ้านว่าง', { houseNumber: '78' });
    const unit = await personPage('นางสมมติ บ้านว่าง', UNIT_A);
    await recordStatus(env.DB, 'นางสมมติ บ้านว่าง', { kind: 'vital', status: 'deceased' });
    const shown = await view(handle);
    expect(shown.people).toEqual([]);

    expect((await read(`${REGISTRY}/dwellings/${unit.dwelling.handle}`, UNIT_A)).status).toBe(404);
    const response = await correct(shown.subject.handle!, {
      villageCode: EAST_VILLAGE,
      resolves: { item: handle, version: 1, reason: REASON },
    });

    expect(response.status).toBe(200);
    expect((await view(handle)).item.resolution?.outcome).toBe('corrected');
  });
});

describe('working the list (Spec #4 stories 6, 7, 21)', () => {
  const namesIn = async (query: string, now = NOW) =>
    (await items(query, now)).flatMap((row) => row.subject.firstPerson ?? []);

  it('is filtered by subdistrict, by village, by item type, by unit and by having no unit', async () => {
    await register('นางสมมติ กรองหนึ่ง', { houseNumber: '80' });
    await register('นางสมมติ กรองสอง', {
      houseNumber: '81',
      villageCode: OTHER_WEST_VILLAGE,
      unit: UNIT_B_ID,
    });
    await register('นางสมมติ กรองตะวันออก', {
      houseNumber: '82',
      villageCode: EAST_VILLAGE,
      location: { state: 'unverified', ...IN_WEST },
      unit: null,
    });
    const mine = async (query: string) =>
      (await namesIn(query)).filter((name) => name.startsWith('นางสมมติ กรอง')).sort();

    expect(await mine(`?subdistrict=${EAST}`)).toEqual(['นางสมมติ กรองตะวันออก']);
    expect(await mine(`?subdistrict=${WEST}`)).toEqual(['นางสมมติ กรองสอง', 'นางสมมติ กรองหนึ่ง']);
    expect(await mine(`?village=${OTHER_WEST_VILLAGE}`)).toEqual(['นางสมมติ กรองสอง']);
    expect(await mine(`?unit=${UNIT_B_ID}`)).toEqual(['นางสมมติ กรองสอง']);
    expect(await mine('?unit=unassigned')).toEqual(['นางสมมติ กรองตะวันออก']);
    expect(await mine(`?type=registry.${MISMATCH}`)).toHaveLength(3);
    expect(await mine('?type=registry.no_such_type')).toEqual([]);
    expect((await read(`${QUEUE}?colour=red`, DHO)).status).toBe(400);
  });

  it('puts the longest waiting first unless asked for the newest first', async () => {
    await register('นางสมมติ รอนาน', { houseNumber: '83' }, NOW - 9 * DAY);
    await register('นางสมมติ เพิ่งเปิด', { houseNumber: '84' }, NOW + 9 * DAY);

    const longest = await namesIn('', NOW + 10 * DAY);
    const newest = await namesIn('?sort=newest', NOW + 10 * DAY);

    expect([longest[0], newest[0]]).toEqual(['นางสมมติ รอนาน', 'นางสมมติ เพิ่งเปิด']);
  });

  it('puts the latest decision first among the decided items', async () => {
    const early = await raised('นางสมมติ ตัดสินก่อน', { houseNumber: '86' });
    const late = await raised('นางสมมติ ตัดสินทีหลัง', { houseNumber: '87' });
    await confirm(late, {}, DHO, at(NOW + 21 * DAY));
    await confirm(early, {}, DHO, at(NOW + 20 * DAY));

    expect((await namesIn('?state=resolved')).slice(0, 2)).toEqual([
      'นางสมมติ ตัดสินทีหลัง',
      'นางสมมติ ตัดสินก่อน',
    ]);
  });

  it('counts the open items, in all and by type, and one fewer after a decision', async () => {
    const counts = () =>
      bodyOf<{
        unassigned: { open: number };
        dataQuality: {
          open: number;
          byType: { ownerModuleId: string; itemType: string; open: number }[];
        };
      }>(read(`${REGISTRY}/work-queues/counts`, DHO));
    const handle = await raised('นางสมมติ นับ', { houseNumber: '85' });
    const before = await counts();
    expect(before.dataQuality.byType).toEqual([
      { ownerModuleId: 'registry', itemType: MISMATCH, open: before.dataQuality.open },
    ]);

    await confirm(handle);

    expect((await counts()).dataQuality.open).toBe(before.dataQuality.open - 1);
  });
});

/** A test-only Module that questions something of a Person or their Dwelling (OI-40, ADR-0015). */
const REPORTER_PERMISSIONS: ModulePermissions = {
  namespace: 'reporter',
  actions: ['report'],
  roleGrants: { service_unit_staff: ['report'], district_health_office_staff: ['report'] },
};
const REPORT = { moduleId: 'reporter', action: 'report' };

const reporter: BackendModuleManifest = {
  ...exampleModule,
  moduleId: moduleIdSchema.parse('reporter'),
  ownedTables: { prefix: 'reporter_', tables: [] },
  permissions: REPORTER_PERMISSIONS,
  dataQualityItemTypes: [{ itemType: 'reading_conflict', version: 3 }],
  routes: new Hono<AppEnv>().post(
    '/reports',
    requirePermission(REPORTER_PERMISSIONS, 'report', REPORT, ['identity', 'residence']),
    async (c) => {
      const { person, about, dwelling, itemType, value } = await c.req.json<{
        person: string;
        about: 'person' | 'dwelling';
        /** A Dwelling by its own handle, as a Module that recorded its ID would name it. */
        dwelling?: string;
        itemType: string;
        value: string;
      }>();
      const registry = registryContractOf(c);
      const context = c.var.authorization;
      const personId = (await c.var.handles.resolve('person', person)) ?? 'nobody';
      const [home] = await registry.dwellings(context, { personIds: [personId] });
      const dwellingId = dwelling
        ? await c.var.handles.resolve('dwelling', dwelling)
        : home?.dwellingId;
      const { statements, aliases } = await registry.raiseDataQualityItems(context, [
        {
          itemId: c.var.newId(),
          itemType,
          subject:
            about === 'person'
              ? { kind: 'person', id: personId }
              : { kind: 'dwelling', id: dwellingId ?? 'nowhere' },
          origin: 'import_batch',
          evidence: [
            {
              reference: { reading: value },
              sourceRecord: { system: 'ระบบสมมติ', recordId: 'SR-55' },
            },
          ],
          valuesKey: value,
          opened: { at: new Date(c.var.now()).toISOString(), by: c.var.account.userId },
        },
      ]);
      await commitChange(c.env.DB, {
        changes: statements,
        audit: c.var.audit,
        entry: { ...REPORT, outcome: 'granted' },
      });
      return c.json({ reported: true, aliases });
    },
  ),
};

const withReporter: AppDependencies = {
  ...at(NOW),
  modules: [...MODULES, reporter],
  moduleStatuses: recordedStatuses(
    [...MODULES, reporter],
    [
      ['registry', 'activated'],
      ['reporter', 'activated'],
    ],
  ),
};

/** Decides an item the reporter raised, where the reporter is registered: its event names its owner. */
const confirmReported = (handle: string) => confirm(handle, {}, DHO, withReporter);

const report = (person: string, body: Record<string, unknown> = {}, headers = DHO) =>
  send(
    `${BASE}/api/modules/reporter/reports`,
    headers,
    { person, about: 'person', itemType: 'reading_conflict', value: 'ค่าหนึ่ง', ...body },
    withReporter,
  );

describe('items another Module raises through the Public Contract (ADR-0013, ADR-0015; stories 41, 46)', () => {
  const AT_HOME = { location: { state: 'unverified', ...IN_WEST } };

  it('are listed under their owner and type, with where they came from, and decided like any other', async () => {
    const person = await register('นางสมมติ โมดูลแจ้ง', { houseNumber: '90', ...AT_HOME });

    expect((await report(person)).status).toBe(200);

    const listed = await itemOf('นางสมมติ โมดูลแจ้ง');
    expect(listed).toMatchObject({
      ownerModuleId: 'reporter',
      itemType: 'reading_conflict',
      subject: { kind: 'person', houseNumber: '90', othersCount: 0 },
    });
    expect(await view(listed.handle)).toMatchObject({
      item: { origin: 'import_batch', opened: { by: BY_DHO } },
      version: null,
      conflict: {
        kind: 'owned_elsewhere',
        sourceRecords: [{ system: 'ระบบสมมติ', recordId: 'SR-55' }],
      },
      people: [{ fullName: 'นางสมมติ โมดูลแจ้ง' }],
    });
    expect((await confirmReported(listed.handle)).status).toBe(200);
    expect((await view(listed.handle)).item.state).toBe('resolved');
  });

  it('are raised once while open, not again once confirmed, and again for other values', async () => {
    const person = await register('นางสมมติ โมดูลแจ้งซ้ำ', { houseNumber: '91', ...AT_HOME });
    await report(person);
    await report(person, { value: 'ค่าสอง' });
    expect(await openCountOf('นางสมมติ โมดูลแจ้งซ้ำ')).toBe(1);
    await confirmReported((await itemOf('นางสมมติ โมดูลแจ้งซ้ำ')).handle);

    await report(person);
    expect(await openCountOf('นางสมมติ โมดูลแจ้งซ้ำ')).toBe(0);
    await report(person, { value: 'ค่าสอง' });
    expect(await openCountOf('นางสมมติ โมดูลแจ้งซ้ำ')).toBe(1);
  });

  it('are refused for a type the Module does not declare, the registry’s own included', async () => {
    const person = await register('นางสมมติ ชนิดไม่ประกาศ', { houseNumber: '92', ...AT_HOME });

    for (const itemType of [MISMATCH, 'no_such_type']) {
      expect(await codeOf(await report(person, { itemType }))).toEqual({
        status: 400,
        code: 'INVALID_CONTRACT_QUERY',
      });
    }

    expect(await openCountOf('นางสมมติ ชนิดไม่ประกาศ')).toBe(0);
  });

  it('are refused about a Person or a Dwelling the caller cannot reach', async () => {
    // A unit registers for itself, so it states no unit.
    const body = {
      ...registration('นางสมมติ นอกขอบเขต', { houseNumber: '93', ...AT_HOME }),
      responsibleUnit: undefined,
    };
    const { handle } = await bodyOf<{ handle: string }>(
      send(`${REGISTRY}/people`, MOVING, body),
      201,
    );
    expect((await report(handle, { value: 'ก่อนย้าย' }, MOVING)).status).toBe(200);
    // The same handle, once its holder works at another unit.
    await moveToServiceUnit(env.DB, MOVING_STAFF_ID, UNIT_B_ID);

    for (const about of ['person', 'dwelling']) {
      expect(await codeOf(await report(handle, { about }, MOVING))).toEqual({
        status: 400,
        code: 'INVALID_CONTRACT_QUERY',
      });
    }
  });

  it('can be about a Dwelling, so about everyone living there', async () => {
    const person = await register('นางสมมติ โมดูลแจ้งบ้าน', { houseNumber: '94', ...AT_HOME });

    expect((await report(person, { about: 'dwelling' })).status).toBe(200);

    expect((await itemOf('นางสมมติ โมดูลแจ้งบ้าน')).subject).toMatchObject({
      kind: 'dwelling',
      houseNumber: '94',
    });
  });
});

describe('an item raised by a merged-away ID is about the one that stands (BEH-018, #113)', () => {
  const AT_HOME = { location: { state: 'unverified', ...IN_WEST } };

  it('for a Person: raised about the Canonical Person ID, and the Module is told it used an alias', async () => {
    const mergedAway = await register('นางสมมติ แจ้งถูกรวม', { houseNumber: '95', ...AT_HOME });
    const canonical = await register('นางสมมติ แจ้งยืนอยู่', { houseNumber: '96', ...AT_HOME });
    const id = await recordedIdOf(env.DB, 'person', 'นางสมมติ แจ้งถูกรวม');
    const aliasOf = await mergeAway(env.DB, 'person', 'นางสมมติ แจ้งถูกรวม', 'นางสมมติ แจ้งยืนอยู่');

    expect(await bodyOf(report(mergedAway))).toEqual({
      reported: true,
      aliases: [{ kind: 'person', id, aliasOf }],
    });

    expect(await openCountOf('นางสมมติ แจ้งยืนอยู่')).toBe(1);
    expect(await openCountOf('นางสมมติ แจ้งถูกรวม')).toBe(0);
    expect(await bodyOf(report(canonical))).toEqual({ reported: true, aliases: [] });
  });

  // Characterization: reach is checked on the IDs that stand.
  it('is refused when the one that stands is out of reach, though the alias was not', async () => {
    const { handle } = await bodyOf<{ handle: string }>(
      registeringAnyway((body) => send(`${REGISTRY}/people`, UNIT_A, body), {
        ...registration('นางสมมติ แจ้งข้ามถูกรวม', { houseNumber: '102', ...AT_HOME }),
        responsibleUnit: undefined,
      }),
      201,
    );
    await register('นางสมมติ แจ้งข้ามยืนอยู่', {
      houseNumber: '103',
      ...AT_HOME,
      unit: UNIT_B_ID,
    });
    expect((await report(handle, {}, UNIT_A)).status).toBe(200);
    await mergeAway(env.DB, 'person', 'นางสมมติ แจ้งข้ามถูกรวม', 'นางสมมติ แจ้งข้ามยืนอยู่');

    expect(await codeOf(await report(handle, { value: 'ค่าสอง' }, UNIT_A))).toEqual({
      status: 400,
      code: 'INVALID_CONTRACT_QUERY',
    });
    expect(await openCountOf('นางสมมติ แจ้งข้ามยืนอยู่')).toBe(0);
  });

  it('for a Dwelling: raised about the Dwelling that stands', async () => {
    const person = await register('นางสมมติ แจ้งบ้านถูกรวม', { houseNumber: '97', ...AT_HOME });
    await register('นางสมมติ แจ้งบ้านยืนอยู่', { houseNumber: '98', ...AT_HOME });
    const { dwelling } = (
      await bodyOf<{ person: { dwelling: { handle: string } } }>(
        read(`${REGISTRY}/people/${person}`, DHO),
      )
    ).person;
    const id = await recordedIdOf(env.DB, 'dwelling', 'นางสมมติ แจ้งบ้านถูกรวม');
    const aliasOf = await mergeAway(
      env.DB,
      'dwelling',
      'นางสมมติ แจ้งบ้านถูกรวม',
      'นางสมมติ แจ้งบ้านยืนอยู่',
    );

    expect(await bodyOf(report(person, { about: 'dwelling', dwelling: dwelling.handle }))).toEqual({
      reported: true,
      aliases: [{ kind: 'dwelling', id, aliasOf }],
    });

    // Both live there now; the first of them by name is who the list names.
    expect((await itemOf('นางสมมติ แจ้งบ้านถูกรวม')).subject).toMatchObject({
      kind: 'dwelling',
      houseNumber: '98',
    });
  });

  it('not again while one raised before the merge is open, nor once those values were confirmed', async () => {
    const mergedAway = await register('นางสมมติ แจ้งก่อนรวม', { houseNumber: '99', ...AT_HOME });
    const canonical = await register('นางสมมติ แจ้งหลังรวม', { houseNumber: '101', ...AT_HOME });
    await report(mergedAway);
    await mergeAway(env.DB, 'person', 'นางสมมติ แจ้งก่อนรวม', 'นางสมมติ แจ้งหลังรวม');

    for (const person of [mergedAway, canonical]) await report(person);
    expect(await openCountOf('นางสมมติ แจ้งหลังรวม')).toBe(0);

    await confirmReported((await itemOf('นางสมมติ แจ้งก่อนรวม')).handle);
    for (const person of [mergedAway, canonical]) await report(person);
    expect(await openCountOf('นางสมมติ แจ้งหลังรวม')).toBe(0);
    await report(mergedAway, { value: 'ค่าสอง' });
    expect(await openCountOf('นางสมมติ แจ้งหลังรวม')).toBe(1);
  });
});

describe('a house whose people were recorded at a merged-away Dwelling (#113)', () => {
  const AT_HOME = { location: { state: 'unverified', ...IN_WEST } };
  type Page = {
    person: {
      dwelling: { handle: string; houseNumber: string };
      coResidents: { fullName: string }[];
    };
  };

  /** Someone recorded at a house merged into another, whose own resident's name is given too. */
  async function movedHouse(name: string, houseNumber: string, unit: string | null = UNIT_A_ID) {
    const person = await register(`นางสมมติ ${name}ถูกรวม`, { ...AT_HOME, unit });
    const neighbour = await register(`นางสมมติ ${name}ยืนอยู่`, { houseNumber, ...AT_HOME });
    await mergeAway(env.DB, 'dwelling', `นางสมมติ ${name}ถูกรวม`, `นางสมมติ ${name}ยืนอยู่`);
    return { person, neighbour };
  }
  const pageOf = async (handle: string) =>
    (await bodyOf<Page>(read(`${REGISTRY}/people/${handle}`, DHO))).person;

  it('is the one that stands on the person page, which opens it and names who else lives there', async () => {
    const { person } = await movedHouse('หน้าบ้าน', '110');

    const { dwelling, coResidents } = await pageOf(person);

    expect(dwelling.houseNumber).toBe('110');
    expect(coResidents.map(({ fullName }) => fullName)).toEqual(['นางสมมติ หน้าบ้านยืนอยู่']);
    expect((await read(`${REGISTRY}/dwellings/${dwelling.handle}`, DHO)).status).toBe(200);
  });

  it('is where they live already, so nobody is relocated to it', async () => {
    const { person, neighbour } = await movedHouse('ย้ายบ้าน', '111');
    const { dwelling } = await pageOf(neighbour);

    expect(
      await codeOf(
        await send(`${REGISTRY}/people/${person}/relocation`, DHO, {
          dwelling: { handle: dwelling.handle },
          effectiveDate: '2026-12-14',
        }),
      ),
    ).toEqual({ status: 422, code: 'ALREADY_LIVES_THERE' });
  });

  it('has its items list and show them, whichever house the item was raised about', async () => {
    const { person } = await movedHouse('คิวบ้าน', '112');
    await recordStatus(env.DB, 'นางสมมติ คิวบ้านยืนอยู่', {
      kind: 'registration',
      status: 'inactive',
    });
    await report(person, { about: 'dwelling' });

    const item = await itemOf('นางสมมติ คิวบ้านถูกรวม', `?unit=${UNIT_A_ID}`);

    expect(item.subject).toMatchObject({ kind: 'dwelling', houseNumber: '112', othersCount: 0 });
    expect(await view(item.handle)).toMatchObject({
      people: [{ fullName: 'นางสมมติ คิวบ้านถูกรวม' }],
    });
  });

  it('keeps an item raised before the merge with the people who live at the one that stands', async () => {
    const person = await register('นางสมมติ ก่อนรวมบ้านถูกรวม', AT_HOME);
    await report(person, { about: 'dwelling' });
    await register('นางสมมติ ก่อนรวมบ้านยืนอยู่', { houseNumber: '113', ...AT_HOME });
    await mergeAway(env.DB, 'dwelling', 'นางสมมติ ก่อนรวมบ้านถูกรวม', 'นางสมมติ ก่อนรวมบ้านยืนอยู่');

    const { handle } = await itemOf('นางสมมติ ก่อนรวมบ้านถูกรวม');

    expect((await view(handle)).people).toMatchObject([
      { fullName: 'นางสมมติ ก่อนรวมบ้านถูกรวม' },
      { fullName: 'นางสมมติ ก่อนรวมบ้านยืนอยู่' },
    ]);
  });

  it('places an item about one of them, and the Unassigned queue, at the one that stands', async () => {
    const person = await register('นางสมมติ ที่อยู่คิวถูกรวม', { ...AT_HOME, unit: null });
    await register('นางสมมติ ที่อยู่คิวยืนอยู่', {
      houseNumber: '114',
      villageCode: OTHER_WEST_VILLAGE,
      ...AT_HOME,
    });
    await mergeAway(env.DB, 'dwelling', 'นางสมมติ ที่อยู่คิวถูกรวม', 'นางสมมติ ที่อยู่คิวยืนอยู่');
    await report(person);

    expect((await itemOf('นางสมมติ ที่อยู่คิวถูกรวม')).subject).toMatchObject({
      houseNumber: '114',
    });
    const { people } = await bodyOf<{
      people: { fullName: string; village: { code: string } | null }[];
    }>(read(`${REGISTRY}/work-queues/unassigned`, DHO));
    expect(people.find(({ fullName }) => fullName === 'นางสมมติ ที่อยู่คิวถูกรวม')).toMatchObject({
      village: { code: OTHER_WEST_VILLAGE },
    });
  });
});

describe('open items are flagged wherever the Person is shown, until they are decided (Spec #4 stories 46, 95)', () => {
  const listed = async (fullName: string, headers: Record<string, string>) => {
    const { people } = await bodyOf<{
      people: { fullName: string; dataQualityReviews: string[] }[];
    }>(read(`${REGISTRY}/people`, headers));
    return people.find((person) => person.fullName === fullName);
  };

  it('on the People list, for the office and for their unit, hiding nobody', async () => {
    const handle = await raised('นางสมมติ ก.ธงรายชื่อ', { houseNumber: '100' });
    for (const headers of [DHO, UNIT_A]) {
      expect((await listed('นางสมมติ ก.ธงรายชื่อ', headers))?.dataQualityReviews).toEqual([
        `registry.${MISMATCH}`,
      ]);
    }

    await confirm(handle);

    expect((await listed('นางสมมติ ก.ธงรายชื่อ', UNIT_A))?.dataQualityReviews).toEqual([]);
  });

  it('on the Unassigned queue', async () => {
    await register('นางสมมติ ธงรอหน่วย', { houseNumber: '103', unit: null });

    const { people } = await bodyOf<{
      people: { fullName: string; dataQualityReviews: string[] }[];
    }>(read(`${REGISTRY}/work-queues/unassigned`, DHO));

    expect(
      people.find((person) => person.fullName === 'นางสมมติ ธงรอหน่วย')?.dataQualityReviews,
    ).toEqual([`registry.${MISMATCH}`]);
  });

  it('on the person page, where only the office is given the way to open one', async () => {
    const handle = await raised('นางสมมติ ก.ธงหน้าบุคคล', { houseNumber: '101' });
    const office = await personPage('นางสมมติ ก.ธงหน้าบุคคล');
    const unit = await personPage('นางสมมติ ก.ธงหน้าบุคคล', UNIT_A);

    expect(office.openItems).toEqual([
      {
        kind: 'data_quality_review',
        ownerModuleId: 'registry',
        itemType: MISMATCH,
        // What it is about, and that a check found it: whoever saved the record did not report it.
        subjectKind: 'dwelling',
        origin: 'automatic_check',
        opened: { at: new Date(NOW).toISOString(), by: BY_DHO },
        handle: expect.any(String),
      },
    ]);
    expect(unit.openItems).toMatchObject([{ kind: 'data_quality_review', handle: null }]);
    expect(unit.dwelling.dataQualityReviews).toEqual([`registry.${MISMATCH}`]);
    expect((await view(office.openItems[0]!.handle!)).people[0]?.fullName).toBe(
      'นางสมมติ ก.ธงหน้าบุคคล',
    );

    await confirm(handle);

    const decided = await personPage('นางสมมติ ก.ธงหน้าบุคคล');
    expect([decided.openItems, decided.dwelling.dataQualityReviews]).toEqual([[], []]);
  });

  it('on the person page for an item about the Person another Module raised', async () => {
    const person = await register('นางสมมติ ก.ธงโมดูลอื่น', {
      houseNumber: '102',
      location: { state: 'unverified', ...IN_WEST },
    });
    await report(person);

    const page = await personPage('นางสมมติ ก.ธงโมดูลอื่น');

    expect(page.openItems).toMatchObject([
      {
        kind: 'data_quality_review',
        ownerModuleId: 'reporter',
        itemType: 'reading_conflict',
        subjectKind: 'person',
      },
    ]);
    // It is about the Person, not where they live.
    expect(page.dwelling.dataQualityReviews).toEqual([]);
  });
});

// Characterization: pages are taken in the query, and roles are read on every request.
describe('the queue comes a page at a time, and only while the role is held (Spec #4 stories 4, 5)', () => {
  it('says when another page follows, and gives the rest on it', async () => {
    const village = { subdistrictCode: WEST, villageNumber: 3, name: 'บ้านทบทวนหลายหน้า' };
    expect((await send(`${REGISTRY}/master-data/villages`, ADMIN, village)).status).toBe(201);
    for (let house = 1; house <= 51; house += 1) {
      await register(`นางสมมติ หน้า ${house}`, {
        houseNumber: String(house),
        villageCode: `${WEST}03`,
      });
    }
    const page = (number: number) =>
      bodyOf<{ items: ListedItem[]; hasMore: boolean }>(
        read(`${QUEUE}?village=${WEST}03&page=${number}`, DHO),
      );
    const [first, second] = [await page(1), await page(2)];

    expect([first.items.length, first.hasMore]).toEqual([50, true]);
    expect([second.items.length, second.hasMore]).toEqual([1, false]);
    const names = [...first.items, ...second.items].map((row) => row.subject.firstPerson);
    expect(new Set(names).size).toBe(51);
  });

  it('refuses a decision on the next request once the role is revoked', async () => {
    const userId = '0b9f6a2e-0000-4000-8000-0000000055a6';
    await seedAccount(env.DB, {
      userId,
      displayName: 'เจ้าหน้าที่ สสอ. ถูกถอนสิทธิ์',
      status: 'approved',
      issuer: 'test',
      subject: 'dq-revoked',
      roles: [{ role: 'district_health_office_staff' }],
    });
    const revoked = as('dq-revoked');
    // Opened after every other item, so it heads the newest first.
    await register('นางสมมติ ถอนสิทธิ์ตัดสิน', { houseNumber: '110' }, NOW + 60 * DAY);
    const { items: seen } = await bodyOf<{ items: ListedItem[] }>(
      read(`${QUEUE}?village=${WEST_VILLAGE}&sort=newest`, revoked),
    );
    const handle = seen.find((row) => row.subject.houseNumber === '110')!.handle;

    await env.DB.prepare('DELETE FROM platform_role_assignment WHERE user_id = ?')
      .bind(userId)
      .run();

    const response = await send(`${QUEUE}/${handle}/confirmation`, revoked, {
      reason: REASON,
      version: 1,
    });
    expect(await codeOf(response)).toEqual({ status: 403, code: 'FORBIDDEN' });
    expect(await openCountOf('นางสมมติ ถอนสิทธิ์ตัดสิน')).toBe(1);
  });
});

// Last, for it leaves an item open that no other test here expects.
describe('an item about a Person whose data is being disposed of (#25)', () => {
  it('is refused once the Data Disposition of the Person it is about started (BEH-016)', async () => {
    const fullName = 'นางสมมติ กำลังกำจัดข้อมูล';
    await register(fullName, { location: { state: 'unverified', ...IN_WEST } });
    // Test arrangement only: an item a Module raised about the Person.
    await env.DB.prepare(
      `INSERT INTO registry_work_item (item_id, queue, item_type, item_type_version,
         owner_module_id, subject_kind, subject_id, origin, evidence, values_key, opened_at, opened_by)
       VALUES ('item-t25', 'data_quality_review', 'village_location_mismatch', 1, 'registry', 'person', ?,
         'automatic_check', '[]', 'test', ?, 'test')`,
    )
      .bind(await recordedIdOf(env.DB, 'person', fullName), new Date(NOW).toISOString())
      .run();
    const { handle } = await itemOf(fullName);
    await startDisposition(env.DB, fullName);

    expect(await codeOf(await confirm(handle))).toEqual({
      status: 409,
      code: 'DISPOSITION_STARTED',
    });
    expect((await itemOf(fullName)).state).toBe('open');
  });
});
