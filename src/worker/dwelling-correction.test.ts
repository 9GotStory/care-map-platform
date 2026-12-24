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
 * Dwelling Correction (#17; #1 story 105), through the Worker HTTP API
 * against Local D1. Synthetic Data only (ADR-0018): every name, code and position
 * is made up; positions fall in the synthetic boundaries of vitest.worker.config.ts.
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const NOW = Date.parse('2026-12-14T03:00:00.000Z');

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000017c1';
const UNIT_A_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000017c2';
const UNIT_B_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000017c3';
const AUDITOR_ID = '0b9f6a2e-0000-4000-8000-0000000017c4';
const DISTRICT_ID = '0b9f6a2e-0000-4000-8000-0000000017c5';

const as = (subject: string, session = 'session-1') => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': session,
});
const ADMIN = as('correction-admin');
const UNIT_A = as('correction-unit-a');
const AUDITOR = as('correction-auditor');
const DISTRICT = as('correction-district');

const UNIT_A_ID = 'SU-T17-CA';
const UNIT_B_ID = 'SU-T17-CB';
/** Subdistricts whose configured boundaries are the squares from 0°E to 0.1°E and 0.1°E to 0.2°E. */
const WEST_SUBDISTRICT = '990170';
const WEST_VILLAGE = '99017001';
const OTHER_WEST_VILLAGE = '99017002';
/** Inside 990171, the subdistrict east of WEST_SUBDISTRICT. */
const IN_EAST = { latitude: 0.05, longitude: 0.15 };

const at = (now: number): AppDependencies => ({ now: () => now });

