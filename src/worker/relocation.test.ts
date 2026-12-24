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
import { named } from './test/registry';

/**
 * Choosing an existing Dwelling and Relocation (#17), through the Worker HTTP API
 * against Local D1. Synthetic Data only (ADR-0018): every name, code and position
 * is made up; positions fall in the synthetic boundaries of vitest.worker.config.ts.
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const NOW = Date.parse('2026-12-14T03:00:00.000Z');

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000017b1';
const UNIT_A_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000017b2';
const UNIT_B_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000017b3';
const AUDITOR_ID = '0b9f6a2e-0000-4000-8000-0000000017b4';

const as = (subject: string, session = 'session-1') => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': session,
});
const ADMIN = as('relocation-admin');
const UNIT_A = as('relocation-unit-a');
const UNIT_B = as('relocation-unit-b');
const AUDITOR = as('relocation-auditor');

const UNIT_A_ID = 'SU-T17-RA';
const UNIT_B_ID = 'SU-T17-RB';
/** A subdistrict whose configured boundary is the square from 0°E to 0.1°E. */
const WEST_SUBDISTRICT = '990170';
const WEST_VILLAGE = '99017001';
const OTHER_WEST_VILLAGE = '99017002';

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
  const response = await send(
    'POST',
    `${REGISTRY}/people`,
    headers,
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
    [ADMIN_ID, 'relocation-admin', [{ role: 'system_administrator' }]],
    [
      UNIT_A_STAFF_ID,
      'relocation-unit-a',
      [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }],
    ],
    [
      UNIT_B_STAFF_ID,
      'relocation-unit-b',
      [{ role: 'service_unit_staff', serviceUnitId: UNIT_B_ID }],
    ],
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
    displayName: 'ผู้ตรวจสอบ ย้ายบ้าน',
    status: 'approved',
    issuer: 'test',
    subject: 'relocation-auditor',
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
    ['/subdistricts', { code: WEST_SUBDISTRICT, name: 'ตำบลย้ายบ้าน' }],
    ['/villages', { subdistrictCode: WEST_SUBDISTRICT, villageNumber: 1, name: 'บ้านย้ายหนึ่ง' }],
    ['/villages', { subdistrictCode: WEST_SUBDISTRICT, villageNumber: 2, name: 'บ้านย้ายสอง' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_A_ID, name: 'รพ.สต.ย้ายบ้านเอ', kind: 'health_promoting_hospital' },
    ],
    [
      '/service-units',
      { serviceUnitId: UNIT_B_ID, name: 'สสช.ย้ายบ้านบี', kind: 'community_health_station' },
    ],
  ] as const) {
    expect((await send('POST', `${masterData}${path}`, ADMIN, body)).status).toBe(201);
  }
});

describe('choosing an existing Dwelling (#1 story 81)', () => {
  it("lists a village's Dwellings where people in my scope live, with who lives there", async () => {
    await register(UNIT_A, 'นางสมมติ บ้านหนึ่ง', newHouse('1'));
    await register(UNIT_A, 'นายสมมติ บ้านสอง', newHouse('2'));
    await register(UNIT_B, 'นางสมมติ หน่วยอื่น', newHouse('3'));

    const dwellings = await dwellingsIn(WEST_VILLAGE, UNIT_A);

    expect(
      dwellings.map(({ houseNumber, residents, location }) => ({
        houseNumber,
        residents,
        location,
      })),
    ).toEqual([
      { houseNumber: '1', residents: ['นางสมมติ บ้านหนึ่ง'], location: 'none' },
      { houseNumber: '2', residents: ['นายสมมติ บ้านสอง'], location: 'none' },
    ]);
  });
});

interface PersonDwelling {
  handle: string;
  houseNumber: string;
  village: { code: string };
}

async function dwellingOf(handle: string, headers: Record<string, string>) {
  const response = await read(`${REGISTRY}/people/${handle}`, headers);
  expect(response.status).toBe(200);
  return ((await response.json()) as { person: { dwelling: PersonDwelling } }).person.dwelling;
}

