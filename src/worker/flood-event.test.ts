import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp, type AppDependencies } from './app';
import { MODULES } from './modules';
import type { ModuleActivationStatus } from '@shared/schemas/modules';
import type { RecordedEvent } from './platform/outbox/outbox';
import { createScheduledHandler } from './scheduled';
import { seedAccount } from './test/accounts';
import { exampleModule, setExampleOpenEvents } from './test/example-module';
import { recordEnrollment } from './test/flood';
import { recordStatus, registeringAnyway } from './test/registry';

/**
 * Declaring a Flood Event (#27; Spec #2), through the Worker HTTP API against Local
 * D1. Synthetic Data only (ADR-0018): every name and code is made up, in a synthetic
 * district that is not Song (BEH-058).
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const EVENTS = `${BASE}/api/modules/flood/events`;
const NOW = Date.parse('2026-12-15T03:00:00.000Z');

const as = (subject: string) => ({ 'X-Test-Identity': `test|${subject}`, 'X-Test-Session': 's1' });
const COORDINATOR = as('flood-coordinator');
const DHO = as('flood-dho');
const UNIT_A = as('flood-unit-a');
const UNIT_B = as('flood-unit-b');
const ADMIN = as('flood-admin');

const UNIT_A_ID = 'SU-T27-A';
const UNIT_B_ID = 'SU-T27-B';

const statuses = (flood: ModuleActivationStatus): AppDependencies['moduleStatuses'] => ({
  read: async () =>
    new Map<string, ModuleActivationStatus>([
      ['registry', 'activated'],
      ['flood', flood],
    ]),
});

const dependencies: AppDependencies = {
  now: () => NOW,
  modules: MODULES,
  moduleStatuses: statuses('activated'),
};

const read = (url: string, headers: Record<string, string>, extra: AppDependencies = {}) =>
  createApp({ ...dependencies, ...extra }).request(url, { headers }, env);

function send(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  extra: AppDependencies = {},
) {
  return createApp({ ...dependencies, ...extra }).request(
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

async function codeOf(response: Response) {
  return ((await response.json()) as { error: { code: string } }).error.code;
}

/** The synthetic subdistricts, each with its villages by number. */
const PLACES = [
  { code: '990127', name: 'ทดสอบน้ำ', villages: ['บ้านน้ำหนึ่ง', 'บ้านน้ำสอง', 'บ้านน้ำสาม'] },
  { code: '990128', name: 'ทดสอบฝั่ง', villages: ['บ้านฝั่งหนึ่ง', 'บ้านฝั่งสอง'] },
  { code: '990129', name: 'ทดสอบดอน', villages: [] },
] as const;

