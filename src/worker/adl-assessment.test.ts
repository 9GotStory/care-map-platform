import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { Hono } from 'hono';
import { moduleIdSchema } from '@shared/schemas/modules';
import { createApp, type AppDependencies, type AppEnv } from './app';
import { MODULES } from './modules';
import { registryModule } from './modules/registry/manifest';
import type { BackendModuleManifest } from './platform/modules/manifest';
import { createScheduledHandler } from './scheduled';
import { exampleModule } from './test/example-module';
import { seedAccount } from './test/accounts';
import { activateModule, recordedStatuses } from './test/modules';
import { named, registeringAnyway } from './test/registry';

/**
 * ADL history, Dependency Level and memberships (#15), through the Worker HTTP API
 * against Local D1. Synthetic Data only (ADR-0018): every name and code is made up.
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
/** 10:00 on 14 December 2026 in Thailand. */
const NOW = Date.parse('2026-12-14T03:00:00.000Z');

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000015a1';
const UNIT_A_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000015a2';
const UNIT_A_OTHER_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000015a3';
const UNIT_B_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000015a4';
const DHO_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000015a5';
const AUDITOR_ID = '0b9f6a2e-0000-4000-8000-0000000015a6';

const as = (subject: string, session = 'session-1') => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': session,
});
const ADMIN = as('adl-admin');
const UNIT_A = as('adl-unit-a');
const UNIT_A_OTHER = as('adl-unit-a-other');
const UNIT_B = as('adl-unit-b');
const DHO = as('adl-dho');
const AUDITOR = as('adl-auditor');

const UNIT_A_ID = 'SU-T15-A';
const UNIT_B_ID = 'SU-T15-B';
const SUBDISTRICT = '990175';
const VILLAGE = '99017501';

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

function read(url: string, headers: Record<string, string>, now = NOW) {
  return createApp(at(now)).request(url, { headers }, env);
}