/** The handle of the Dwelling with this house number in a village, as the list gives it. */
async function dwellingHandle(
  houseNumber: string,
  headers: Record<string, string>,
  villageCode = WEST_VILLAGE,
) {
  const found = (await dwellingsIn(villageCode, headers)).find(
    (dwelling) => dwelling.houseNumber === houseNumber,
  );
  expect(found).toBeDefined();
  return found!.handle;
}

describe('one house is one place (#1 story 81)', () => {
  it('registers a second Person at a Dwelling chosen from the list, so both live at the one house', async () => {
    const first = await register(UNIT_A, 'นายสมมติ เจ้าบ้าน', newHouse('10'));
    const shared = await dwellingHandle('10', UNIT_A);

    const second = await register(UNIT_A, 'นางสมมติ ร่วมบ้าน', { handle: shared });

    // Each read gives the Dwelling a new session-bound handle; the house itself is the same.
    const withoutHandle = ({ handle, ...house }: PersonDwelling) => {
      expect(handle).not.toBe('');
      return house;
    };
    expect(withoutHandle(await dwellingOf(second, UNIT_A))).toEqual(
      withoutHandle(await dwellingOf(first, UNIT_A)),
    );
    const house = (await dwellingsIn(WEST_VILLAGE, UNIT_A)).filter((d) => d.houseNumber === '10');
    expect(house.map((dwelling) => dwelling.residents)).toEqual([
      ['นางสมมติ ร่วมบ้าน', 'นายสมมติ เจ้าบ้าน'],
    ]);
  });
});

interface PersonPage {
  responsibleUnit: { kind: string; serviceUnitId?: string };
  dwelling: PersonDwelling & { residenceFrom: string };
}

async function personPage(handle: string, headers: Record<string, string>) {
  const response = await read(`${REGISTRY}/people/${handle}`, headers);
  expect(response.status).toBe(200);
  return ((await response.json()) as { person: PersonPage }).person;
}

function relocate(handle: string, headers: Record<string, string>, body: unknown) {
  return send('POST', `${REGISTRY}/people/${handle}/relocation`, headers, body);
}

describe('a Relocation (#1 stories 103, 104)', () => {
  it('ends one Residence and begins the next from the Effective Date, leaving the Primary Responsible Unit as it was', async () => {
    const mover = await register(UNIT_A, 'นางสมมติ ย้ายออก', newHouse('20'));
    await register(UNIT_A, 'นายสมมติ อยู่ต่อ', { handle: await dwellingHandle('20', UNIT_A) });

    const response = await relocate(mover, UNIT_A, {
      dwelling: newHouse('21', OTHER_WEST_VILLAGE),
      effectiveDate: '2026-12-14',
    });

    expect(response.status).toBe(200);
    const page = await personPage(mover, UNIT_A);
    expect(page.dwelling).toMatchObject({
      houseNumber: '21',
      village: { code: OTHER_WEST_VILLAGE },
      residenceFrom: '2026-12-14',
    });
    expect(page.responsibleUnit).toEqual({
      kind: 'unit',
      serviceUnitId: UNIT_A_ID,
      name: 'รพ.สต.ย้ายบ้านเอ',
    });
    // The Dwelling left behind does not change, and whoever still lives there stays.
    expect(
      (await dwellingsIn(WEST_VILLAGE, UNIT_A)).find((dwelling) => dwelling.houseNumber === '20')
        ?.residents,
    ).toEqual(['นายสมมติ อยู่ต่อ']);
  });
});

async function refusalOf(response: Response) {
  return { status: response.status, ...((await response.json()) as { error: { code: string } }) };
}

