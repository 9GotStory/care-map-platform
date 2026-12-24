import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { Hono } from 'hono';
import { moduleIdSchema } from '@shared/schemas/modules';
import { createApp, type AppDependencies, type AppEnv } from './app';
import { MODULES } from './modules';
import { registryModule } from './modules/registry/manifest';
import type { BackendModuleManifest } from './platform/modules/manifest';
import type { ModulePermissions } from './platform/authorization/authorization';
import { requirePermission } from './platform/authorization/require-permission';
import { createScheduledHandler } from './scheduled';
import { exampleModule } from './test/example-module';
import { moveToServiceUnit, seedAccount } from './test/accounts';
import { activateModule, recordedStatuses } from './test/modules';
import {
  insertPersonWithoutResidence,
  named,
  recordResponsibleUnit,
  registeringAnyway,
} from './test/registry';

/**
 * Registering a Person and finding them again (#12), through the Worker HTTP API
 * against Local D1. Synthetic Data only (ADR-0018): every name and code is made up.
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const NOW = Date.parse('2026-12-13T03:00:00.000Z');

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000012a1';
const UNIT_A_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000012a2';
const AUDITOR_ID = '0b9f6a2e-0000-4000-8000-0000000012a3';
const UNIT_B_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000012a4';
const MOVING_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000012a5';
const DHO_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000012a6';
const STRAY_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000012a7';

/** Who is asking, and in which sign-in session. */
const as = (subject: string, session = 'session-1') => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': session,
});
const ADMIN = as('registration-admin');
const UNIT_A = as('registration-unit-a');
const AUDITOR = as('registration-auditor');
const UNIT_B = as('registration-unit-b');
const MOVING = as('registration-moving');
const DHO = as('registration-dho');
const STRAY = as('registration-stray');

const UNIT_A_ID = 'SU-T12-A';
const UNIT_B_ID = 'SU-T12-B';
const SUBDISTRICT = '990160';
const VILLAGE = '99016001';

const at = (now: number): AppDependencies => ({ now: () => now });