beforeAll(async () => {
  for (const [index, subject, roles, permissionSets] of [
    [1, 'flood-coordinator', [{ role: 'district_health_office_staff' }], ['event_coordinator']],
    [2, 'flood-dho', [{ role: 'district_health_office_staff' }], []],
    [3, 'flood-unit-a', [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }], []],
    [4, 'flood-unit-b', [{ role: 'service_unit_staff', serviceUnitId: UNIT_B_ID }], []],
    [5, 'flood-admin', [{ role: 'system_administrator' }], ['audit_viewer']],
  ] as const) {
    await seedAccount(env.DB, {
      userId: `0b9f6a2e-0000-4000-8000-0000000027a${index}`,
      displayName: `ผู้ใช้สมมติ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [...roles],
      permissionSets: [...permissionSets],
    });
  }
  const masterData = async (path: string, body: unknown) =>
    expect((await send(`${REGISTRY}/master-data${path}`, ADMIN, body)).status).toBe(201);
  for (const { code, name, villages } of PLACES) {
    await masterData('/subdistricts', { code, name });
    for (const [index, village] of villages.entries()) {
      await masterData('/villages', {
        subdistrictCode: code,
        villageNumber: index + 1,
        name: village,
      });
    }
  }
  for (const serviceUnitId of [UNIT_A_ID, UNIT_B_ID]) {
    await masterData('/service-units', {
      serviceUnitId,
      name: `หน่วยทดสอบ ${serviceUnitId}`,
      kind: 'health_promoting_hospital',
    });
  }
});

describe('the Flood Module behind its manifest and activation', () => {
  it.each([
    ['Service Unit Staff', UNIT_A],
    ['District Health Office Staff', DHO],
  ])('lists open and closed Flood Events to %s, none yet', async (_who, headers) => {
    const response = await read(EVENTS, headers);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ open: [], closed: [] });
  });

  it('refuses a System Administrator, whose work is not with people', async () => {
    const response = await read(EVENTS, ADMIN);

    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe('FORBIDDEN');
  });
});

interface ListedEvent {
  eventId: string;
  name: string;
  area: string;
  startedAt: string;
  declaredAt: string;
  declaredBy: string | null;
}

async function listed(headers = DHO) {
  const response = await read(EVENTS, headers);
  expect(response.status).toBe(200);
  return (await response.json()) as { open: ListedEvent[]; closed: ListedEvent[] };
}

/** A declaration over this area; every other fact is sound unless a test says otherwise. */
const declaration = (
  area: { subdistrictCodes?: string[]; villageCodes?: string[] },
  over: Record<string, unknown> = {},
) => ({
  name: 'น้ำท่วมสมมติ',
  startedAt: '2026-12-14T23:00:00.000Z',
  area: { subdistrictCodes: [], villageCodes: [], ...area },
  ...over,
});

/** Closes every open event, as closing will (#37). Test arrangement only: nothing closes one yet. */
const closeAll = () =>
  env.DB.prepare(
    "UPDATE flood_event SET closed_at = '2026-12-15T02:30:00.000Z', closed_by = 'test' WHERE closed_at IS NULL",
  ).run();

interface AuditEntry {
  outcome: string;
  reason?: string;
  targetReference?: string;
}

/** The Flood Module's Audit Log entries, read through the Audit Viewer. */
async function audited(filters: Record<string, string>): Promise<AuditEntry[]> {
  const response = await send(`${BASE}/api/audit/search`, ADMIN, {
    filters: { moduleId: 'flood', ...filters },
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as { entries: AuditEntry[] }).entries;
}

describe('choosing and previewing an area before declaring', () => {
  const preview = (area: Parameters<typeof declaration>[0], headers = COORDINATOR) =>
    send(`${EVENTS}/preview`, headers, declaration(area, {}).area);

  /** Registers a Person in a village; DHO chooses the unit, or leaves them Unassigned. */
  async function register(
    fullName: string,
    dwelling: Record<string, unknown>,
    responsibleUnit: unknown = { kind: 'unit', serviceUnitId: UNIT_A_ID },
    birthYear = 1950,
  ): Promise<string> {
    const response = await registeringAnyway((body) => send(`${REGISTRY}/people`, DHO, body), {
      fullName,
      sex: 'female',
      dateOfBirth: { precision: 'year', year: birthYear },
      dwelling,
      nationalId: { answer: 'reason', reason: 'no_card' },
      adl: { totalScore: 3, carriedOutOn: '2026-12-13' },
      responsibleUnit,
    });
    expect(response.status).toBe(201);
    return ((await response.json()) as { handle: string }).handle;
  }

  it('offers the subdistricts of master data with their villages', async () => {
    const response = await read(`${EVENTS}/area-options`, COORDINATOR);

    expect(response.status).toBe(200);
    const { subdistricts } = (await response.json()) as { subdistricts: unknown[] };
    expect(subdistricts).toContainEqual({
      code: '990128',
      name: 'ทดสอบฝั่ง',
      villages: [
        { code: '99012801', villageNumber: 1, name: 'บ้านฝั่งหนึ่ง' },
        { code: '99012802', villageNumber: 2, name: 'บ้านฝั่งสอง' },
      ],
    });
  });

  it('says an area holds no registered people, and what it is called', async () => {
    const response = await preview({ villageCodes: ['99012802'] });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      area: 'ต.ทดสอบฝั่ง ม.2 บ้านฝั่งสอง',
      people: 0,
      enrolled: { people: 0, dwellings: 0 },
      dwellingsNotAssessed: 0,
      unassigned: 0,
      medicalDevice: { dependent: 0, notRecorded: 0 },
    });
  });

  it('counts everyone living in the area: homes not assessed, nobody responsible, devices relied on or not recorded', async () => {
    const home = { houseNumber: '27/1', villageCode: '99012701' };
    const relying = await register('นางสมมติ น้ำใช้อุปกรณ์', home);
    expect(
      (
        await send(`${REGISTRY}/people/${relying}/devices`, DHO, {
          device: 'oxygen_concentrator',
        })
      ).status,
    ).toBe(201);
    // Lives in the same Dwelling, so the two of them are one home to assess.
    const chosen = await read(`${REGISTRY}/dwellings?village=99012701`, DHO);
    const { dwellings } = (await chosen.json()) as { dwellings: { handle: string }[] };
    const none = await register('นายสมมติ น้ำไม่ใช้อุปกรณ์', { handle: dwellings[0]!.handle });
    expect((await send(`${REGISTRY}/people/${none}/no-device`, DHO, {})).status).toBe(201);
    await register(
      'นางสมมติ น้ำไม่มีหน่วย',
      { houseNumber: '27/2', villageCode: '99012702' },
      { kind: 'unassigned' },
    );
    // Outside the area, or no longer counted as living in it.
    await register('นายสมมติ น้ำนอกพื้นที่', { houseNumber: '27/3', villageCode: '99012703' });
    await register('นางสมมติ น้ำเสียชีวิต', { houseNumber: '27/4', villageCode: '99012701' });
    await recordStatus(env.DB, 'นางสมมติ น้ำเสียชีวิต', { kind: 'vital', status: 'deceased' });
    await register('นายสมมติ น้ำย้ายออก', { houseNumber: '27/5', villageCode: '99012701' });
    await recordStatus(env.DB, 'นายสมมติ น้ำย้ายออก', {
      kind: 'registration',
      status: 'moved_out',
    });

    const response = await preview({ villageCodes: ['99012701', '99012702'] });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      area: 'ต.ทดสอบน้ำ ม.1 บ้านน้ำหนึ่ง, ม.2 บ้านน้ำสอง',
      people: 3,
      enrolled: { people: 0, dwellings: 0 },
      dwellingsNotAssessed: 2,
      unassigned: 1,
      medicalDevice: { dependent: 1, notRecorded: 1 },
    });
  });

  it('counts the people enrolled in Flood now, and their Dwellings, apart from the rest', async () => {
    const home = { houseNumber: '28/1', villageCode: '99012801' };
    await register('นางสมมติ ฝั่งลงทะเบียน', home);
    await register('นายสมมติ ฝั่งเลิกลงทะเบียน', home);
    await register('นางสมมติ ฝั่งไม่ลงทะเบียน', home);
    const from = '2026-12-01T00:00:00.000Z';
    await recordEnrollment(env.DB, 'นางสมมติ ฝั่งลงทะเบียน', { from });
    await recordEnrollment(env.DB, 'นายสมมติ ฝั่งเลิกลงทะเบียน', {
      from,
      to: '2026-12-10T00:00:00.000Z',
    });

    const response = await preview({ villageCodes: ['99012801'] });

    expect(await response.json()).toMatchObject({
      people: 3,
      enrolled: { people: 1, dwellings: 1 },
    });
  });

  it('refuses an area that overlaps an open event, as declaring it would be', async () => {
    await closeAll();
    const open = declaration({ subdistrictCodes: ['990128'] }, { name: 'น้ำท่วมเปิดอยู่' });
    expect((await send(EVENTS, COORDINATOR, open)).status).toBe(201);

    const response = await preview({ villageCodes: ['99012701', '99012801'] });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: { code: 'AREA_OVERLAPS', details: { events: ['น้ำท่วมเปิดอยู่'] } },
    });
    await closeAll();
  });

  it('refuses a place master data does not hold, and an area with no place', async () => {
    const unknown = await preview({ villageCodes: ['99012799'] });
    expect(unknown.status).toBe(422);
    expect(await codeOf(unknown)).toBe('PLACE_NOT_FOUND');

    const empty = await preview({});
    expect(empty.status).toBe(400);
    expect(await codeOf(empty)).toBe('VALIDATION_ERROR');
  });

  it.each([
    ['District Health Office Staff without the Event Coordinator permission', DHO],
    ['Service Unit Staff', UNIT_A],
    ['a System Administrator', ADMIN],
  ])('is refused to %s', async (_who, headers) => {
    for (const response of [
      await read(`${EVENTS}/area-options`, headers),
      await preview({ villageCodes: ['99012701'] }, headers),
    ]) {
      expect(response.status).toBe(403);
      expect(await codeOf(response)).toBe('FORBIDDEN');
    }
  });

  it('counts an area with more people than one page of the registry holds', async () => {
    const homes = Array.from({ length: 101 }, (_, index) => `28/2-${index + 1}`);
    for (const [index, houseNumber] of homes.entries()) {
      // Born in different years, so none is stopped as a possible duplicate of the rest.
      const dwelling = { houseNumber, villageCode: '99012802' };
      await register('นายสมมติ ฝั่งหลายคน', dwelling, undefined, 1901 + index);
    }

    const response = await preview({ villageCodes: ['99012802'] });

    expect(await response.json()).toMatchObject({
      people: 101,
      dwellingsNotAssessed: 101,
      medicalDevice: { dependent: 0, notRecorded: 101 },
    });
  });
});

describe('declaring a Flood Event', () => {
  beforeEach(async () => {
    await closeAll();
  });

  it('opens it under its name, from an earlier start, over a whole subdistrict and single villages', async () => {
    const response = await send(
      EVENTS,
      COORDINATOR,
      declaration(
        { subdistrictCodes: ['990127'], villageCodes: ['99012802'] },
        { name: 'น้ำท่วมสมมติ ธันวาคม' },
      ),
    );

    expect(response.status).toBe(201);
    const { open } = await listed(UNIT_B);
    expect(open).toEqual([
      {
        eventId: expect.any(String) as string,
        name: 'น้ำท่วมสมมติ ธันวาคม',
        area: 'ต.ทดสอบน้ำ ทั้งตำบล · ต.ทดสอบฝั่ง ม.2 บ้านฝั่งสอง',
        startedAt: '2026-12-14T23:00:00.000Z',
        declaredAt: '2026-12-15T03:00:00.000Z',
        declaredBy: 'ผู้ใช้สมมติ flood-coordinator',
      },
    ]);
  });

  it.each([
    ['District Health Office Staff without the Event Coordinator permission', DHO],
    ['Service Unit Staff', UNIT_A],
    ['a System Administrator', ADMIN],
  ])('is refused to %s, and the attempt is recorded', async (_who, headers) => {
    const before = await audited({ action: 'event.declare', outcome: 'refused' });

    const response = await send(EVENTS, headers, declaration({ subdistrictCodes: ['990127'] }));

    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe('FORBIDDEN');
    expect((await listed()).open).toEqual([]);
    const after = await audited({ action: 'event.declare', outcome: 'refused' });
    expect(after.length).toBe(before.length + 1);
  });

  it('tells each reader whether they may declare', async () => {
    const mayDeclare = async (headers: Record<string, string>) =>
      ((await (await read(EVENTS, headers)).json()) as { mayDeclare: boolean }).mayDeclare;

    expect(await mayDeclare(COORDINATOR)).toBe(true);
    expect(await mayDeclare(DHO)).toBe(false);
    expect(await mayDeclare(UNIT_A)).toBe(false);
  });

  it('may start at this very moment, but never later by the server clock', async () => {
    const now = await send(
      EVENTS,
      COORDINATOR,
      declaration({ villageCodes: ['99012701'] }, { startedAt: '2026-12-15T10:00:00.000+07:00' }),
    );
    expect(now.status).toBe(201);
    expect((await listed()).open).toMatchObject([{ startedAt: '2026-12-15T03:00:00.000Z' }]);

    const later = await send(
      EVENTS,
      COORDINATOR,
      declaration({ villageCodes: ['99012702'] }, { startedAt: '2026-12-15T03:00:00.001Z' }),
    );
    expect(later.status).toBe(422);
    expect(await codeOf(later)).toBe('START_IN_FUTURE');
    expect((await listed()).open).toHaveLength(1);
  });

  it('keeps the start to the minute, as it is entered, so no status of that minute comes before it', async () => {
    const response = await send(
      EVENTS,
      COORDINATOR,
      declaration({ villageCodes: ['99012701'] }, { startedAt: '2026-12-15T02:59:30.500Z' }),
    );
    expect(response.status).toBe(201);
    expect((await listed()).open).toMatchObject([{ startedAt: '2026-12-15T02:59:00.000Z' }]);
  });

  it.each([
    [
      'a subdistrict master data does not hold',
      { subdistrictCodes: ['990127', '990199'] },
      'PLACE_NOT_FOUND',
    ],
    ['a village master data does not hold', { villageCodes: ['99012799'] }, 'PLACE_NOT_FOUND'],
    [
      'a subdistrict with no villages recorded, which would cover nobody',
      { subdistrictCodes: ['990127', '990129'] },
      'SUBDISTRICT_WITHOUT_VILLAGES',
    ],
  ])('is refused whole over %s', async (_label, area, code) => {
    const response = await send(EVENTS, COORDINATOR, declaration(area));

    expect(response.status).toBe(422);
    expect(await codeOf(response)).toBe(code);
    expect((await listed()).open).toEqual([]);
  });

  it.each([
    ['no name', { name: '   ' }],
    ['no place', { area: { subdistrictCodes: [], villageCodes: [] } }],
    ['no start time', { startedAt: undefined }],
  ])('is refused with %s', async (_label, over) => {
    const response = await send(
      EVENTS,
      COORDINATOR,
      declaration({ subdistrictCodes: ['990127'] }, over),
    );

    expect(response.status).toBe(400);
    expect(await codeOf(response)).toBe('VALIDATION_ERROR');
    expect((await listed()).open).toEqual([]);
  });
});

describe('a declaration grants nobody more access (BEH-041)', () => {
  it("leaves another unit's account, and the people it reaches, as they were", async () => {
    await closeAll();
    const registered = await send(`${REGISTRY}/people`, UNIT_A, {
      fullName: 'นางสมมติ ดอนของหน่วยเอ',
      sex: 'female',
      dateOfBirth: { precision: 'year', year: 1950 },
      dwelling: { houseNumber: '27/9', villageCode: '99012703' },
      nationalId: { answer: 'reason', reason: 'no_card' },
      adl: { totalScore: 3, carriedOutOn: '2026-12-13' },
    });
    expect(registered.status).toBe(201);
    const reachOf = async (headers: Record<string, string>) => {
      const me = await (await read(`${BASE}/api/me`, headers)).json();
      const list = await (await read(`${REGISTRY}/people`, headers)).json();
      return { me, people: (list as { people: { fullName: string }[] }).people };
    };
    expect((await reachOf(UNIT_A)).people).not.toEqual([]);
    const before = await reachOf(UNIT_B);

    const declared = await send(EVENTS, COORDINATOR, declaration({ villageCodes: ['99012703'] }));
    expect(declared.status).toBe(201);

    expect(await reachOf(UNIT_B)).toEqual(before);
    expect(before.people).toEqual([]);
  });
});

describe('two open Flood Events never share a village', () => {
  beforeEach(async () => {
    await closeAll();
  });

  const declare = (name: string, area: Parameters<typeof declaration>[0]) =>
    send(EVENTS, COORDINATOR, declaration(area, { name }));

  it('refuses a declaration that overlaps an open event, naming that event', async () => {
    expect((await declare('น้ำท่วมแรก', { subdistrictCodes: ['990127'] })).status).toBe(201);

    const second = await declare('น้ำท่วมซ้อน', { villageCodes: ['99012703', '99012801'] });

    expect(second.status).toBe(409);
    expect(await second.json()).toMatchObject({
      error: { code: 'AREA_OVERLAPS', details: { events: ['น้ำท่วมแรก'] } },
    });
    expect((await listed()).open.map(({ name }) => name)).toEqual(['น้ำท่วมแรก']);
  });

  it('allows one beside it, and one over the area of an event that is closed', async () => {
    expect((await declare('น้ำท่วมแรก', { subdistrictCodes: ['990127'] })).status).toBe(201);
    expect((await declare('น้ำท่วมข้างกัน', { subdistrictCodes: ['990128'] })).status).toBe(201);
    await closeAll();

    expect((await declare('น้ำท่วมรอบใหม่', { subdistrictCodes: ['990127'] })).status).toBe(201);
    const { open, closed } = await listed();
    expect(open.map(({ name }) => name)).toEqual(['น้ำท่วมรอบใหม่']);
    expect(closed.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['น้ำท่วมแรก', 'น้ำท่วมข้างกัน']),
    );
  });

  it('lets only one of two declarations made at once stand, and names it to the other', async () => {
    for (let round = 1; round <= 5; round += 1) {
      await closeAll();
      const [first, second] = [`น้ำท่วมพร้อมกันก ${round}`, `น้ำท่วมพร้อมกันข ${round}`];

      const answers = await Promise.all([
        declare(first, { subdistrictCodes: ['990127'] }),
        declare(second, { villageCodes: ['99012702', '99012802'] }),
      ]);

      expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
      const { open } = await listed();
      expect(open).toHaveLength(1);
      expect(await answers.find(({ status }) => status === 409)?.json()).toMatchObject({
        error: { code: 'AREA_OVERLAPS', details: { events: [open[0]?.name] } },
      });
    }
  });
});

describe('a declaration is saved whole or not at all (BEH-048, BEH-047)', () => {
  beforeEach(async () => {
    await closeAll();
  });

  /** The example Module, listening for declarations: what the outbox delivers next. */
  async function delivered(): Promise<RecordedEvent[]> {
    const received: RecordedEvent[] = [];
    const listener = {
      ...exampleModule,
      eventSubscriptions: [
        {
          eventType: 'flood.event-declared',
          handle: async (event: RecordedEvent) => {
            received.push(event);
            return [];
          },
        },
      ],
    };
    const tick = createScheduledHandler({
      ...dependencies,
      modules: [...MODULES, listener],
      moduleStatuses: {
        read: async () => new Map<string, ModuleActivationStatus>([['example', 'activated']]),
      },
    });
    // Enough runs to pass every event the arrangement left waiting: one run takes 50.
    for (let run = 0; run < 10; run += 1) {
      await tick(createScheduledController(), env, createExecutionContext());
    }
    return received;
  }

  it('writes the event, its audit entry and its Domain Event together, naming no place or person', async () => {
    await delivered();
    const response = await send(EVENTS, COORDINATOR, declaration({ subdistrictCodes: ['990127'] }));
    expect(response.status).toBe(201);
    const { eventId } = (await response.json()) as { eventId: string };

    expect((await listed()).open).toMatchObject([{ eventId }]);
    const entries = await audited({ action: 'event.declare', outcome: 'granted' });
    expect(entries.filter((entry) => entry.targetReference === eventId)).toHaveLength(1);
    expect(await delivered()).toMatchObject([
      { eventType: 'flood.event-declared', aggregateId: eventId, aggregateVersion: 1, payload: {} },
    ]);
  });

  it.each([
    [
      'cannot be reached',
      () => {
        throw new Error('unavailable');
      },
    ],
    [
      'fails as the change is written',
      (db: D1Database) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
    ],
  ])('declares nothing when the Audit Log %s', async (_label, statementFor) => {
    await delivered();

    const response = await send(
      EVENTS,
      COORDINATOR,
      declaration({ subdistrictCodes: ['990127'] }),
      {
        auditSink: { statementFor },
      },
    );

    expect(response.status).toBe(503);
    expect(await codeOf(response)).toBe('AUDIT_UNAVAILABLE');
    expect((await listed()).open).toEqual([]);
    expect(await delivered()).toEqual([]);
  });
});

describe('the open-event strip', () => {
  beforeEach(async () => {
    await closeAll();
    setExampleOpenEvents([]);
  });

  const strip = async (headers: Record<string, string>, extra: AppDependencies = {}) =>
    (await (await read(`${BASE}/api/open-events`, headers, extra)).json()) as {
      entries: Record<string, unknown>[];
      incomplete: boolean;
    };

  it.each([
    ['Service Unit Staff, who open its page from it', UNIT_B, true],
    ['District Health Office Staff', DHO, true],
    ['a System Administrator, with no link', ADMIN, false],
  ])('names an open Flood Event and its area to %s', async (_who, headers, opens) => {
    const declared = await send(EVENTS, COORDINATOR, declaration({ villageCodes: ['99012801'] }));
    const { eventId } = (await declared.json()) as { eventId: string };

    expect(await strip(headers)).toEqual({
      entries: [
        {
          moduleId: 'flood',
          key: eventId,
          name: 'น้ำท่วมสมมติ',
          area: 'ต.ทดสอบฝั่ง ม.1 บ้านฝั่งหนึ่ง',
          state: 'open',
          declaredAt: '2026-12-15T03:00:00.000Z',
          link: opens ? `/flood/events/${eventId}` : null,
          becomesHome: false,
        },
      ],
      incomplete: false,
    });
  });

  it("stands beside another hazard's open event over the same place, such as a PM2.5 Episode", async () => {
    const withOther: AppDependencies = {
      modules: [...MODULES, exampleModule],
      moduleStatuses: {
        read: async () =>
          new Map<string, ModuleActivationStatus>([
            ['registry', 'activated'],
            ['flood', 'activated'],
            ['example', 'activated'],
          ]),
      },
    };
    setExampleOpenEvents([
      {
        key: 'episode-1',
        name: 'ฝุ่นสมมติ',
        area: 'ต.ทดสอบน้ำ',
        state: 'open',
        declaredAt: '2026-12-14T01:00:00.000Z',
        opens: { action: 'district.lookup', path: '/example' },
      },
    ]);

    const declared = await send(
      EVENTS,
      COORDINATOR,
      declaration({ subdistrictCodes: ['990127'] }),
      withOther,
    );

    expect(declared.status).toBe(201);
    expect((await strip(DHO, withOther)).entries.map(({ name }) => name)).toEqual([
      'น้ำท่วมสมมติ',
      'ฝุ่นสมมติ',
    ]);
  });
});

describe('while the Flood Module is not Activated (BEH-008)', () => {
  it.each(['not_activated', 'suspended'] as const)(
    'nothing of it is reached while %s: no list, no declaration, no strip entry',
    async (status) => {
      await closeAll();
      const area = { subdistrictCodes: ['990127'] };
      expect((await send(EVENTS, COORDINATOR, declaration(area))).status).toBe(201);
      const off = { moduleStatuses: statuses(status) };

      for (const response of [
        await read(EVENTS, COORDINATOR, off),
        await read(`${EVENTS}/area-options`, COORDINATOR, off),
        await send(`${EVENTS}/preview`, COORDINATOR, { area }, off),
        await send(EVENTS, COORDINATOR, declaration({ villageCodes: ['99012801'] }), off),
      ]) {
        expect(response.status).toBe(403);
        expect(await codeOf(response)).toBe('MODULE_NOT_ACTIVATED');
      }
      const strip = await read(`${BASE}/api/open-events`, DHO, off);
      expect(await strip.json()).toEqual({ entries: [], incomplete: false });
      const me = (await (await read(`${BASE}/api/me`, DHO, off)).json()) as {
        activatedModules: string[];
      };
      expect(me.activatedModules).toEqual(['registry']);
      // Nothing was declared behind the gate.
      expect((await listed()).open).toHaveLength(1);
    },
  );
});

describe('the area history of a Flood Event (Spec #2, Domain model)', () => {
  beforeEach(async () => {
    await closeAll();
  });

  const declareOver = async (villageCode: string) => {
    const response = await send(EVENTS, COORDINATOR, declaration({ villageCodes: [villageCode] }));
    expect(response.status).toBe(201);
    return ((await response.json()) as { eventId: string }).eventId;
  };

  // Read from the table: nothing shows the area history until an area is changed.
  it('keeps the preview counts with the first version of the area', async () => {
    const seen = await send(`${EVENTS}/preview`, COORDINATOR, {
      subdistrictCodes: [],
      villageCodes: ['99012801'],
    });
    const { area, ...counts } = (await seen.json()) as Record<string, unknown>;
    expect(area).toBe('ต.ทดสอบฝั่ง ม.1 บ้านฝั่งหนึ่ง');
    expect(counts).toMatchObject({ people: 3, enrolled: { people: 1, dwellings: 1 } });

    const eventId = await declareOver('99012801');

    const kept = await env.DB.prepare(
      'SELECT preview_counts AS counts FROM flood_event_area_version WHERE event_id = ?',
    )
      .bind(eventId)
      .first<{ counts: string }>();
    expect(JSON.parse(kept?.counts ?? 'null')).toEqual(counts);
  });

  it('keeps the names of its places as they were when it was declared', async () => {
    await declareOver('99012702');

    const renamed = await createApp(dependencies).request(
      `${REGISTRY}/master-data/villages/99012702`,
      {
        method: 'PUT',
        headers: {
          ...ADMIN,
          Origin: BASE,
          'X-Care-Map-Request': '1',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ name: 'บ้านน้ำชื่อใหม่' }),
      },
      env,
    );
    expect(renamed.status).toBe(200);

    expect((await listed()).open).toMatchObject([{ area: 'ต.ทดสอบน้ำ ม.2 บ้านน้ำสอง' }]);
  });

  it('is never rewritten or removed, and takes no new version once the event is closed', async () => {
    const eventId = await declareOver('99012801');
    for (const statement of [
      "UPDATE flood_event_area_version SET description = 'x' WHERE event_id = ?",
      'DELETE FROM flood_event_area_version WHERE event_id = ?',
      "UPDATE flood_event_area_village SET village_code = '99012802' WHERE event_id = ?",
      'DELETE FROM flood_event_area_village WHERE event_id = ?',
    ]) {
      await expect(env.DB.prepare(statement).bind(eventId).run()).rejects.toThrow(/append-only/);
    }

    const nextVersion = () =>
      env.DB.prepare(
        `INSERT INTO flood_event_area_version
         SELECT event_id, version + 1, description, preview_counts, changed_at, changed_by
           FROM flood_event_area_version WHERE event_id = ? ORDER BY version DESC LIMIT 1`,
      )
        .bind(eventId)
        .run();
    await nextVersion();
    await closeAll();
    await expect(nextVersion()).rejects.toThrow(/read-only/);
  });
});