describe('a Relocation that cannot be recorded', () => {
  it('is refused when it is dated before the current Residence began', async () => {
    const mover = await register(UNIT_A, 'นางสมมติ ย้ายย้อน', newHouse('30'));

    const response = await relocate(mover, UNIT_A, {
      dwelling: newHouse('31'),
      effectiveDate: '2026-12-01',
    });

    expect(await refusalOf(response)).toMatchObject({
      status: 422,
      error: { code: 'BEFORE_CURRENT_RESIDENCE' },
    });
    expect((await personPage(mover, UNIT_A)).dwelling.houseNumber).toBe('30');
  });

  it('is refused when the chosen Dwelling is the one the Person already lives at', async () => {
    const mover = await register(UNIT_A, 'นายสมมติ ย้ายที่เดิม', newHouse('32'));

    const response = await relocate(mover, UNIT_A, {
      dwelling: { handle: await dwellingHandle('32', UNIT_A) },
      effectiveDate: '2026-12-14',
    });

    expect(await refusalOf(response)).toMatchObject({
      status: 422,
      error: { code: 'ALREADY_LIVES_THERE' },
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

/** A test-only Module that notes every Relocation it hears of (OI-40). */
const listener: BackendModuleManifest = {
  ...exampleModule,
  moduleId: moduleIdSchema.parse('relocation-listener'),
  ownedTables: { prefix: 'relocation_listener_', tables: ['relocation_listener_heard'] },
  permissions: { namespace: 'relocation-listener', actions: [] },
  routes: new Hono<AppEnv>().get('/heard', async (c) => {
    const { results } = await c.env.DB.prepare('SELECT heard FROM relocation_listener_heard').all<{
      heard: string;
    }>();
    return c.json({ heard: results.map((row) => row.heard) });
  }),
  eventSubscriptions: [
    {
      eventType: 'registry.person-relocated',
      handle: async (event) => [
        {
          sql: 'INSERT INTO relocation_listener_heard (heard) VALUES (?)',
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
      ['relocation-listener', 'activated'],
    ],
  ),
};

describe('a Relocation is recorded and announced (ADR-0013, ADR-0029)', () => {
  beforeAll(async () => {
    await env.DB.prepare('CREATE TABLE relocation_listener_heard (heard TEXT PRIMARY KEY)').run();
  });

  // Characterization: the audit entry and event were written with the Relocation route.
  it('records the Relocation by Person ID, and tells subscribing Modules which Person moved, and nothing more', async () => {
    const before = new Set((await auditEntries('person.register')).map((e) => e.targetReference));
    const mover = await register(UNIT_A, 'นายสมมติ ประกาศย้าย', newHouse('40'));
    const personId = (await auditEntries('person.register'))
      .map((entry) => entry.targetReference)
      .find((reference) => !before.has(reference));

    expect(
      (await relocate(mover, UNIT_A, { dwelling: newHouse('41'), effectiveDate: '2026-12-14' }))
        .status,
    ).toBe(200);
    await createScheduledHandler(withListener)(
      createScheduledController(),
      env,
      createExecutionContext(),
    );

    expect(await auditEntries('person.relocate')).toContainEqual(
      expect.objectContaining({ outcome: 'granted', targetReference: personId }),
    );
    const heard = await createApp(withListener).request(
      `${BASE}/api/modules/relocation-listener/heard`,
      { headers: ADMIN },
      env,
    );
    expect(((await heard.json()) as { heard: string[] }).heard).toContain(`${personId} v2 {}`);
  });

  // Characterization: the list reads each Person's latest Residence.
  it('stops offering a Dwelling once nobody in scope lives there', async () => {
    const mover = await register(UNIT_A, 'นางสมมติ ย้ายหมด', newHouse('50'));

    await relocate(mover, UNIT_A, { dwelling: newHouse('51'), effectiveDate: '2026-12-14' });

    const houses = (await dwellingsIn(WEST_VILLAGE, UNIT_A)).map((d) => d.houseNumber);
    expect(houses).toContain('51');
    expect(houses).not.toContain('50');
  });
});

describe('the houses of a village, in order', () => {
  it('sorts house numbers as staff count them, so 4 comes before 10', async () => {
    await register(UNIT_A, 'นายสมมติ บ้านสิบเอ็ด', newHouse('11', OTHER_WEST_VILLAGE));
    await register(UNIT_A, 'นายสมมติ บ้านสี่', newHouse('4', OTHER_WEST_VILLAGE));
    await register(UNIT_A, 'นายสมมติ บ้านสี่ทับหนึ่ง', newHouse('4/1', OTHER_WEST_VILLAGE));

    const houses = (await dwellingsIn(OTHER_WEST_VILLAGE, UNIT_A)).map((d) => d.houseNumber);

    expect(houses.filter((house) => ['4', '4/1', '11'].includes(house))).toEqual([
      '4',
      '4/1',
      '11',
    ]);
  });
});