/** Registers a Person whose registration ADL total places them Home-bound (5/20). */
async function register(fullName: string, headers = UNIT_A, totalScore = 5) {
  const response = await registeringAnyway((body) => send(`${REGISTRY}/people`, headers, body), {
    ...named(fullName),
    sex: 'female',
    dateOfBirth: { precision: 'year', year: 1944 },
    dwelling: { houseNumber: '15', villageCode: VILLAGE },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore, carriedOutOn: '2026-12-10' },
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

/** A new ADL Assessment as the record page sends it. */
const assessment = (totalScore: number, carriedOutOn = '2026-12-14', more: object = {}) => ({
  totalScore,
  carriedOutOn,
  assessor: { kind: 'account' },
  dataSource: 'home_visit',
  criteriaVersion: 'adl-provisional-1',
  ...more,
});

function recordAdl(
  handle: string,
  body: unknown,
  headers = UNIT_A,
  dependencies: AppDependencies = at(NOW),
) {
  return send(`${REGISTRY}/people/${handle}/adl-assessments`, headers, body, dependencies);
}

interface PersonPage {
  adl: { state: string; level?: string; totalScore?: number; provisional?: boolean };
  memberships: {
    current: { vulnerabilityGroup: string; since: string }[];
    earlier: { vulnerabilityGroup: string; from: string; to: string }[];
  };
  adlHistory: {
    handle: string;
    carriedOutOn: string;
    totalScore: number;
    level: string | null;
    current: boolean;
    assessor: { kind: string; name: string | null };
    dataSource: string;
    inError: { reason: string; recorded: { at: string; by: string | null } } | null;
    canMarkInError: boolean;
  }[];
  toComplete: string[];
}

async function personPage(handle: string, headers: Record<string, string> = UNIT_A, now = NOW) {
  const response = await read(`${REGISTRY}/people/${handle}`, headers, now);
  expect(response.status).toBe(200);
  return ((await response.json()) as { person: PersonPage }).person;
}

async function refusalOf(response: Response) {
  return { status: response.status, ...((await response.json()) as { error: { code: string } }) };
}

beforeAll(async () => {
  for (const [userId, subject, roles] of [
    [ADMIN_ID, 'adl-admin', [{ role: 'system_administrator' }]],
    [UNIT_A_STAFF_ID, 'adl-unit-a', [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }]],
    [
      UNIT_A_OTHER_STAFF_ID,
      'adl-unit-a-other',
      [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }],
    ],
    [UNIT_B_STAFF_ID, 'adl-unit-b', [{ role: 'service_unit_staff', serviceUnitId: UNIT_B_ID }]],
    [DHO_STAFF_ID, 'adl-dho', [{ role: 'district_health_office_staff' }]],
  ] as const) {
    await seedAccount(env.DB, {
      userId,
      displayName: `เจ้าหน้าที่ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [...roles],
    });
  }
  await seedAccount(env.DB, {
    userId: AUDITOR_ID,
    displayName: 'ผู้ตรวจสอบ ADL',
    status: 'approved',
    issuer: 'test',
    subject: 'adl-auditor',
    permissionSets: ['audit_viewer'],
  });
  await activateModule(
    env.DB,
    registryModule.moduleId,
    registryModule.processingDeclaration.version,
    ADMIN_ID,
  );
  const masterData = `${REGISTRY}/master-data`;
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ตำบลประเมิน' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านประเมิน' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_A_ID, name: 'รพ.สต.ประเมินเอ', kind: 'health_promoting_hospital' },
    ],
    [
      '/service-units',
      { serviceUnitId: UNIT_B_ID, name: 'สสช.ประเมินบี', kind: 'community_health_station' },
    ],
  ] as const) {
    expect((await send(`${masterData}${path}`, ADMIN, body)).status).toBe(201);
  }
});

describe('recording an ADL Assessment (#1 stories 97, 98)', () => {
  it('makes a new assessment the Current Assessment, and the Bed-bound membership begins from it as the Home-bound one ends', async () => {
    const handle = await register('นางสมมติ ติดเตียงใหม่');

    const response = await recordAdl(handle, assessment(3));

    expect(response.status).toBe(201);
    const page = await personPage(handle);
    expect(page.adl).toEqual({
      state: 'assessed',
      level: 'bed_bound',
      totalScore: 3,
      carriedOutOn: '2026-12-14',
      provisional: true,
      criteriaVersion: 'adl-provisional-1',
    });
    expect(page.memberships).toMatchObject({
      current: [{ vulnerabilityGroup: 'bed_bound', since: '2026-12-14' }],
      earlier: [{ vulnerabilityGroup: 'home_bound', from: '2026-12-10', to: '2026-12-14' }],
    });
  });
});

describe('ADL history (#1 stories 97, 100)', () => {
  it('keeps an assessment carried out before the Current Assessment in history without replacing it', async () => {
    const handle = await register('นายสมมติ ประเมินย้อนหลัง');
    expect((await recordAdl(handle, assessment(3, '2026-12-13'))).status).toBe(201);

    const response = await recordAdl(
      handle,
      assessment(14, '2026-12-01', {
        assessor: { kind: 'named', name: 'พยาบาลสมมติ จากบันทึก' },
        dataSource: 'existing_record',
      }),
    );

    expect(response.status).toBe(201);
    const page = await personPage(handle);
    expect(page.adl).toMatchObject({ state: 'assessed', level: 'bed_bound', totalScore: 3 });
    expect(page.memberships.current).toMatchObject([
      { vulnerabilityGroup: 'bed_bound', since: '2026-12-13' },
    ]);
    expect(
      page.adlHistory.map(({ carriedOutOn, totalScore, level, current, assessor, dataSource }) => ({
        carriedOutOn,
        totalScore,
        level,
        current,
        assessor,
        dataSource,
      })),
    ).toEqual([
      {
        carriedOutOn: '2026-12-13',
        totalScore: 3,
        level: 'bed_bound',
        current: true,
        assessor: { kind: 'account', name: 'เจ้าหน้าที่ adl-unit-a' },
        dataSource: 'home_visit',
      },
      {
        carriedOutOn: '2026-12-10',
        totalScore: 5,
        level: 'home_bound',
        current: false,
        assessor: { kind: 'account', name: 'เจ้าหน้าที่ adl-unit-a' },
        dataSource: 'registration',
      },
      {
        carriedOutOn: '2026-12-01',
        totalScore: 14,
        level: 'socially_active',
        current: false,
        assessor: { kind: 'named', name: 'พยาบาลสมมติ จากบันทึก' },
        dataSource: 'existing_record',
      },
    ]);
  });
});

describe('an ADL Assessment that cannot be recorded', () => {
  // Characterization: the Current Assessment query orders a same-day tie by when it was recorded.
  it('makes the one recorded last the Current Assessment when two are carried out on the same day', async () => {
    const handle = await register('นายสมมติ วันเดียวกัน');
    expect((await recordAdl(handle, assessment(3))).status).toBe(201);
    expect((await recordAdl(handle, assessment(14), UNIT_A, at(NOW + 60_000))).status).toBe(201);

    const page = await personPage(handle);

    expect(page.adl).toMatchObject({ level: 'socially_active', totalScore: 14 });
    expect(page.adlHistory.map((entry) => [entry.totalScore, entry.current])).toEqual([
      [14, true],
      [3, false],
      [5, false],
    ]);
  });

  it('is refused when it is carried out after today, and the Current Assessment stays', async () => {
    const handle = await register('นางสมมติ ประเมินล่วงหน้า');

    const response = await recordAdl(handle, assessment(3, '2026-12-15'));

    expect(await refusalOf(response)).toMatchObject({
      status: 422,
      error: { code: 'FUTURE_DATE' },
    });
    const page = await personPage(handle);
    expect(page.adl).toMatchObject({ level: 'home_bound', totalScore: 5 });
    expect(page.adlHistory).toHaveLength(1);
  });

  it('is refused when it names criteria the registry does not hold, so no level is guessed', async () => {
    const handle = await register('นายสมมติ เกณฑ์แปลก');

    const response = await recordAdl(
      handle,
      assessment(3, '2026-12-14', { criteriaVersion: 'adl-unknown-9' }),
    );

    expect(await refusalOf(response)).toMatchObject({
      status: 422,
      error: { code: 'CRITERIA_VERSION_UNKNOWN' },
    });
    expect((await personPage(handle)).adlHistory).toHaveLength(1);
  });

  // Characterization: the Person is found within the Organization Scope, as every Person route does.
  it("answers another unit's Person as none, recording nothing", async () => {
    const handle = await register('นางสมมติ หน่วยอื่นประเมิน');

    const response = await recordAdl(handle, assessment(3), UNIT_B);

    expect(await refusalOf(response)).toMatchObject({
      status: 404,
      error: { code: 'PERSON_NOT_FOUND' },
    });
    expect((await personPage(handle)).adlHistory).toHaveLength(1);
  });
});

describe('memberships follow the Current Assessment (#1 story 85)', () => {
  // Characterization: membershipChanges ends a group the level no longer places the Person in.
  it('ends the Home-bound membership and begins none when the Current Assessment is Socially Active', async () => {
    const handle = await register('นายสมมติ ดีขึ้นแล้ว');

    expect((await recordAdl(handle, assessment(15, '2026-12-12'))).status).toBe(201);

    const page = await personPage(handle);
    expect(page.adl).toMatchObject({ state: 'assessed', level: 'socially_active' });
    expect(page.memberships).toMatchObject({
      current: [],
      earlier: [{ vulnerabilityGroup: 'home_bound', from: '2026-12-10', to: '2026-12-12' }],
    });
  });
});

function markInError(
  handle: string,
  assessmentHandle: string,
  body: unknown,
  headers = UNIT_A,
  dependencies: AppDependencies = at(NOW),
) {
  return send(
    `${REGISTRY}/people/${handle}/adl-assessments/${assessmentHandle}/error`,
    headers,
    body,
    dependencies,
  );
}

const MISTYPED = { reason: 'พิมพ์คะแนนผิดจาก 13 เป็น 3' };

describe('an ADL Assessment recorded in error (#1 story 99)', () => {
  it('lets its recorder mark it in error on the day it was recorded, so it stops counting and the one before it is current again', async () => {
    const handle = await register('นางสมมติ พิมพ์ผิด');
    expect((await recordAdl(handle, assessment(3))).status).toBe(201);
    const [mistyped] = (await personPage(handle)).adlHistory;

    const response = await markInError(handle, mistyped!.handle, MISTYPED);

    expect(response.status).toBe(200);
    const page = await personPage(handle);
    expect(page.adl).toMatchObject({ state: 'assessed', level: 'home_bound', totalScore: 5 });
    expect(page.memberships.current).toMatchObject([
      { vulnerabilityGroup: 'home_bound', since: '2026-12-14' },
    ]);
    expect(
      page.adlHistory.map(({ totalScore, current, inError }) => ({ totalScore, current, inError })),
    ).toEqual([
      {
        totalScore: 3,
        current: false,
        inError: {
          reason: MISTYPED.reason,
          recorded: { at: '2026-12-14T03:00:00.000Z', by: 'เจ้าหน้าที่ adl-unit-a' },
        },
      },
      { totalScore: 5, current: true, inError: null },
    ]);
  });

  /**
   * A Person registered and then assessed by unit A's staff member at 10:00 on 14
   * December, with the handles `reader` is given for them and their latest assessment.
   */
  async function assessedToday(fullName: string, reader: Record<string, string>, now = NOW) {
    const recorderHandle = await register(fullName);
    expect((await recordAdl(recorderHandle, assessment(3))).status).toBe(201);
    const listed = await read(`${REGISTRY}/people`, reader, now);
    const { people } = (await listed.json()) as { people: { handle: string; fullName: string }[] };
    const handle = people.find((person) => person.fullName === fullName)!.handle;
    const [latest] = (await personPage(handle, reader, now)).adlHistory;
    return { handle, assessment: latest!.handle };
  }

  it('refuses another staff member of the unit, who did not record it', async () => {
    const { handle, assessment: mistyped } = await assessedToday('นายสมมติ คนอื่นบันทึก', UNIT_A_OTHER);

    const response = await markInError(handle, mistyped, MISTYPED, UNIT_A_OTHER);

    expect(await refusalOf(response)).toMatchObject({
      status: 403,
      error: { code: 'NOT_YOURS_TO_MARK' },
    });
    expect((await personPage(handle, UNIT_A_OTHER)).adl).toMatchObject({ level: 'bed_bound' });
  });

  it('refuses its recorder on a later day, in Thailand', async () => {
    // 00:30 on 15 December in Thailand: still 14 December in UTC.
    const nextDay = Date.parse('2026-12-14T17:30:00.000Z');
    const { handle, assessment: mistyped } = await assessedToday('นางสมมติ วันถัดไป', UNIT_A, nextDay);

    const response = await markInError(handle, mistyped, MISTYPED, UNIT_A, at(nextDay));

    expect(await refusalOf(response)).toMatchObject({
      status: 403,
      error: { code: 'NOT_YOURS_TO_MARK' },
    });
  });

  it('lets District Health Office Staff mark an assessment someone else recorded, on a later day', async () => {
    const nextDay = Date.parse('2026-12-14T17:30:00.000Z');
    const { handle, assessment: mistyped } = await assessedToday('นายสมมติ สสอ.แก้', DHO, nextDay);

    const response = await markInError(handle, mistyped, MISTYPED, DHO, at(nextDay));

    expect(response.status).toBe(200);
    expect((await personPage(handle, DHO, nextDay)).adl).toMatchObject({ level: 'home_bound' });
  });

  it('undoes its memberships from the day it was carried out, not from the day it is marked', async () => {
    const handle = await register('นางสมมติ แก้ย้อนหลัง');
    expect((await recordAdl(handle, assessment(3, '2026-12-12'))).status).toBe(201);
    const dhoNow = Date.parse('2026-12-20T03:00:00.000Z');
    const listed = await read(`${REGISTRY}/people`, DHO, dhoNow);
    const { people } = (await listed.json()) as { people: { handle: string; fullName: string }[] };
    const dhoHandle = people.find((person) => person.fullName === 'นางสมมติ แก้ย้อนหลัง')!.handle;
    const [mistyped] = (await personPage(dhoHandle, DHO, dhoNow)).adlHistory;

    expect((await markInError(dhoHandle, mistyped!.handle, MISTYPED, DHO, at(dhoNow))).status).toBe(
      200,
    );

    expect((await personPage(dhoHandle, DHO, dhoNow)).memberships).toMatchObject({
      current: [{ vulnerabilityGroup: 'home_bound', since: '2026-12-12' }],
      earlier: [
        { vulnerabilityGroup: 'bed_bound', from: '2026-12-12', to: '2026-12-12' },
        { vulnerabilityGroup: 'home_bound', from: '2026-12-10', to: '2026-12-12' },
      ],
    });
  });

  it('refuses a mark with no reason, and the assessment still counts', async () => {
    const { handle, assessment: mistyped } = await assessedToday('นางสมมติ ไม่ให้เหตุผล', UNIT_A);

    const response = await markInError(handle, mistyped, { reason: '   ' });

    expect(await refusalOf(response)).toMatchObject({
      status: 422,
      error: { code: 'REASON_REQUIRED' },
    });
    expect((await personPage(handle)).adl).toMatchObject({ level: 'bed_bound' });
  });

  it('refuses marking an assessment that is already recorded in error, also when two marks race', async () => {
    const { handle, assessment: mistyped } = await assessedToday('นายสมมติ ทำเครื่องหมายซ้ำ', UNIT_A);

    const responses = await Promise.all([
      markInError(handle, mistyped, MISTYPED),
      markInError(handle, mistyped, MISTYPED),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const refused = responses.find((response) => response.status === 409)!;
    expect(await refusalOf(refused)).toMatchObject({ error: { code: 'ALREADY_IN_ERROR' } });
    expect((await personPage(handle)).adlHistory.filter((entry) => entry.inError)).toHaveLength(1);
  });

  // Characterization: with no Current Assessment the state is Not Assessed and membershipChanges ends every group (PO, 2026-12-14).
  it('ends the membership and shows Not Assessed when the only assessment that counted is marked in error', async () => {
    const handle = await register('นางสมมติ ไม่เหลือผลประเมิน');
    const [registered] = (await personPage(handle)).adlHistory;

    expect((await markInError(handle, registered!.handle, MISTYPED)).status).toBe(200);

    const page = await personPage(handle);
    expect(page.adl).toEqual({ state: 'not_assessed' });
    expect(page.memberships).toMatchObject({
      current: [],
      earlier: [{ vulnerabilityGroup: 'home_bound', from: '2026-12-10', to: '2026-12-10' }],
    });
    expect(page.toComplete).toContain('adl');
  });

  it('offers the mark only to whoever may make it, and never on an assessment already in error', async () => {
    const { handle: otherHandle } = await assessedToday('นายสมมติ ใครทำได้', UNIT_A_OTHER);
    const { handle, assessment: mistyped } = await assessedToday('นางสมมติ ใครทำได้', UNIT_A);
    expect((await markInError(handle, mistyped, MISTYPED)).status).toBe(200);

    const offered = async (h: string, headers: Record<string, string>) =>
      (await personPage(h, headers)).adlHistory.map((entry) => entry.canMarkInError);
    expect(await offered(handle, UNIT_A)).toEqual([false, true]);
    expect(await offered(otherHandle, UNIT_A_OTHER)).toEqual([false, false]);
  });
});

interface Entry {
  action: string;
  outcome: string;
  targetReference: string | null;
  reason: string | null;
}

async function auditEntries(action: string): Promise<Entry[]> {
  const response = await send(`${BASE}/api/audit/search`, AUDITOR, {
    filters: { moduleId: 'registry', action },
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as { entries: Entry[] }).entries;
}

/** Registers a Person and finds their Person ID through the Audit Log, as an auditor would. */
async function registerWithId(fullName: string) {
  const before = new Set((await auditEntries('person.register')).map((e) => e.targetReference));
  const handle = await register(fullName);
  const personId = (await auditEntries('person.register'))
    .map((entry) => entry.targetReference)
    .find((reference) => !before.has(reference));
  return { handle, personId: personId! };
}

const ADL_EVENTS = [
  'registry.adl-assessment-recorded',
  'registry.membership-started',
  'registry.membership-ended',
];

/** A test-only Module that notes every ADL and membership event it hears of (OI-40). */
const listener: BackendModuleManifest = {
  ...exampleModule,
  moduleId: moduleIdSchema.parse('adl-listener'),
  ownedTables: { prefix: 'adl_listener_', tables: ['adl_listener_heard'] },
  permissions: { namespace: 'adl-listener', actions: [] },
  routes: new Hono<AppEnv>().get('/heard', async (c) => {
    const { results } = await c.env.DB.prepare(
      'SELECT heard FROM adl_listener_heard ORDER BY rowid',
    ).all<{ heard: string }>();
    return c.json({ heard: results.map((row) => row.heard) });
  }),
  eventSubscriptions: ADL_EVENTS.map((eventType) => ({
    eventType,
    handle: async (event) => [
      {
        sql: 'INSERT INTO adl_listener_heard (heard) VALUES (?)',
        binds: [
          `${event.eventType} ${event.aggregateId} v${event.aggregateVersion} ${JSON.stringify(event.payload)}`,
        ],
      },
    ],
  })),
};

const withListener: AppDependencies = {
  ...at(NOW),
  modules: [...MODULES, listener],
  moduleStatuses: recordedStatuses(
    [...MODULES, listener],
    [
      ['registry', 'activated'],
      ['adl-listener', 'activated'],
    ],
  ),
};

/** What the listener heard once every event so far is delivered: a run delivers at most 50. */
async function heard(): Promise<string[]> {
  for (let run = 0; run < 5; run += 1) {
    await createScheduledHandler(withListener)(
      createScheduledController(),
      env,
      createExecutionContext(),
    );
  }
  const response = await createApp(withListener).request(
    `${BASE}/api/modules/adl-listener/heard`,
    { headers: ADMIN },
    env,
  );
  return ((await response.json()) as { heard: string[] }).heard;
}

describe('an ADL Assessment is recorded and announced (ADR-0013, ADR-0029)', () => {
  beforeAll(async () => {
    await env.DB.prepare('CREATE TABLE adl_listener_heard (heard TEXT PRIMARY KEY)').run();
  });

  it('tells subscribing Modules of the membership a registration begins', async () => {
    const { personId } = await registerWithId('นายสมมติ ลงทะเบียนแล้วประกาศ');

    const announced = (await heard()).filter((line) => line.includes(personId));
    expect(announced).toEqual([
      `registry.membership-started ${personId} v1 {"vulnerabilityGroup":"home_bound"}`,
    ]);
  });

  it('records the assessment by Person ID, and tells subscribing Modules which memberships began and ended, and nothing more', async () => {
    const { handle, personId } = await registerWithId('นางสมมติ ประกาศผล');

    expect((await recordAdl(handle, assessment(3))).status).toBe(201);

    expect(await auditEntries('adl.record')).toContainEqual(
      expect.objectContaining({ outcome: 'granted', targetReference: personId }),
    );
    // Events written together share their time, so the order they are heard in is not asserted.
    const announced = (await heard()).filter((line) => line.includes(personId));
    expect(announced.sort()).toEqual([
      `registry.adl-assessment-recorded ${personId} v2 {}`,
      `registry.membership-ended ${personId} v2 {"vulnerabilityGroup":"home_bound"}`,
      `registry.membership-started ${personId} v1 {"vulnerabilityGroup":"bed_bound"}`,
      `registry.membership-started ${personId} v1 {"vulnerabilityGroup":"home_bound"}`,
    ]);
  });
});

describe('ADL work is saved whole or not at all, and audited (BEH-047, BEH-048)', () => {
  const brokenSink = {
    statementFor: (db: D1Database) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
  };
  const broken: AppDependencies = { ...at(NOW), auditSink: brokenSink };

  // Characterization: commitChange fails closed when the Audit Log cannot be written.
  it('records no assessment and changes no membership when the Audit Log cannot be written', async () => {
    const handle = await register('นายสมมติ บันทึกไม่ลง');

    const response = await recordAdl(handle, assessment(3), UNIT_A, broken);

    expect(response.status).toBe(503);
    const page = await personPage(handle);
    expect(page.adlHistory).toHaveLength(1);
    expect(page.memberships.current).toMatchObject([
      { vulnerabilityGroup: 'home_bound', since: '2026-12-10' },
    ]);
  });

  // Characterization: commitChange fails closed for the mark too.
  it('leaves the assessment counting when the mark cannot be audited', async () => {
    const handle = await register('นางสมมติ ทำเครื่องหมายไม่ลง');
    const [registered] = (await personPage(handle)).adlHistory;

    const response = await markInError(handle, registered!.handle, MISTYPED, UNIT_A, broken);

    expect(response.status).toBe(503);
    expect((await personPage(handle)).adl).toMatchObject({ state: 'assessed' });
  });

  // Characterization: the mark's entry carries its reason, and refuse() audits a refusal.
  it('audits the mark with its reason, and a refused mark as refused', async () => {
    const { handle, personId } = await registerWithId('นายสมมติ ตรวจเหตุผล');
    const [registered] = (await personPage(handle)).adlHistory;
    const otherHandle = (
      (await (await read(`${REGISTRY}/people`, UNIT_A_OTHER)).json()) as {
        people: { handle: string; fullName: string }[];
      }
    ).people.find((person) => person.fullName === 'นายสมมติ ตรวจเหตุผล')!.handle;
    const [seenByOther] = (await personPage(otherHandle, UNIT_A_OTHER)).adlHistory;

    expect(
      (await markInError(otherHandle, seenByOther!.handle, MISTYPED, UNIT_A_OTHER)).status,
    ).toBe(403);
    expect((await markInError(handle, registered!.handle, MISTYPED)).status).toBe(200);

    const entries = (await auditEntries('adl.mark-in-error')).filter(
      (entry) => entry.targetReference === personId,
    );
    expect(entries).toContainEqual(
      expect.objectContaining({ outcome: 'refused', reason: 'NOT_YOURS_TO_MARK' }),
    );
    expect(entries).toContainEqual(
      expect.objectContaining({ outcome: 'granted', reason: MISTYPED.reason }),
    );
  });
});
