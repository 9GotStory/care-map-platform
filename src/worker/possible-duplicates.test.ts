import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { Hono } from 'hono';
import { beforeAll, describe, expect, it } from 'vitest';
import { moduleIdSchema } from '@shared/schemas/modules';
import { createApp, type AppDependencies, type AppEnv } from './app';
import { MODULES } from './modules';
import { registryModule } from './modules/registry/manifest';
import { registryContractOf } from './modules/registry/public-contract';
import type { ModulePermissions } from './platform/authorization/authorization';
import { requirePermission } from './platform/authorization/require-permission';
import type { BackendModuleManifest } from './platform/modules/manifest';
import { commitChange } from './platform/transactions';
import { createScheduledHandler } from './scheduled';
import { seedAccount } from './test/accounts';
import { exampleModule } from './test/example-module';
import { activateModule, recordedStatuses } from './test/modules';
import { mergeAway, named, recordedIdOf, registeringAnyway } from './test/registry';

/**
 * Possible duplicate Persons and "not the same Person" (#60; Spec #4 stories 10–22, 56–58,
 * 60), through the Worker HTTP API against Local D1. Synthetic Data only (ADR-0018): every
 * name and code is made up.
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const QUEUE = `${REGISTRY}/work-queues/duplicates`;
const NOW = Date.parse('2026-12-14T03:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000060a1';
const DHO_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000060a2';

const as = (subject: string, session = 'session-1') => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': session,
});
const ADMIN = as('pair-admin');
const DHO = as('pair-dho');
const UNIT_A = as('pair-unit-a');
const UNIT_B = as('pair-unit-b');
const AUDITOR = as('pair-auditor');

const UNIT_A_ID = 'SU-T60-A';
const UNIT_B_ID = 'SU-T60-B';
const SUBDISTRICT = '990160';
const VILLAGE = '99016001';
const OTHER_VILLAGE = '99016002';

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

/** Registers a Person for the unit of whoever registers, despite anyone they may be. */
async function register(
  headers: Record<string, string>,
  fullName: string,
  { year = 1946, village = VILLAGE, houseNumber = '1', now = NOW } = {},
): Promise<string> {
  const { handle } = await bodyOf<{ handle: string }>(
    registeringAnyway((body) => send(`${REGISTRY}/people`, headers, body, at(now)), {
      ...named(fullName),
      sex: 'female',
      dateOfBirth: { precision: 'year', year },
      dwelling: { houseNumber, villageCode: village },
      nationalId: { answer: 'reason', reason: 'no_card' },
      adl: { totalScore: 5, carriedOutOn: '2026-12-01' },
      // A unit registers for itself; the office says for whom.
      ...(headers === DHO && { responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_A_ID } }),
    }),
    201,
  );
  return handle;
}

interface ListedPair {
  handle: string;
  people: { fullName: string }[];
  origin: string;
  state: string;
  openedAt: string;
  waitedDays: number | null;
  decided: { outcome: string; at: string } | null;
}

/** Every pair in the queue, all its pages read: how many the tests before left never matters. */
async function pairs(query = '', now = NOW) {
  const all: ListedPair[] = [];
  for (let page = 1; ; page += 1) {
    const url = `${QUEUE}${query === '' ? '?' : `${query}&`}page=${page}`;
    const answer = await bodyOf<{ items: ListedPair[]; hasMore: boolean }>(read(url, DHO, at(now)));
    all.push(...answer.items);
    if (!answer.hasMore) return all;
  }
}