function send(method: 'POST', url: string, headers: Record<string, string>, body: unknown) {
  return createApp(at(NOW)).request(
    url,
    {
      method,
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

function read(url: string, headers: Record<string, string>) {
  return createApp(at(NOW)).request(url, { headers }, env);
}

/** The minimum registration, at this Dwelling: a new one, or one chosen by its handle. */
const registration = (fullName: string, dwelling: unknown) => ({
  ...named(fullName),
  sex: 'female',
  dateOfBirth: { precision: 'year', year: 1946 },
  dwelling,
  nationalId: { answer: 'reason', reason: 'no_card' },
  adl: { totalScore: 5, carriedOutOn: '2026-12-13' },
});

const newHouse = (houseNumber: string, villageCode = WEST_VILLAGE) => ({
  houseNumber,
  villageCode,
});

async function register(headers: Record<string, string>, fullName: string, dwelling: unknown) {
  const response = await registeringAnyway(
    (body) => send('POST', `${REGISTRY}/people`, headers, body),
    registration(fullName, dwelling),
  );
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

interface ListedDwelling {
  handle: string;
  houseNumber: string;
  residents: string[];
  location: string;
}

async function dwellingsIn(villageCode: string, headers: Record<string, string>) {
  const response = await read(`${REGISTRY}/dwellings?village=${villageCode}`, headers);
  expect(response.status).toBe(200);
  return ((await response.json()) as { dwellings: ListedDwelling[] }).dwellings;
}

beforeAll(async () => {
  for (const [userId, subject, roles] of [
    [ADMIN_ID, 'correction-admin', [{ role: 'system_administrator' }]],
    [
      UNIT_A_STAFF_ID,
      'correction-unit-a',
      [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }],
    ],
    [
      UNIT_B_STAFF_ID,
      'correction-unit-b',
      [{ role: 'service_unit_staff', serviceUnitId: UNIT_B_ID }],
    ],
    [DISTRICT_ID, 'correction-district', [{ role: 'district_health_office_staff' }]],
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
    displayName: 'ผู้ตรวจสอบ แก้บ้าน',
    status: 'approved',
    issuer: 'test',
    subject: 'correction-auditor',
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
    ['/subdistricts', { code: WEST_SUBDISTRICT, name: 'ตำบลแก้บ้าน' }],
    ['/villages', { subdistrictCode: WEST_SUBDISTRICT, villageNumber: 1, name: 'บ้านแก้หนึ่ง' }],
    ['/villages', { subdistrictCode: WEST_SUBDISTRICT, villageNumber: 2, name: 'บ้านแก้สอง' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_A_ID, name: 'รพ.สต.แก้บ้านเอ', kind: 'health_promoting_hospital' },
    ],
    [
      '/service-units',
      { serviceUnitId: UNIT_B_ID, name: 'สสช.แก้บ้านบี', kind: 'community_health_station' },
    ],
  ] as const) {
    expect((await send('POST', `${masterData}${path}`, ADMIN, body)).status).toBe(201);
  }
});

interface DwellingView {
  houseNumber: string;
  village: { code: string };
  location: { state: string; accuracyMeters: number | null };
  residents: string[];
  othersCount: number;
  residentsSeen: string;
}

interface PersonPage {
  dwelling: {
    handle: string;
    houseNumber: string;
    village: { code: string };
    location: { state: string; accuracyMeters: number | null };
    dataQualityReviews: string[];
  };
}

async function personPage(handle: string, headers: Record<string, string>) {
  const response = await read(`${REGISTRY}/people/${handle}`, headers);
  expect(response.status).toBe(200);
  return ((await response.json()) as { person: PersonPage }).person;
}

/** The Dwelling a Person lives at, as its correction page reads it. */
async function dwellingOf(person: string, headers: Record<string, string>) {
  const { handle } = (await personPage(person, headers)).dwelling;
  const response = await read(`${REGISTRY}/dwellings/${handle}`, headers);
  expect(response.status).toBe(200);
  return { handle, ...((await response.json()) as { dwelling: DwellingView }).dwelling };
}

/** A Dwelling Correction as the page sends it: confirmed for the residents it read just before. */
async function correct(handle: string, headers: Record<string, string>, body: object) {
  const seen =
    'residentsSeen' in body
      ? {}
      : {
          residentsSeen: (
            (await (await read(`${REGISTRY}/dwellings/${handle}`, headers)).json()) as {
              dwelling: DwellingView;
            }
          ).dwelling.residentsSeen,
        };
  return send('POST', `${REGISTRY}/dwellings/${handle}/correction`, headers, { ...body, ...seen });
}

describe('a Dwelling Correction shows everyone it affects first (#1 story 105)', () => {
  it('names the residents in my scope and counts the others, before anything is corrected', async () => {
    const owner = await register(UNIT_A, 'นายสมมติ เจ้าบ้านแก้', newHouse('60'));
    const house = (await personPage(owner, UNIT_A)).dwelling.handle;
    await register(UNIT_A, 'นางสมมติ ภรรยาแก้', { handle: house });
    const fromDistrict = (await dwellingsIn(WEST_VILLAGE, DISTRICT)).find(
      (d) => d.houseNumber === '60',
    );
    await send('POST', `${REGISTRY}/people`, DISTRICT, {
      ...registration('นายสมมติ หน่วยอื่นแก้', { handle: fromDistrict?.handle }),
      responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_B_ID },
    });

    const dwelling = await dwellingOf(owner, UNIT_A);

    expect(dwelling).toMatchObject({
      houseNumber: '60',
      village: { code: WEST_VILLAGE },
      location: { state: 'none', accuracyMeters: null },
      residents: ['นางสมมติ ภรรยาแก้', 'นายสมมติ เจ้าบ้านแก้'],
      othersCount: 1,
    });
  });
});

describe('a Dwelling Correction puts the record right for everyone living there (ADR-0004)', () => {
  it('corrects the address of the one house, so every resident shows it, and keeps who lives there', async () => {
    const owner = await register(UNIT_A, 'นายสมมติ บ้านผิดเลข', newHouse('70'));
    const house = (await personPage(owner, UNIT_A)).dwelling.handle;
    const partner = await register(UNIT_A, 'นางสมมติ บ้านผิดเลข', { handle: house });

    const response = await correct(house, UNIT_A, {
      houseNumber: '70/1',
      villageCode: OTHER_WEST_VILLAGE,
    });

    expect(response.status).toBe(200);
    for (const resident of [owner, partner]) {
      expect((await personPage(resident, UNIT_A)).dwelling).toMatchObject({
        houseNumber: '70/1',
        village: { code: OTHER_WEST_VILLAGE },
      });
    }
    expect((await dwellingOf(owner, UNIT_A)).residents).toEqual([
      'นางสมมติ บ้านผิดเลข',
      'นายสมมติ บ้านผิดเลข',
    ]);
  });
});

// Characterization: these were written with the correction route above.
describe('what a Dwelling Correction does with the location', () => {
  it('takes a location added later, as verified with its accuracy', async () => {
    const owner = await register(UNIT_A, 'นางสมมติ เพิ่มพิกัดทีหลัง', newHouse('80'));
    const house = (await personPage(owner, UNIT_A)).dwelling.handle;

    const response = await correct(house, UNIT_A, {
      houseNumber: '80',
      villageCode: WEST_VILLAGE,
      location: { state: 'verified', latitude: 0.05, longitude: 0.05, accuracyMeters: 9 },
    });

    expect(response.status).toBe(200);
    expect((await personPage(owner, UNIT_A)).dwelling.location).toEqual({
      state: 'verified',
      accuracyMeters: 9,
    });
  });

  it('keeps the location when only the address is corrected', async () => {
    const owner = await register(UNIT_A, 'นายสมมติ พิกัดเดิม', {
      ...newHouse('81'),
      location: { state: 'verified', latitude: 0.05, longitude: 0.05, accuracyMeters: 12 },
    });
    const house = (await personPage(owner, UNIT_A)).dwelling.handle;

    await correct(house, UNIT_A, {
      houseNumber: '81/2',
      villageCode: WEST_VILLAGE,
    });

    expect((await personPage(owner, UNIT_A)).dwelling).toMatchObject({
      houseNumber: '81/2',
      location: { state: 'verified', accuracyMeters: 12 },
    });
  });

  it('removes a wrong location when the correction states none', async () => {
    const owner = await register(UNIT_A, 'นางสมมติ พิกัดผิด', {
      ...newHouse('88'),
      location: { state: 'unverified', latitude: 0.05, longitude: 0.05 },
    });
    const house = (await personPage(owner, UNIT_A)).dwelling.handle;

    const response = await correct(house, UNIT_A, {
      houseNumber: '88',
      villageCode: WEST_VILLAGE,
      location: { state: 'none' },
    });

    expect(response.status).toBe(200);
    expect((await personPage(owner, UNIT_A)).dwelling.location).toEqual({
      state: 'none',
      accuracyMeters: null,
    });
  });

  it('checks the corrected village against the location again, and never changes the village', async () => {
    const owner = await register(UNIT_A, 'นางสมมติ ตรวจซ้ำ', newHouse('82'));
    const house = (await personPage(owner, UNIT_A)).dwelling.handle;

    await correct(house, UNIT_A, {
      houseNumber: '82',
      villageCode: WEST_VILLAGE,
      location: { state: 'verified', ...IN_EAST, accuracyMeters: 10 },
    });

    expect((await personPage(owner, UNIT_A)).dwelling).toMatchObject({
      village: { code: WEST_VILLAGE },
      dataQualityReviews: ['registry.village_location_mismatch'],
    });
  });
});

async function refusalOf(response: Response) {
  return { status: response.status, ...((await response.json()) as { error: { code: string } }) };
}

describe('a Dwelling Correction that is not recorded', () => {
  it('is refused when it changes nothing', async () => {
    const owner = await register(UNIT_A, 'นายสมมติ ไม่เปลี่ยน', newHouse('83'));
    const house = (await personPage(owner, UNIT_A)).dwelling.handle;

    const response = await correct(house, UNIT_A, {
      houseNumber: '83',
      villageCode: WEST_VILLAGE,
    });

    expect(await refusalOf(response)).toMatchObject({
      status: 422,
      error: { code: 'NOTHING_CHANGED' },
    });
  });

  it('is refused when who lives there changed since it was shown, and changes nothing', async () => {
    const owner = await register(UNIT_A, 'นางสมมติ เห็นคนเดียว', newHouse('84'));
    const house = (await personPage(owner, UNIT_A)).dwelling.handle;
    const shown = await dwellingOf(owner, UNIT_A);
    await register(UNIT_A, 'นายสมมติ มาทีหลัง', { handle: house });

    const response = await correct(house, UNIT_A, {
      houseNumber: '84/9',
      villageCode: WEST_VILLAGE,
      residentsSeen: shown.residentsSeen,
    });

    expect(await refusalOf(response)).toMatchObject({
      status: 409,
      error: { code: 'RESIDENTS_CHANGED' },
    });
    expect((await personPage(owner, UNIT_A)).dwelling.houseNumber).toBe('84');
  });
});

describe('a Dwelling Correction confirmed for the people shown', () => {
  it('is refused when one resident moved out and another moved in, though the count is the same', async () => {
    const owner = await register(UNIT_A, 'นายสมมติ อยู่ต่อ', newHouse('86'));
    const house = (await personPage(owner, UNIT_A)).dwelling.handle;
    const leaving = await register(UNIT_A, 'นางสมมติ ย้ายออก', { handle: house });
    const shown = await dwellingOf(owner, UNIT_A);
    const moved = await send('POST', `${REGISTRY}/people/${leaving}/relocation`, UNIT_A, {
      dwelling: newHouse('87'),
      effectiveDate: '2026-12-14',
    });
    expect(moved.status).toBe(200);
    await register(UNIT_A, 'นางสมมติ ย้ายเข้า', { handle: house });

    const response = await correct(house, UNIT_A, {
      houseNumber: '86/1',
      villageCode: WEST_VILLAGE,
      residentsSeen: shown.residentsSeen,
    });

    expect(await refusalOf(response)).toMatchObject({
      status: 409,
      error: { code: 'RESIDENTS_CHANGED' },
    });
  });
});

interface Entry {
  action: string;
  outcome: string;
  targetReference: string | null;
}

async function auditEntries(action: string): Promise<Entry[]> {
  const response = await send('POST', `${BASE}/api/audit/search`, AUDITOR, {
    filters: { moduleId: 'registry', action },
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as { entries: Entry[] }).entries;
}

/** A test-only Module that notes every Dwelling Correction it hears of (OI-40). */
const listener: BackendModuleManifest = {
  ...exampleModule,
  moduleId: moduleIdSchema.parse('correction-listener'),
  ownedTables: { prefix: 'correction_listener_', tables: ['correction_listener_heard'] },
  permissions: { namespace: 'correction-listener', actions: [] },
  routes: new Hono<AppEnv>().get('/heard', async (c) => {
    const { results } = await c.env.DB.prepare('SELECT heard FROM correction_listener_heard').all<{
      heard: string;
    }>();
    return c.json({ heard: results.map((row) => row.heard) });
  }),
  eventSubscriptions: [
    {
      eventType: 'registry.dwelling-corrected',
      handle: async (event) => [
        {
          sql: 'INSERT INTO correction_listener_heard (heard) VALUES (?)',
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
      ['correction-listener', 'activated'],
    ],
  ),
};

describe('a Dwelling Correction is recorded and announced (ADR-0013, ADR-0029)', () => {
  beforeAll(async () => {
    await env.DB.prepare('CREATE TABLE correction_listener_heard (heard TEXT PRIMARY KEY)').run();
  });

  it('records the read and the correction by Dwelling ID, and tells subscribing Modules which Dwelling, and nothing more', async () => {
    const owner = await register(UNIT_A, 'นายสมมติ ประกาศแก้', newHouse('85'));
    const house = (await personPage(owner, UNIT_A)).dwelling.handle;
    await dwellingOf(owner, UNIT_A);
    const before = new Set(
      (await auditEntries('dwelling.correct')).map((entry) => entry.targetReference),
    );

    await correct(house, UNIT_A, {
      houseNumber: '85/1',
      villageCode: WEST_VILLAGE,
    });
    await createScheduledHandler(withListener)(
      createScheduledController(),
      env,
      createExecutionContext(),
    );

    const corrected = (await auditEntries('dwelling.correct'))
      .map((entry) => entry.targetReference)
      .find((reference) => !before.has(reference));
    expect(corrected).toBeTruthy();
    expect(await auditEntries('dwelling.read')).toContainEqual(
      expect.objectContaining({ outcome: 'granted', targetReference: corrected }),
    );
    const heard = await createApp(withListener).request(
      `${BASE}/api/modules/correction-listener/heard`,
      { headers: ADMIN },
      env,
    );
    expect(((await heard.json()) as { heard: string[] }).heard).toContain(`${corrected} v2 {}`);
  });
});