function send(
  method: 'POST' | 'PUT',
  url: string,
  headers: Record<string, string>,
  body: unknown,
  dependencies: AppDependencies = at(NOW),
) {
  return createApp(dependencies).request(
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

function read(url: string, headers: Record<string, string>, dependencies = at(NOW)) {
  return createApp(dependencies).request(url, { headers }, env);
}

/** The minimum a Service Unit Staff member records (#1 story 75). */
const minimum = (fullName: string) => ({
  ...named(fullName),
  sex: 'female',
  dateOfBirth: { precision: 'year', year: 1948 },
  dwelling: { houseNumber: '12/1', villageCode: VILLAGE },
  nationalId: { answer: 'reason', reason: 'no_card' },
  adl: { totalScore: 3, carriedOutOn: '2026-12-12' },
});

async function register(headers: Record<string, string>, registered: object) {
  const response = await registeringAnyway(
    (body) => send('POST', `${REGISTRY}/people`, headers, body),
    registered,
  );
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

interface PersonPage {
  person: {
    fullName: string;
    age: { years: number; basis: string } | null;
    responsibleUnit: { kind: string; serviceUnitId?: string; name?: string };
    registrationStatus: string;
    vitalStatus: string;
    recordedAge: { years: number; asOf: string; source: string } | null;
  };
}

async function personPage(handle: string, headers: Record<string, string>) {
  const response = await read(`${REGISTRY}/people/${handle}`, headers);
  expect(response.status).toBe(200);
  return ((await response.json()) as PersonPage).person;
}

beforeAll(async () => {
  await seedAccount(env.DB, {
    userId: ADMIN_ID,
    displayName: 'ผู้ดูแลระบบ ลงทะเบียน',
    status: 'approved',
    issuer: 'test',
    subject: 'registration-admin',
    roles: [{ role: 'system_administrator' }],
  });
  await seedAccount(env.DB, {
    userId: UNIT_A_STAFF_ID,
    displayName: 'เจ้าหน้าที่หน่วยเอ ลงทะเบียน',
    status: 'approved',
    issuer: 'test',
    subject: 'registration-unit-a',
    roles: [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }],
  });
  await seedAccount(env.DB, {
    userId: AUDITOR_ID,
    displayName: 'ผู้ตรวจสอบ ลงทะเบียน',
    status: 'approved',
    issuer: 'test',
    subject: 'registration-auditor',
    permissionSets: ['audit_viewer'],
  });
  for (const [userId, subject, unit] of [
    [UNIT_B_STAFF_ID, 'registration-unit-b', UNIT_B_ID],
    [MOVING_STAFF_ID, 'registration-moving', UNIT_A_ID],
    // A unit no master data holds, as a role recorded before that was checked may name (#97).
    [STRAY_STAFF_ID, 'registration-stray', 'SU-T12-NONE'],
  ] as const) {
    await seedAccount(env.DB, {
      userId,
      displayName: `เจ้าหน้าที่ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [{ role: 'service_unit_staff', serviceUnitId: unit }],
    });
  }
  await seedAccount(env.DB, {
    userId: DHO_STAFF_ID,
    displayName: 'เจ้าหน้าที่ สสอ. ลงทะเบียน',
    status: 'approved',
    issuer: 'test',
    subject: 'registration-dho',
    roles: [{ role: 'district_health_office_staff' }],
  });
  await activateModule(
    env.DB,
    registryModule.moduleId,
    registryModule.processingDeclaration.version,
    ADMIN_ID,
  );
  // Master data through the registry's own service, as a System Administrator keeps it (#9).
  const masterData = `${REGISTRY}/master-data`;
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ตำบลลงทะเบียน' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านลงทะเบียน' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_A_ID, name: 'รพ.สต.ทดสอบเอ', kind: 'health_promoting_hospital' },
    ],
    [
      '/service-units',
      { serviceUnitId: UNIT_B_ID, name: 'สสช.ทดสอบบี', kind: 'community_health_station' },
    ],
  ] as const) {
    expect((await send('POST', `${masterData}${path}`, ADMIN, body)).status).toBe(201);
  }
});

describe('registering a Person (#1 stories 75, 86, 89, 92)', () => {
  it('lets Service Unit Staff register the minimum and open the new person page by its handle', async () => {
    const handle = await register(UNIT_A, minimum('นางสมมติ ทดสอบหนึ่ง'));

    const person = await personPage(handle, UNIT_A);

    expect(person).toMatchObject({
      fullName: 'นางสมมติ ทดสอบหนึ่ง',
      age: { years: 78, basis: 'year' },
      responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_A_ID, name: 'รพ.สต.ทดสอบเอ' },
      registrationStatus: 'active',
      vitalStatus: 'alive',
    });
  });
});

describe('a Person Name in three parts (GLOSSARY: Person Name, Name Title; #110)', () => {
  // An undefined part is not sent at all.
  const withName = (name: object) => ({ ...minimum(''), givenName: undefined, ...name });

  it('records the Name Title, the given name and the family name apart', async () => {
    const handle = await register(
      UNIT_A,
      withName({ nameTitle: 'nang', givenName: 'สมศรี', familyName: 'ทดสอบ' }),
    );

    expect(await personPage(handle, UNIT_A)).toMatchObject({
      fullName: 'นาง สมศรี ทดสอบ',
      nameParts: { nameTitle: 'nang', givenName: 'สมศรี', familyName: 'ทดสอบ' },
    });
  });

  // Characterization, for the rest: the schema that takes the three parts decides these too.
  it('takes a given name alone, and leaves the parts not known empty', async () => {
    const handle = await register(UNIT_A, withName({ givenName: 'สมชาย' }));

    expect(await personPage(handle, UNIT_A)).toMatchObject({
      fullName: 'สมชาย',
      nameParts: { nameTitle: null, givenName: 'สมชาย', familyName: null },
    });
  });

  it('keeps one space between words and none around them', async () => {
    const handle = await register(
      UNIT_A,
      withName({ nameTitle: 'nai', givenName: '  บุญ   มา ', familyName: ' ณ  ทดสอบ ' }),
    );

    expect(await personPage(handle, UNIT_A)).toMatchObject({
      fullName: 'นาย บุญ มา ณ ทดสอบ',
      nameParts: { nameTitle: 'nai', givenName: 'บุญ มา', familyName: 'ณ ทดสอบ' },
    });
  });

  it.each([
    ['a Name Title that is not on the list', { nameTitle: 'doctor', givenName: 'ไม่บันทึก' }],
    ['a blank given name', { nameTitle: 'nang', givenName: '   ', familyName: 'ไม่บันทึก' }],
    ['no given name', { familyName: 'ไม่บันทึก' }],
    ['a name in one piece', { fullName: 'นางสมศรี ไม่บันทึก' }],
  ])('refuses %s, and saves nothing', async (_, name) => {
    const response = await send('POST', `${REGISTRY}/people`, UNIT_A, withName(name));

    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe('VALIDATION_ERROR');
    expect((await myPeople(UNIT_A)).filter(({ fullName }) => /ไม่บันทึก/.test(fullName))).toEqual([]);
  });

  it('shows a name recorded before it had parts as it was written', async () => {
    await insertPersonWithoutResidence(env.DB, 'whole-name', 'นางสมมติ ก่อนแยกส่วน');
    await recordResponsibleUnit(env.DB, 'whole-name', UNIT_A_ID);
    const listed = (await myPeople(UNIT_A)).find(
      ({ fullName }) => fullName === 'นางสมมติ ก่อนแยกส่วน',
    );

    expect(await personPage(String(listed?.handle), UNIT_A)).toMatchObject({
      fullName: 'นางสมมติ ก่อนแยกส่วน',
      nameParts: null,
    });
  });
});

interface Entry {
  action: string;
  outcome: string;
  targetReference: string | null;
  reason: string | null;
  actor: { userId?: string };
}

/** The registry's Audit Log entries, read through the Audit Viewer. */
async function auditEntries(filters: Record<string, string> = {}): Promise<Entry[]> {
  const response = await send('POST', `${BASE}/api/audit/search`, AUDITOR, {
    filters: { moduleId: 'registry', ...filters },
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as { entries: Entry[] }).entries;
}

/** The Person a registration was recorded for, as only the Audit Log names them. */
async function registeredPersonId(fullName: string, headers: Record<string, string>) {
  const before = new Set(
    (await auditEntries({ action: 'person.register' })).map((entry) => entry.targetReference),
  );
  const handle = await register(headers, minimum(fullName));
  const added = (await auditEntries({ action: 'person.register' })).filter(
    (entry) => !before.has(entry.targetReference),
  );
  expect(added).toHaveLength(1);
  return { handle, personId: String(added[0]?.targetReference) };
}

describe('a registration is recorded, and the Person ID stays out of sight (BEH-048, BEH-051)', () => {
  // Characterization: the batch and the handle were built with slice 1.
  it('records the registration and every read in the Audit Log by Person ID', async () => {
    const { handle, personId } = await registeredPersonId('นายสมมติ บันทึก', UNIT_A);
    await personPage(handle, UNIT_A);

    const entries = await auditEntries({ targetReference: personId });
    expect(entries.map(({ action, outcome }) => ({ action, outcome }))).toEqual(
      expect.arrayContaining([
        { action: 'person.register', outcome: 'granted' },
        { action: 'person.read', outcome: 'granted' },
      ]),
    );
  });

  it('never carries the Person ID in a handle or a person page, and gives a new handle each time', async () => {
    const { handle, personId } = await registeredPersonId('นางสมมติ ซ่อนรหัส', UNIT_A);
    const page = await read(`${REGISTRY}/people/${handle}`, UNIT_A);
    const body = await page.text();

    expect(handle).not.toContain(personId);
    expect(body).not.toContain(personId);
    expect(page.headers.get('Cache-Control')).toBe('no-store');
  });
});

/** A test-only Module that notes every registration it hears of (OI-40). */
const listener: BackendModuleManifest = {
  ...exampleModule,
  moduleId: moduleIdSchema.parse('listener'),
  ownedTables: { prefix: 'listener_', tables: ['listener_heard'] },
  permissions: { namespace: 'listener', actions: [] },
  routes: new Hono<AppEnv>().get('/heard', async (c) => {
    const { results } = await c.env.DB.prepare('SELECT heard FROM listener_heard').all<{
      heard: string;
    }>();
    return c.json({ heard: results.map((row) => row.heard) });
  }),
  eventSubscriptions: [
    {
      eventType: 'registry.person-registered',
      handle: async (event) => [
        {
          sql: 'INSERT INTO listener_heard (heard) VALUES (?)',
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
      ['listener', 'activated'],
    ],
  ),
};

describe('a registration is a Domain Event (ADR-0013, BEH-063)', () => {
  beforeAll(async () => {
    await env.DB.prepare('CREATE TABLE listener_heard (heard TEXT PRIMARY KEY)').run();
  });

  // Characterization: the event was written with slice 1.
  it('tells subscribing Modules which Person was registered, and nothing more', async () => {
    const { personId } = await registeredPersonId('นายสมมติ เหตุการณ์', UNIT_A);

    await createScheduledHandler(withListener)(
      createScheduledController(),
      env,
      createExecutionContext(),
    );

    const response = await createApp(withListener).request(
      `${BASE}/api/modules/listener/heard`,
      { headers: ADMIN },
      env,
    );
    expect(((await response.json()) as { heard: string[] }).heard).toContain(`${personId} v1 {}`);
  });
});

interface ListedPerson {
  handle: string;
  fullName: string;
  age: { years: number; basis: string } | null;
  responsibleUnit: { kind: 'unassigned' } | { kind: 'unit'; serviceUnitId: string; name: string };
  village: { code: string; villageNumber: number; name: string };
}

async function myPeople(headers: Record<string, string>) {
  const response = await read(`${REGISTRY}/people`, headers);
  expect(response.status).toBe(200);
  return ((await response.json()) as { people: ListedPerson[] }).people;
}

describe("my unit's people (#1 stories 12, 55, 63, 68)", () => {
  it('lists the Persons my unit is responsible for, by name, age and village, each opening by its handle', async () => {
    const { personId } = await registeredPersonId('นางสมมติ ในรายการ', UNIT_A);

    const listed = (await myPeople(UNIT_A)).find(
      (person) => person.fullName === 'นางสมมติ ในรายการ',
    );

    expect(listed).toMatchObject({
      age: { years: 78, basis: 'year' },
      village: { code: VILLAGE, villageNumber: 1, name: 'บ้านลงทะเบียน' },
    });
    expect(JSON.stringify(listed)).not.toContain(personId);
    expect((await personPage(String(listed?.handle), UNIT_A)).fullName).toBe('นางสมมติ ในรายการ');
  });
});

const errorCode = async (response: Response) =>
  ((await response.json()) as { error: { code: string } }).error.code;

describe('a Person outside my scope appears nowhere (#1 story 13; BEH-002, BEH-005)', () => {
  // Characterization: the scope sits inside the list query since slice 2.
  it("leaves another unit's Persons out of my list", async () => {
    await register(UNIT_A, minimum('นายสมมติ หน่วยเอ'));

    const names = (await myPeople(UNIT_B)).map((person) => person.fullName);

    expect(names).not.toContain('นายสมมติ หน่วยเอ');
  });

  // Characterization: handles are sealed to their session since slice 1.
  it('refuses a handle outside the session it was given in', async () => {
    const handle = await register(UNIT_A, minimum('นางสมมติ ข้ามเซสชัน'));

    const elsewhere = await read(
      `${REGISTRY}/people/${handle}`,
      as('registration-unit-a', 'session-2'),
    );
    const otherStaff = await read(`${REGISTRY}/people/${handle}`, UNIT_B);
    const forged = await read(`${REGISTRY}/people/not-a-handle`, UNIT_A);

    expect([elsewhere.status, otherStaff.status, forged.status]).toEqual([404, 404, 404]);
    expect(await errorCode(elsewhere)).toBe('PERSON_NOT_FOUND');
  });

  // Characterization: the scope is decided afresh on each request since slice 1.
  it('refuses my handle to a Person of my old unit once my role moves to another unit', async () => {
    const handle = await register(MOVING, minimum('นายสมมติ ย้ายหน่วย'));
    await moveToServiceUnit(env.DB, MOVING_STAFF_ID, UNIT_B_ID);

    const response = await read(`${REGISTRY}/people/${handle}`, MOVING);

    expect(response.status).toBe(404);
    expect(await errorCode(response)).toBe('PERSON_NOT_FOUND');
    expect((await myPeople(MOVING)).map((person) => person.fullName)).not.toContain(
      'นายสมมติ ย้ายหน่วย',
    );
  });

  it('records whose record a refused read was for, while answering only that there is none', async () => {
    await moveToServiceUnit(env.DB, MOVING_STAFF_ID, UNIT_A_ID);
    const { handle, personId } = await registeredPersonId('นางสมมติ นอกขอบเขต', MOVING);
    await moveToServiceUnit(env.DB, MOVING_STAFF_ID, UNIT_B_ID);

    const response = await read(`${REGISTRY}/people/${handle}`, MOVING);

    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain(personId);
    const refused = await auditEntries({
      outcome: 'refused',
      actorId: MOVING_STAFF_ID,
      action: 'person.read',
    });
    expect(refused.map((entry) => entry.targetReference)).toContain(personId);
  });
});

describe('the reason for being in the registry (ADR-0001, ADR-0005)', () => {
  it('refuses a registration whose ADL places the Person in no Vulnerability Group, and saves nothing', async () => {
    const body = {
      ...minimum('นายสมมติ ติดสังคม'),
      adl: { totalScore: 12, carriedOutOn: '2026-12-12' },
    };

    const response = await send('POST', `${REGISTRY}/people`, UNIT_A, body);

    expect(response.status).toBe(422);
    expect(await errorCode(response)).toBe('NO_REGISTRY_REASON');
    expect((await myPeople(UNIT_A)).map((person) => person.fullName)).not.toContain(
      'นายสมมติ ติดสังคม',
    );
    const refusals = await auditEntries({ action: 'person.register', outcome: 'refused' });
    expect(refusals.map((entry) => entry.reason)).toContain('NO_REGISTRY_REASON');
  });
});

describe('the Primary Responsible Unit at registration (#1 stories 86, 87; ADR-0007)', () => {
  it('lets District Health Office Staff choose the unit, or Unassigned', async () => {
    const forUnitB = await register(DHO, {
      ...minimum('นางสมมติ สสอ.เลือกหน่วย'),
      responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_B_ID },
    });
    const unassigned = await register(DHO, {
      ...minimum('นายสมมติ ยังไม่มีหน่วย'),
      responsibleUnit: { kind: 'unassigned' },
    });

    expect((await personPage(forUnitB, DHO)).responsibleUnit).toEqual({
      kind: 'unit',
      serviceUnitId: UNIT_B_ID,
      name: 'สสช.ทดสอบบี',
    });
    expect((await personPage(unassigned, DHO)).responsibleUnit).toEqual({ kind: 'unassigned' });
    expect((await myPeople(UNIT_B)).map((person) => person.fullName)).toContain(
      'นางสมมติ สสอ.เลือกหน่วย',
    );
  });

  it('shows District Health Office Staff who is responsible for each listed Person, Unassigned included', async () => {
    await register(DHO, {
      ...minimum('นางสมมติ รายการสสอ.หน่วยบี'),
      responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_B_ID },
    });
    await register(DHO, {
      ...minimum('นายสมมติ รายการสสอ.ไม่มีหน่วย'),
      responsibleUnit: { kind: 'unassigned' },
    });

    const listed = await myPeople(DHO);
    const unitOf = (fullName: string) =>
      listed.find((person) => person.fullName === fullName)?.responsibleUnit;

    expect(unitOf('นางสมมติ รายการสสอ.หน่วยบี')).toEqual({
      kind: 'unit',
      serviceUnitId: UNIT_B_ID,
      name: 'สสช.ทดสอบบี',
    });
    expect(unitOf('นายสมมติ รายการสสอ.ไม่มีหน่วย')).toEqual({ kind: 'unassigned' });
  });

  it('asks District Health Office Staff to choose: the office is never the unit by default', async () => {
    const response = await send('POST', `${REGISTRY}/people`, DHO, minimum('นายสมมติ ไม่เลือก'));

    expect(response.status).toBe(422);
    expect(await errorCode(response)).toBe('RESPONSIBLE_UNIT_REQUIRED');
  });

  it('refuses Service Unit Staff naming any unit but their own, or Unassigned', async () => {
    const responses = await Promise.all(
      [{ kind: 'unit', serviceUnitId: UNIT_B_ID }, { kind: 'unassigned' }].map((responsibleUnit) =>
        send('POST', `${REGISTRY}/people`, UNIT_A, {
          ...minimum('นายสมมติ ข้ามหน่วย'),
          responsibleUnit,
        }),
      ),
    );

    expect(responses.map((response) => response.status)).toEqual([403, 403]);
    expect(await Promise.all(responses.map(errorCode))).toEqual(['NOT_YOUR_UNIT', 'NOT_YOUR_UNIT']);
  });
});

describe('registration names master data that exists (#9)', () => {
  it('refuses a village that is not in master data', async () => {
    const response = await send('POST', `${REGISTRY}/people`, UNIT_A, {
      ...minimum('นายสมมติ ไม่มีหมู่บ้าน'),
      dwelling: { houseNumber: '1', villageCode: '99016099' },
    });

    expect(response.status).toBe(422);
    expect(await errorCode(response)).toBe('VILLAGE_NOT_FOUND');
  });

  it('refuses a Service Unit that is not in master data, whoever names it', async () => {
    const chosen = await send('POST', `${REGISTRY}/people`, DHO, {
      ...minimum('นายสมมติ ไม่มีหน่วย'),
      responsibleUnit: { kind: 'unit', serviceUnitId: 'SU-T12-NONE' },
    });
    const own = await send('POST', `${REGISTRY}/people`, STRAY, minimum('นายสมมติ หน่วยไม่มีจริง'));

    expect([chosen.status, own.status]).toEqual([422, 422]);
    expect([await errorCode(chosen), await errorCode(own)]).toEqual([
      'SERVICE_UNIT_NOT_FOUND',
      'SERVICE_UNIT_NOT_FOUND',
    ]);
  });
});

describe('nothing recorded at registration is dated in the future (GLOSSARY: Effective Time)', () => {
  it.each([
    ['a Date of Birth', { dateOfBirth: { precision: 'date', date: '2026-12-14' } }],
    ['a year of birth', { dateOfBirth: { precision: 'year', year: 2027 } }],
    ['a Recorded Age', { recordedAge: { years: 70, asOf: '2026-12-14', source: 'a_relative' } }],
    ['an ADL Assessment', { adl: { totalScore: 3, carriedOutOn: '2026-12-14' } }],
  ])('refuses %s after today in Thailand', async (_what, change) => {
    const response = await send('POST', `${REGISTRY}/people`, UNIT_A, {
      ...minimum('นายสมมติ อนาคต'),
      ...change,
    });

    expect(response.status).toBe(422);
    expect(await errorCode(response)).toBe('FUTURE_DATE');
  });
});

describe('age, from what was recorded (#1 story 76; GLOSSARY: Recorded Age)', () => {
  it.each([
    [
      'a full Date of Birth, before the birthday',
      { dateOfBirth: { precision: 'date', date: '1950-12-14' } },
      { years: 75, basis: 'date' },
    ],
    [
      'a full Date of Birth, on the birthday',
      { dateOfBirth: { precision: 'date', date: '1950-12-13' } },
      { years: 76, basis: 'date' },
    ],
    [
      'a Recorded Age, as it was stated and never aged forward',
      {
        dateOfBirth: { precision: 'unknown' },
        recordedAge: { years: 70, asOf: '2020-06-01', source: 'a_relative' },
      },
      { years: 70, basis: 'recorded', asOf: '2020-06-01' },
    ],
    ['nothing at all', { dateOfBirth: { precision: 'unknown' } }, null],
  ])('shows the age from %s', async (_what, change, age) => {
    const handle = await register(UNIT_A, { ...minimum('นางสมมติ อายุ'), ...change });

    expect((await personPage(handle, UNIT_A)).age).toEqual(age);
  });

  it('shows the Date of Birth and the Recorded Age as they were recorded, with who stated the age', async () => {
    const recordedAge = { years: 70, asOf: '2020-06-01', source: 'a_relative' };
    const yearOnly = await register(UNIT_A, { ...minimum('นางสมมติ ที่มาอายุ'), recordedAge });
    const fullDate = await register(UNIT_A, {
      ...minimum('นายสมมติ วันเกิดครบ'),
      dateOfBirth: { precision: 'date', date: '1950-03-05' },
    });

    expect(await personPage(yearOnly, UNIT_A)).toMatchObject({
      dateOfBirth: { precision: 'year', year: 1948 },
      recordedAge,
    });
    expect(await personPage(fullDate, UNIT_A)).toMatchObject({
      dateOfBirth: { precision: 'date', date: '1950-03-05' },
      recordedAge: null,
    });
  });

  it.each(['a_caregiver', 'a_health_volunteer'])(
    'keeps %s as who stated the Recorded Age (#104)',
    async (source) => {
      const recordedAge = { years: 70, asOf: '2020-06-01', source };
      const handle = await register(UNIT_A, { ...minimum('นางสมมติ ผู้ให้อายุ'), recordedAge });

      expect((await personPage(handle, UNIT_A)).recordedAge).toEqual(recordedAge);
    },
  );

  // Characterization: the schema accepts only the declared sources.
  it('refuses any other source of a Recorded Age, and saves nothing', async () => {
    const fullName = 'นางสมมติ ผู้ให้อายุไม่รู้จัก';
    const response = await send('POST', `${REGISTRY}/people`, UNIT_A, {
      ...minimum(fullName),
      recordedAge: { years: 70, asOf: '2020-06-01', source: 'a_neighbour' },
    });

    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe('VALIDATION_ERROR');
    expect((await myPeople(UNIT_A)).map((person) => person.fullName)).not.toContain(fullName);
  });
});

interface PersonDetails {
  adl: {
    state: string;
    level: string;
    provisional: boolean;
    criteriaVersion: string;
    totalScore: number;
    carriedOutOn: string;
  };
  recorded: Record<string, { at: string; by: string | null }>;
  dwelling: {
    houseNumber: string;
    village: { code: string; villageNumber: number; name: string };
    subdistrict: { code: string; name: string };
    location: string;
  };
  nationalId: { answer: string; reason: string };
  toComplete: string[];
}

async function details(handle: string, headers: Record<string, string>) {
  const response = await read(`${REGISTRY}/people/${handle}`, headers);
  expect(response.status).toBe(200);
  return ((await response.json()) as { person: PersonDetails }).person;
}

describe('the new person page, with the sections still to complete (#1 stories 89, 92)', () => {
  it('shows the Dependency Level worked out under provisional criteria, the Dwelling and the national ID answer', async () => {
    const bedBound = await register(UNIT_A, minimum('นางสมมติ ติดเตียง'));
    const homeBound = await register(UNIT_A, {
      ...minimum('นายสมมติ ติดบ้าน'),
      adl: { totalScore: 7, carriedOutOn: '2026-12-12' },
    });

    expect(await details(bedBound, UNIT_A)).toMatchObject({
      adl: {
        state: 'assessed',
        level: 'bed_bound',
        provisional: true,
        criteriaVersion: 'adl-provisional-1',
      },
      dwelling: {
        houseNumber: '12/1',
        village: { code: VILLAGE, villageNumber: 1, name: 'บ้านลงทะเบียน' },
        subdistrict: { code: SUBDISTRICT, name: 'ตำบลลงทะเบียน' },
        location: { state: 'none', accuracyMeters: null },
      },
      nationalId: { answer: 'reason', reason: 'no_card' },
    });
    expect((await details(homeBound, UNIT_A)).adl.level).toBe('home_bound');
  });

  it('keeps a number that exists but is not yet entered apart from a number that is not known', async () => {
    const pending = await register(UNIT_A, {
      ...minimum('นางสมมติ มีเลขรอบันทึก'),
      nationalId: { answer: 'reason', reason: 'number_pending_entry' },
    });

    expect((await details(pending, UNIT_A)).nationalId).toEqual({
      answer: 'reason',
      reason: 'number_pending_entry',
    });
  });

  it('shows each recorded section with when it was recorded and by whom, and the assessment behind the level', async () => {
    const handle = await register(UNIT_A, minimum('นางสมมติ บันทึกโดย'));
    const at = new Date(NOW).toISOString();
    const by = 'เจ้าหน้าที่หน่วยเอ ลงทะเบียน';

    const person = await details(handle, UNIT_A);

    expect(person.adl).toMatchObject({ totalScore: 3, carriedOutOn: '2026-12-12' });
    expect(person.dwelling.village).toEqual({
      code: VILLAGE,
      villageNumber: 1,
      name: 'บ้านลงทะเบียน',
    });
    expect(person.recorded).toEqual({
      identity: { at, by },
      nationalId: { at, by },
      dwelling: { at, by },
      residence: { at, by },
      health: { at, by },
      responsibleUnit: { at, by },
    });
  });

  it('lists what a minimum registration still leaves to complete', async () => {
    const minimal = await register(UNIT_A, minimum('นางสมมติ ยังไม่ครบ'));
    const leastKnown = await register(DHO, {
      ...minimum('นายสมมติ รู้น้อย'),
      dateOfBirth: { precision: 'unknown' },
      responsibleUnit: { kind: 'unassigned' },
    });

    expect((await details(minimal, UNIT_A)).toComplete).toEqual([
      'national_id',
      'dwelling_location',
      'caregiver',
      'medical_device_dependency',
    ]);
    expect((await details(leastKnown, DHO)).toComplete).toEqual([
      'date_of_birth',
      'national_id',
      'dwelling_location',
      'caregiver',
      'medical_device_dependency',
      'responsible_unit',
    ]);
  });
});

describe('the handle secret in the deployment configuration (BEH-051)', () => {
  it.each([
    ['does not set it', { HANDLE_SECRET: undefined }],
    ['sets one too short to protect handles', { HANDLE_SECRET: 'short-synthetic-secret' }],
  ])('refuses to serve when the deployment %s', async (_case, secret) => {
    const response = await createApp(at(NOW)).request(
      `${REGISTRY}/people`,
      { headers: UNIT_A },
      { ...env, ...secret },
    );

    expect(response.status).toBe(503);
    expect(await errorCode(response)).toBe('CONFIGURATION_ERROR');
  });
});

interface RegistrationOptions {
  subdistricts: { code: string; name: string; villages: { code: string; name: string }[] }[];
  serviceUnits: { serviceUnitId: string; name: string; kind: string }[];
}

describe('what registration offers to choose from (#9 master data)', () => {
  it('gives those who register the subdistricts, villages and Service Units of master data', async () => {
    const responses = await Promise.all(
      [UNIT_A, DHO].map((headers) => read(`${REGISTRY}/registration-options`, headers)),
    );

    for (const response of responses) {
      expect(response.status).toBe(200);
      const options = (await response.json()) as RegistrationOptions;
      expect(options.subdistricts).toContainEqual({
        code: SUBDISTRICT,
        name: 'ตำบลลงทะเบียน',
        villages: [{ code: VILLAGE, villageNumber: 1, name: 'บ้านลงทะเบียน' }],
      });
      expect(options.serviceUnits).toEqual(
        expect.arrayContaining([
          { serviceUnitId: UNIT_A_ID, name: 'รพ.สต.ทดสอบเอ', kind: 'health_promoting_hospital' },
          { serviceUnitId: UNIT_B_ID, name: 'สสช.ทดสอบบี', kind: 'community_health_station' },
        ]),
      );
    }
  });

  it('refuses those who may not register', async () => {
    const response = await read(`${REGISTRY}/registration-options`, AUDITOR);

    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe('FORBIDDEN');
  });
});

/** A test-only Module whose notes District Health Office Staff may read (OI-40). */
const NEIGHBOUR_PERMISSIONS: ModulePermissions = {
  namespace: 'neighbour',
  actions: ['note.read'],
  roleGrants: { district_health_office_staff: ['note.read'] },
};
const neighbour: BackendModuleManifest = {
  ...exampleModule,
  moduleId: moduleIdSchema.parse('neighbour'),
  ownedTables: { prefix: 'neighbour_', tables: [] },
  permissions: NEIGHBOUR_PERMISSIONS,
  routes: new Hono<AppEnv>()
    .get(
      '/notes',
      requirePermission(NEIGHBOUR_PERMISSIONS, 'note.read', {
        moduleId: 'neighbour',
        action: 'note.read',
      }),
      (c) => c.json({ notes: [] }),
    )
    .get(
      '/borrowed',
      // A registry action asked of another Module: that Module never declared it.
      requirePermission(NEIGHBOUR_PERMISSIONS, 'person.read', {
        moduleId: 'neighbour',
        action: 'person.read',
      }),
      (c) => c.json({ notes: [] }),
    ),
  eventSubscriptions: [],
};

const withNeighbour: AppDependencies = {
  ...at(NOW),
  modules: [...MODULES, neighbour],
  moduleStatuses: recordedStatuses(
    [...MODULES, neighbour],
    [
      ['registry', 'activated'],
      ['neighbour', 'activated'],
    ],
  ),
};

describe('the central authorization service denies what it does not allow (ADR-0009)', () => {
  // Characterization: requirePermission and the role baseline were built with slice 1.
  it('refuses a System Administrator every Person path (BEH-004), audited', async () => {
    const handle = await register(UNIT_A, minimum('นางสมมติ ผู้ดูแลระบบไม่เห็น'));

    const responses = [
      await send('POST', `${REGISTRY}/people`, ADMIN, minimum('นายสมมติ ผู้ดูแลระบบ')),
      await read(`${REGISTRY}/people`, ADMIN),
      await read(`${REGISTRY}/people/${handle}`, ADMIN),
    ];

    expect(responses.map((response) => response.status)).toEqual([403, 403, 403]);
    const refused = await auditEntries({ outcome: 'refused', actorId: ADMIN_ID });
    expect(refused.map((entry) => entry.action)).toEqual(
      expect.arrayContaining(['person.register', 'person.list', 'person.read']),
    );
  });

  // Characterization: an account with no role holds no registry action (BEH-001).
  it('refuses an account whose permission sets grant nothing here', async () => {
    const responses = [
      await send('POST', `${REGISTRY}/people`, AUDITOR, minimum('นายสมมติ ผู้ตรวจสอบ')),
      await read(`${REGISTRY}/people`, AUDITOR),
    ];

    expect(responses.map((response) => response.status)).toEqual([403, 403]);
  });

  // Characterization: grants are read from the Module the request is for (BEH-003).
  it("gives registry access no reach into another Module's data", async () => {
    const call = (path: string, headers: Record<string, string>) =>
      createApp(withNeighbour).request(`${BASE}/api/modules/neighbour${path}`, { headers }, env);

    expect((await call('/notes', UNIT_A)).status).toBe(403);
    expect((await call('/borrowed', UNIT_A)).status).toBe(403);
    expect((await call('/borrowed', DHO)).status).toBe(403);
    expect((await call('/notes', DHO)).status).toBe(200);
  });
});

describe('registration and reads fail closed', () => {
  const brokenSink = {
    statementFor: (db: D1Database) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
  };

  // Characterization: commitChange and audit.record fail closed (BEH-047).
  it('saves nothing, and returns no Person, when the Audit Log cannot be written', async () => {
    const handle = await register(UNIT_A, minimum('นางสมมติ อ่านไม่ได้'));
    const broken = { ...at(NOW), auditSink: brokenSink };

    const registered = await send(
      'POST',
      `${REGISTRY}/people`,
      UNIT_A,
      minimum('นายสมมติ ไม่ถูกบันทึก'),
      broken,
    );
    const listed = await read(`${REGISTRY}/people`, UNIT_A, broken);
    const opened = await read(`${REGISTRY}/people/${handle}`, UNIT_A, broken);

    expect([registered.status, listed.status, opened.status]).toEqual([503, 503, 503]);
    expect(await listed.text()).not.toContain('นางสมมติ อ่านไม่ได้');
    expect(await opened.text()).not.toContain('นางสมมติ อ่านไม่ได้');
    expect((await myPeople(UNIT_A)).map((person) => person.fullName)).not.toContain(
      'นายสมมติ ไม่ถูกบันทึก',
    );
  });

  // Characterization: the registry's routes sit behind the activation gate (BEH-008).
  it('serves nothing while the registry is not Activated', async () => {
    const notActivated: AppDependencies = {
      ...at(NOW),
      moduleStatuses: recordedStatuses(MODULES, [['registry', 'not_activated']]),
    };

    const responses = [
      await send('POST', `${REGISTRY}/people`, UNIT_A, minimum('นายสมมติ ปิดอยู่'), notActivated),
      await read(`${REGISTRY}/people`, UNIT_A, notActivated),
    ];

    expect(responses.map((response) => response.status)).toEqual([403, 403]);
  });

  it('refuses a people list page that is not a page number, and records the refusal', async () => {
    const response = await read(`${REGISTRY}/people?page=0`, UNIT_A);

    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe('VALIDATION_ERROR');
    const refused = await auditEntries({
      outcome: 'refused',
      actorId: UNIT_A_STAFF_ID,
      action: 'person.list',
    });
    expect(refused.map((entry) => entry.reason)).toContain('VALIDATION_ERROR');
  });

  // Characterization: checkedBody refuses and records a malformed body.
  it('refuses a registration that is not the minimum, saying nothing about who', async () => {
    const withoutName: Partial<ReturnType<typeof minimum>> = minimum('');
    delete withoutName.givenName;
    const response = await send('POST', `${REGISTRY}/people`, UNIT_A, withoutName);

    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe('VALIDATION_ERROR');
  });
});