beforeAll(async () => {
  for (const [userId, subject, roles, permissionSets] of [
    [ADMIN_ID, 'pair-admin', [{ role: 'system_administrator' }], []],
    [DHO_STAFF_ID, 'pair-dho', [{ role: 'district_health_office_staff' }], []],
    ['0b9f6a2e-0000-4000-8000-0000000060a5', 'pair-auditor', [], ['audit_viewer']],
    [
      '0b9f6a2e-0000-4000-8000-0000000060a3',
      'pair-unit-a',
      [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }],
      [],
    ],
    [
      '0b9f6a2e-0000-4000-8000-0000000060a4',
      'pair-unit-b',
      [{ role: 'service_unit_staff', serviceUnitId: UNIT_B_ID }],
      [],
    ],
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
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ตำบลคู่ซ้ำ' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านคู่หนึ่ง' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 2, name: 'บ้านคู่สอง' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_A_ID, name: 'รพ.สต.คู่เอ', kind: 'health_promoting_hospital' },
    ],
    [
      '/service-units',
      { serviceUnitId: UNIT_B_ID, name: 'รพ.สต.คู่บี', kind: 'health_promoting_hospital' },
    ],
  ] as const) {
    expect((await send(`${REGISTRY}/master-data${path}`, ADMIN, body)).status).toBe(201);
  }
});

describe('the possible-duplicates queue (Spec #4 stories 5, 22, 56)', () => {
  it('lists a pair raised at registration, another unit’s match too, naming both, where they live and who holds them', async () => {
    await register(UNIT_B, 'นางคำแปง คิวคู่', { year: 1930, village: OTHER_VILLAGE });
    await register(UNIT_A, 'นางคำแปน คิวคู่', { year: 1930 });

    const pair = (await pairs('', NOW + 4 * DAY)).find(
      ({ people }) => people[0]?.fullName === 'นางคำแปน คิวคู่',
    );

    const subdistrict = { code: SUBDISTRICT, name: 'ตำบลคู่ซ้ำ' };
    expect(pair).toEqual({
      handle: expect.any(String),
      // The one just registered first, then who they may be.
      people: [
        {
          fullName: 'นางคำแปน คิวคู่',
          village: { code: VILLAGE, villageNumber: 1, name: 'บ้านคู่หนึ่ง' },
          subdistrict,
          responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_A_ID, name: 'รพ.สต.คู่เอ' },
        },
        {
          fullName: 'นางคำแปง คิวคู่',
          village: { code: OTHER_VILLAGE, villageNumber: 2, name: 'บ้านคู่สอง' },
          subdistrict,
          responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_B_ID, name: 'รพ.สต.คู่บี' },
        },
      ],
      origin: 'registration',
      state: 'open',
      openedAt: new Date(NOW).toISOString(),
      waitedDays: 4,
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

interface ComparedPerson {
  handle: string;
  person: Record<string, unknown> & { fullName: string };
}

interface PairView {
  item: {
    origin: string;
    state: string;
    opened: { at: string; by: string | null };
    waitedDays: number | null;
    resolution: {
      outcome: string;
      reason: string;
      decided: { at: string; by: string | null };
      operation: string | null;
    } | null;
  };
  people: ComparedPerson[];
}

const view = (handle: string, headers = DHO, now = NOW) =>
  bodyOf<PairView>(read(`${QUEUE}/${handle}`, headers, at(now)));

/** The handle of the pair in which this Person is the one registered last. */
async function pairOf(fullName: string, query = '') {
  const pair = (await pairs(query)).find(({ people }) => people[0]?.fullName === fullName);
  expect(pair).toBeDefined();
  return pair!.handle;
}

/** Years no other pair uses, so that no pair meets another. */
let nextYear = 1931;

/** Two Persons who may be the same individual, each at their own unit, and the pair's handle. */
async function raised(familyName: string): Promise<string> {
  const year = (nextYear += 1);
  await register(UNIT_B, `นางจันดี ${familyName}`, { year, village: OTHER_VILLAGE });
  await register(UNIT_A, `นางจันตี ${familyName}`, { year, houseNumber: '9/1' });
  return pairOf(`นางจันตี ${familyName}`);
}

describe('comparing the two records (Spec #4 stories 8, 20, 57)', () => {
  it('gives both in full, each as its own person page has it, and why the pair was raised', async () => {
    const handle = await raised('เทียบกัน');

    const pair = await view(handle, DHO, NOW + 2 * DAY);

    expect(pair.item).toEqual({
      origin: 'registration',
      state: 'open',
      opened: { at: new Date(NOW).toISOString(), by: 'เจ้าหน้าที่ pair-unit-a' },
      waitedDays: 2,
      resolution: null,
    });
    expect(pair.people.map(({ person }) => person.fullName)).toEqual([
      'นางจันตี เทียบกัน',
      'นางจันดี เทียบกัน',
    ]);
    expect(pair.people).toMatchObject([
      {
        person: {
          dwelling: { houseNumber: '9/1', village: { code: VILLAGE } },
          responsibleUnit: { serviceUnitId: UNIT_A_ID },
          adl: { state: 'assessed' },
          // No number is recorded until #13: only the answer given instead of one.
          nationalId: { answer: 'reason', reason: 'no_card' },
          careHistory: [{ responsibleUnit: { serviceUnitId: UNIT_A_ID } }],
        },
      },
      {
        person: {
          dwelling: { houseNumber: '1', village: { code: OTHER_VILLAGE } },
          responsibleUnit: { serviceUnitId: UNIT_B_ID },
        },
      },
    ]);
    // Each opens its own person page.
    for (const { handle: personHandle, person } of pair.people) {
      const page = await bodyOf<{ person: { fullName: string } }>(
        read(`${REGISTRY}/people/${personHandle}`, DHO),
      );
      expect(page.person.fullName).toBe(person.fullName);
    }
  });
});

const REASON = 'โทรถามทั้งสองหน่วยแล้ว เป็นพี่น้องกัน';

/** Decides that a pair is not the same Person. */
const mark = (handle: string, { reason = REASON, headers = DHO, dependencies = at(NOW) } = {}) =>
  send(`${QUEUE}/${handle}/not-the-same`, headers, { reason }, dependencies);

const flagOf = async (fullName: string, headers: Record<string, string>) =>
  (
    await bodyOf<{ people: { fullName: string; possibleDuplicate: boolean }[] }>(
      read(`${REGISTRY}/people`, headers),
    )
  ).people.find((person) => person.fullName === fullName)?.possibleDuplicate;

const openCount = async () =>
  (
    await bodyOf<{ possibleDuplicates: { open: number } }>(
      read(`${REGISTRY}/work-queues/counts`, DHO),
    )
  ).possibleDuplicates.open;

describe('marking a pair as not the same Person (Spec #4 stories 10–12, 58, 60)', () => {
  it('decides it with the reason, decider and time, and takes it off the open list and the flag off the Person', async () => {
    const handle = await raised('คนละคน');
    expect(await flagOf('นางจันตี คนละคน', UNIT_A)).toBe(true);
    const before = await openCount();

    const response = await mark(handle, { dependencies: at(NOW + DAY) });

    expect(response.status).toBe(200);
    expect((await view(handle)).item).toMatchObject({
      state: 'resolved',
      waitedDays: null,
      resolution: {
        outcome: 'not_same',
        reason: REASON,
        decided: { at: new Date(NOW + DAY).toISOString(), by: 'เจ้าหน้าที่ pair-dho' },
        operation: 'queue.mark-not-same',
      },
    });
    const names = async (query: string) =>
      (await pairs(query)).map(({ people }) => people[0]?.fullName);
    expect(await names('')).not.toContain('นางจันตี คนละคน');
    expect(await names('?state=resolved')).toContain('นางจันตี คนละคน');
    expect(await openCount()).toBe(before - 1);
    expect(await flagOf('นางจันตี คนละคน', UNIT_A)).toBe(false);
  });
});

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

const MARK = 'queue.mark-not-same';

const unavailableAudit: AppDependencies = {
  ...at(NOW),
  auditSink: {
    statementFor: (db) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
  },
};

describe('a decision that is refused changes nothing (Spec #4 stories 10, 17, 18, 120–123)', () => {
  it('is refused without a reason, and the refusal is audited', async () => {
    const handle = await raised('ไร้เหตุผล');

    expect(await codeOf(await mark(handle, { reason: '  ' }))).toEqual({
      status: 422,
      code: 'REASON_REQUIRED',
    });

    expect((await view(handle)).item.state).toBe('open');
    expect(await flagOf('นางจันตี ไร้เหตุผล', UNIT_A)).toBe(true);
    expect(await auditEntries(MARK)).toContainEqual(
      expect.objectContaining({
        outcome: 'refused',
        reason: 'REASON_REQUIRED',
        targetReference: expect.any(String),
      }),
    );
  });

  it('is refused when a colleague decided first, and the first decision stands', async () => {
    const handle = await raised('ตัดสินก่อน');
    expect((await mark(handle)).status).toBe(200);

    expect(await codeOf(await mark(handle, { reason: 'เหตุผลที่สอง' }))).toEqual({
      status: 409,
      code: 'ITEM_ALREADY_DECIDED',
    });

    expect((await view(handle)).item.resolution?.reason).toBe(REASON);
  });

  it('lets one of two decisions made at once through', async () => {
    const handle = await raised('ตัดสินพร้อมกัน');

    const answers = await Promise.all([mark(handle), mark(handle)]);

    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
  });

  it('is refused whole when the Audit Log cannot be written', async () => {
    const handle = await raised('บันทึกล่ม');

    expect((await mark(handle, { dependencies: unavailableAudit })).status).toBe(503);

    expect((await view(handle)).item.state).toBe('open');
    expect(await flagOf('นางจันตี บันทึกล่ม', UNIT_A)).toBe(true);
    // Neither record is shown while the read cannot be recorded.
    expect((await read(`${QUEUE}/${handle}`, DHO, unavailableAudit)).status).toBe(503);
  });

  it.each([
    ['the unit that registered one of them', 'หน่วยเอ', UNIT_A],
    ['a System Administrator', 'ผู้ดูแล', ADMIN],
  ])('is refused to %s, who cannot read the pair either', async (_, familyName, headers) => {
    const handle = await raised(familyName);

    expect((await read(`${QUEUE}/${handle}`, headers)).status).toBe(403);
    expect((await mark(handle, { headers })).status).toBe(403);
    expect((await view(handle)).item.state).toBe('open');
  });

  it("answers another session's handle as no such item", async () => {
    const handle = await raised('ต่างเซสชัน');
    const headers = as('pair-dho', 'session-2');

    const notFound = { status: 404, code: 'ITEM_NOT_FOUND' };
    expect(await codeOf(await read(`${QUEUE}/${handle}`, headers))).toEqual(notFound);
    expect(await codeOf(await mark(handle, { headers }))).toEqual(notFound);
  });

  it('is never made through the Data Quality Review queue, which does not hold pairs', async () => {
    const handle = await raised('คนละคิว');
    const review = `${REGISTRY}/work-queues/data-quality/${handle}`;

    const confirming = send(`${review}/confirmation`, DHO, { reason: REASON, version: null });

    expect(await codeOf(await read(review, DHO))).toEqual({ status: 404, code: 'ITEM_NOT_FOUND' });
    expect(await codeOf(await confirming)).toEqual({ status: 404, code: 'ITEM_NOT_FOUND' });
  });
});

describe('what is recorded of a pair (ADR-0013, ADR-0029; stories 120, 122)', () => {
  it('names the actor, the pair by reference and the reason, and no name', async () => {
    const handle = await raised('บันทึกตรวจ');
    const reason = 'เหตุผลเฉพาะของคู่นี้';

    await mark(handle, { reason });

    const entry = (await auditEntries(MARK)).find((found) => found.reason === reason);
    expect(entry).toMatchObject({
      actorId: DHO_STAFF_ID,
      outcome: 'granted',
      targetReference: expect.any(String),
    });
    expect(JSON.stringify(entry)).not.toContain('บันทึกตรวจ');
  });

  it('records that both Persons were read when they are compared', async () => {
    const handle = await raised('อ่านทั้งคู่');
    const readPersons = async () =>
      (await auditEntries('person.read')).filter((entry) => entry.actorId === DHO_STAFF_ID);
    const before = (await readPersons()).length;

    await view(handle);

    const added = (await readPersons()).slice(0, (await readPersons()).length - before);
    expect(new Set(added.map((entry) => entry.targetReference)).size).toBe(2);
  });
});

const IMPORTER_PERMISSIONS: ModulePermissions = {
  namespace: 'importer',
  actions: ['import'],
  roleGrants: { service_unit_staff: ['import'], district_health_office_staff: ['import'] },
};
const IMPORT = { moduleId: 'importer', action: 'import' };

/**
 * A test-only Module that raises pairs, as the migration tool and an import will, and notes
 * every pair it hears was decided (OI-40, ADR-0015).
 */
const importer: BackendModuleManifest = {
  ...exampleModule,
  moduleId: moduleIdSchema.parse('importer'),
  ownedTables: { prefix: 'importer_', tables: ['importer_heard'] },
  permissions: IMPORTER_PERMISSIONS,
  routes: new Hono<AppEnv>()
    .post(
      '/pairs',
      requirePermission(IMPORTER_PERMISSIONS, 'import', IMPORT, ['identity', 'residence']),
      async (c) => {
        const { person, mayBe, origin } = await c.req.json<{
          person: string;
          mayBe: string;
          origin: 'migration' | 'import_batch';
        }>();
        const idOf = async (handle: string) =>
          (await c.var.handles.resolve('person', handle)) ?? 'nobody';
        const { statements, aliases } = await registryContractOf(c).raisePossibleDuplicates(
          c.var.authorization,
          [
            {
              itemId: c.var.newId(),
              person: {
                personId: await idOf(person),
                sourceRecord: { system: 'ระบบสมมติ', recordId: 'SR-60' },
              },
              mayBe: { personId: await idOf(mayBe), sourceRecord: null },
              origin,
              opened: { at: new Date(c.var.now()).toISOString(), by: c.var.account.userId },
            },
          ],
        );
        await commitChange(c.env.DB, {
          changes: statements,
          audit: c.var.audit,
          entry: { ...IMPORT, outcome: 'granted' },
        });
        return c.json({ raised: true, aliases });
      },
    )
    .get('/heard', async (c) => {
      const { results } = await c.env.DB.prepare('SELECT heard FROM importer_heard').all<{
        heard: string;
      }>();
      return c.json({ heard: results.map((row) => row.heard) });
    }),
  eventSubscriptions: [
    {
      eventType: 'registry.possible-duplicate-resolved',
      handle: async (event) => [
        {
          sql: 'INSERT INTO importer_heard (heard) VALUES (?)',
          binds: [
            `${event.aggregateId} v${event.aggregateVersion} ${JSON.stringify(event.payload)}`,
          ],
        },
      ],
    },
  ],
};

const withImporter: AppDependencies = {
  ...at(NOW),
  modules: [...MODULES, importer],
  moduleStatuses: recordedStatuses(
    [...MODULES, importer],
    [
      ['registry', 'activated'],
      ['importer', 'activated'],
    ],
  ),
};

describe('a decided pair is announced (ADR-0013)', () => {
  it('tells subscribing Modules once that it was decided and how, and never who or why', async () => {
    const handle = await raised('ประกาศผล');
    await mark(handle);
    await mark(handle);
    const itemId = (await auditEntries(MARK)).find(
      (entry) => entry.outcome === 'granted',
    )!.targetReference;
    await env.DB.prepare('CREATE TABLE importer_heard (heard TEXT PRIMARY KEY)').run();

    // A run delivers a batch; how many events the tests before left waiting never matters.
    for (let run = 0; run < 4; run += 1) {
      await createScheduledHandler(withImporter)(
        createScheduledController(),
        env,
        createExecutionContext(),
      );
    }

    const { heard } = await bodyOf<{ heard: string[] }>(
      read(`${BASE}/api/modules/importer/heard`, DHO, withImporter),
    );
    expect(heard.filter((event) => event.startsWith(itemId!))).toEqual([
      `${itemId} v1 {"outcome":"not_same"}`,
    ]);
  });
});

const raise = (person: string, mayBe: string, { origin = 'import_batch', headers = DHO } = {}) =>
  send(`${BASE}/api/modules/importer/pairs`, headers, { person, mayBe, origin }, withImporter);

/** Two Persons whom registration never compared, for they were born years apart. */
async function apart(familyName: string) {
  return {
    one: await register(DHO, `นางสาวหนึ่ง ${familyName}`, { year: 1920 }),
    other: await register(DHO, `นางสาวสอง ${familyName}`, { year: 1970 }),
  };
}

describe('pairs an import or the migration raises through the Public Contract (Spec #4 story 56)', () => {
  it.each(['import_batch', 'migration'])(
    'are listed with where they came from: %s',
    async (origin) => {
      const { one, other } = await apart(`จาก${origin}`);

      expect((await raise(one, other, { origin })).status).toBe(200);

      const pair = (await pairs()).find(
        ({ people }) => people[0]?.fullName === `นางสาวหนึ่ง จาก${origin}`,
      );
      expect(pair).toMatchObject({ origin, people: [{}, { fullName: `นางสาวสอง จาก${origin}` }] });
      expect((await view(pair!.handle)).item).toMatchObject({
        origin,
        opened: { by: 'เจ้าหน้าที่ pair-dho' },
      });
      // The record in another system is said of the Person it came from, and of no other.
      expect((await view(pair!.handle)).people).toMatchObject([
        { sourceRecord: { system: 'ระบบสมมติ', recordId: 'SR-60' } },
        { sourceRecord: null },
      ]);
    },
  );

  it('are raised once while open, whichever of the two is named first', async () => {
    const { one, other } = await apart('ยกครั้งเดียว');
    const before = await openCount();

    await raise(one, other);
    await raise(one, other);
    await raise(other, one, { origin: 'migration' });

    expect(await openCount()).toBe(before + 1);
  });

  it('are never raised again once marked as not the same Person, either way round', async () => {
    const { one, other } = await apart('ไม่ยกอีก');
    await raise(one, other);
    await mark(await pairOf('นางสาวหนึ่ง ไม่ยกอีก'));
    const before = await openCount();

    expect((await raise(one, other)).status).toBe(200);
    expect((await raise(other, one, { origin: 'migration' })).status).toBe(200);

    expect(await openCount()).toBe(before);
    // Only the pair is settled: either may still be someone else.
    const third = await register(DHO, 'นางสาวสาม ไม่ยกอีก', { year: 1990 });
    await raise(one, third);
    expect(await openCount()).toBe(before + 1);
  });

  it('are refused for a Person the caller cannot reach, and for one Person paired with themselves', async () => {
    const mine = await register(UNIT_A, 'นางสาวหนึ่ง เกินขอบเขต', { year: 1921 });
    const before = await openCount();
    const refused = { status: 400, code: 'INVALID_CONTRACT_QUERY' };

    expect(await codeOf(await raise(mine, 'no-such-handle', { headers: UNIT_A }))).toEqual(refused);
    expect(await codeOf(await raise('no-such-handle', mine, { headers: UNIT_A }))).toEqual(refused);
    expect(await codeOf(await raise(mine, mine, { headers: UNIT_A }))).toEqual(refused);

    expect(await openCount()).toBe(before);
  });
});

describe('pairs raised by a merged-away Person ID (BEH-018, #113)', () => {
  it('are about the Canonical Person ID, and the Module is told it used an alias', async () => {
    const { one } = await apart('คู่ถูกรวม');
    await register(DHO, 'นางสาวสาม คู่ยืนอยู่', { year: 1945 });
    const third = await register(DHO, 'นางสาวสี่ คู่ใหม่', { year: 1995 });
    const id = await recordedIdOf(env.DB, 'person', 'นางสาวหนึ่ง คู่ถูกรวม');
    const aliasOf = await mergeAway(env.DB, 'person', 'นางสาวหนึ่ง คู่ถูกรวม', 'นางสาวสาม คู่ยืนอยู่');

    expect(await bodyOf(raise(third, one))).toEqual({
      raised: true,
      aliases: [{ kind: 'person', id, aliasOf }],
    });

    expect((await view(await pairOf('นางสาวสี่ คู่ใหม่'))).people).toMatchObject([
      { person: { fullName: 'นางสาวสี่ คู่ใหม่' } },
      { person: { fullName: 'นางสาวสาม คู่ยืนอยู่' } },
    ]);
  });

  it('are refused for a Person and their own alias: they are one individual already', async () => {
    const { one, other } = await apart('คู่ตัวเอง');
    await mergeAway(env.DB, 'person', 'นางสาวหนึ่ง คู่ตัวเอง', 'นางสาวสอง คู่ตัวเอง');
    const before = await openCount();

    expect(await codeOf(await raise(one, other))).toEqual({
      status: 400,
      code: 'INVALID_CONTRACT_QUERY',
    });
    expect(await openCount()).toBe(before);
  });

  it('are not raised again while open, or once marked not the same, under either ID', async () => {
    const { one, other } = await apart('คู่ก่อนรวม');
    const canonical = await register(DHO, 'นางสาวสาม คู่หลังรวม', { year: 1945 });
    await raise(one, other);
    await mergeAway(env.DB, 'person', 'นางสาวหนึ่ง คู่ก่อนรวม', 'นางสาวสาม คู่หลังรวม');
    const before = await openCount();

    await raise(one, other);
    await raise(other, canonical);
    expect(await openCount()).toBe(before);

    await mark(await pairOf('นางสาวหนึ่ง คู่ก่อนรวม'));
    await raise(one, other);
    await raise(other, canonical);
    expect(await openCount()).toBe(before - 1);
  });
});

describe('working the list one pair after another (Spec #4 stories 6, 9)', () => {
  const lastNames = async (query: string) =>
    (await pairs(query)).flatMap(({ people }) => people[0]?.fullName ?? []);

  it('is filtered by where either Person lives and by who holds either', async () => {
    // One in village 1 held by unit A, the other in village 2 held by unit B.
    await raised('กรองคู่');
    const mine = async (query: string) =>
      (await lastNames(query)).filter((name) => name === 'นางจันตี กรองคู่').length;

    for (const query of [
      `?subdistrict=${SUBDISTRICT}`,
      `?village=${VILLAGE}`,
      `?village=${OTHER_VILLAGE}`,
      `?unit=${UNIT_A_ID}`,
      `?unit=${UNIT_B_ID}`,
      `?village=${OTHER_VILLAGE}&unit=${UNIT_B_ID}`,
    ]) {
      expect([query, await mine(query)]).toEqual([query, 1]);
    }
    for (const query of [
      '?subdistrict=990199',
      '?unit=unassigned',
      // Neither of the two both lives there and is held by that unit.
      `?village=${OTHER_VILLAGE}&unit=${UNIT_A_ID}`,
    ]) {
      expect([query, await mine(query)]).toEqual([query, 0]);
    }
    expect((await read(`${QUEUE}?type=registry.any`, DHO)).status).toBe(400);
  });

  it('says where a pair stands, then, once decided, which one followed it', async () => {
    for (const [index, name] of ['ลำดับหนึ่ง', 'ลำดับสอง', 'ลำดับสาม'].entries()) {
      const year = 1900 + index;
      await register(UNIT_A, `นางแก้วมา ${name}`, { year });
      await register(UNIT_A, `นางแก้วมี ${name}`, { year, now: NOW + (index + 1) * 1000 });
    }
    const handle = await pairOf('นางแก้วมี ลำดับสอง');
    const placeOf = () =>
      bodyOf<{ page: number; index: number; listed: boolean }>(
        read(`${QUEUE}/${handle}/place`, DHO),
      );
    const whoIsAt = async ({ page, index }: { page: number; index: number }) =>
      (await bodyOf<{ items: ListedPair[] }>(read(`${QUEUE}?page=${page}`, DHO))).items[index]
        ?.people[0]?.fullName;

    const before = await placeOf();
    expect(before.listed).toBe(true);
    expect(await whoIsAt(before)).toBe('นางแก้วมี ลำดับสอง');
    await mark(handle);

    const after = await placeOf();
    expect(after.listed).toBe(false);
    expect(await whoIsAt(after)).toBe('นางแก้วมี ลำดับสาม');
    expect((await read(`${QUEUE}/${handle}/place`, UNIT_A)).status).toBe(403);
  });
});

describe('a pair opens from the person page (Spec #4 story 13)', () => {
  const duplicatesOn = async (fullName: string, headers: Record<string, string>) => {
    const { people } = await bodyOf<{ people: { handle: string; fullName: string }[] }>(
      read(`${REGISTRY}/people`, headers),
    );
    const handle = people.find((person) => person.fullName === fullName)?.handle;
    const { person } = await bodyOf<{
      person: { openItems: { kind: string; mayBe?: { review: string | null }[] }[] };
    }>(read(`${REGISTRY}/people/${handle}`, headers));
    return person.openItems.find((item) => item.kind === 'possible_duplicate');
  };

  it('gives the office the handle of each pair, and the unit none', async () => {
    await raised('เปิดจากหน้า');
    await register(UNIT_A, 'นางบุญมี หน่วยเดียว', { year: 1910 });
    await register(UNIT_A, 'นางบุญมา หน่วยเดียว', { year: 1910 });

    const [other] = (await duplicatesOn('นางจันตี เปิดจากหน้า', DHO))?.mayBe ?? [];

    expect((await view(other!.review!)).people[0]?.person.fullName).toBe('นางจันตี เปิดจากหน้า');
    expect((await duplicatesOn('นางบุญมา หน่วยเดียว', UNIT_A))?.mayBe).toMatchObject([
      { fullName: 'นางบุญมี หน่วยเดียว', review: null },
    ]);
  });
});

describe('a Person in two queues at once (Spec #4 story 14)', () => {
  it('carries the possible-duplicate flag in the Unassigned queue too, until it is decided', async () => {
    const registerUnassigned = async (fullName: string) =>
      bodyOf(
        registeringAnyway((body) => send(`${REGISTRY}/people`, DHO, body), {
          ...named(fullName),
          sex: 'female',
          dateOfBirth: { precision: 'year', year: 1911 },
          dwelling: { houseNumber: '5', villageCode: VILLAGE },
          nationalId: { answer: 'reason', reason: 'no_card' },
          adl: { totalScore: 5, carriedOutOn: '2026-12-01' },
          responsibleUnit: { kind: 'unassigned' },
        }),
        201,
      );
    const flags = async () =>
      (
        await bodyOf<{ people: { fullName: string; possibleDuplicate: boolean }[] }>(
          read(`${REGISTRY}/work-queues/unassigned`, DHO),
        )
      ).people.map(({ fullName, possibleDuplicate }) => [fullName, possibleDuplicate]);
    await registerUnassigned('นางสายใจ สองคิว');
    await registerUnassigned('นางสายใย สองคิว');

    expect(await flags()).toEqual(
      expect.arrayContaining([
        ['นางสายใจ สองคิว', false],
        ['นางสายใย สองคิว', true],
      ]),
    );
    await mark(await pairOf('นางสายใย สองคิว'));
    expect(await flags()).toContainEqual(['นางสายใย สองคิว', false]);
  });
});

describe('a permission taken away (Spec #4 story 123)', () => {
  it('refuses the decision on the next request, and the pair stays open', async () => {
    const userId = '0b9f6a2e-0000-4000-8000-0000000060a6';
    await seedAccount(env.DB, {
      userId,
      displayName: 'เจ้าหน้าที่ สสอ. ถูกถอนสิทธิ์',
      status: 'approved',
      issuer: 'test',
      subject: 'pair-revoked',
      roles: [{ role: 'district_health_office_staff' }],
    });
    const revoked = as('pair-revoked');
    await raised('ถอนสิทธิ์');
    const { items } = await bodyOf<{ items: ListedPair[] }>(
      read(`${QUEUE}?sort=newest&village=${OTHER_VILLAGE}`, revoked),
    );
    const { handle } = items.find(({ people }) => people[0]?.fullName === 'นางจันตี ถอนสิทธิ์')!;

    await env.DB.prepare('DELETE FROM platform_role_assignment WHERE user_id = ?')
      .bind(userId)
      .run();

    expect(await codeOf(await mark(handle, { headers: revoked }))).toEqual({
      status: 403,
      code: 'FORBIDDEN',
    });
    expect(await flagOf('นางจันตี ถอนสิทธิ์', UNIT_A)).toBe(true);
  });
});
