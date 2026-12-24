import { env } from 'cloudflare:workers';
import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { Hono } from 'hono';
import { beforeAll, describe, expect, it } from 'vitest';
import { moduleIdSchema } from '@shared/schemas/modules';
import { createApp, type AppDependencies, type AppEnv } from './app';
import { MODULES } from './modules';
import { registryModule } from './modules/registry/manifest';
import type { BackendModuleManifest } from './platform/modules/manifest';
import { createScheduledHandler } from './scheduled';
import { exampleModule } from './test/example-module';
import { seedAccount } from './test/accounts';
import { activateModule, recordedStatuses } from './test/modules';
import { insertPersonWithoutResidence, named, recordStatus } from './test/registry';

/**
 * The งานของ สสอ. queues and the Unassigned queue (#53; Spec #4 stories 1–4, 10, 17,
 * 19, 88–91, 95, 99), through the Worker HTTP API against Local D1. Synthetic Data
 * only (ADR-0018): every name and code is made up.
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const QUEUES = `${REGISTRY}/work-queues`;
const NOW = Date.parse('2026-12-14T03:00:00.000Z');

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000053a1';
const DHO_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000053a2';
const UNIT_A_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000053a3';
const AUDITOR_ID = '0b9f6a2e-0000-4000-8000-0000000053a4';

const as = (subject: string, session = 'session-1') => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': session,
});
const ADMIN = as('queue-admin');
const DHO = as('queue-dho');
const UNIT_A = as('queue-unit-a');
const AUDITOR = as('queue-auditor');

const UNIT_A_ID = 'SU-T53-A';
const UNIT_B_ID = 'SU-T53-B';
const SUBDISTRICT = '990153';
const SUBDISTRICT_NAME = 'ตำบลคิวสมมติ';
/** In unit A's Service Area. */
const COVERED_VILLAGE = '99015301';
/** In unit A's and unit B's Service Areas. */
const SHARED_VILLAGE = '99015302';
/** In no Service Area. */
const UNCOVERED_VILLAGE = '99015303';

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

function read(
  url: string,
  headers: Record<string, string>,
  dependencies: AppDependencies = at(NOW),
) {
  return createApp(dependencies).request(url, { headers }, env);
}

/** The minimum registration by District Health Office Staff, Unassigned unless a unit is named. */
const registration = (fullName: string, villageCode: string, serviceUnitId?: string) => ({
  ...named(fullName),
  sex: 'female',
  dateOfBirth: { precision: 'year', year: 1946 },
  dwelling: { houseNumber: '1', villageCode },
  nationalId: { answer: 'reason', reason: 'no_card' },
  adl: { totalScore: 5, carriedOutOn: '2026-12-13' },
  responsibleUnit: serviceUnitId ? { kind: 'unit', serviceUnitId } : { kind: 'unassigned' },
});

async function register(fullName: string, villageCode: string, serviceUnitId?: string) {
  const response = await send(
    'POST',
    `${REGISTRY}/people`,
    DHO,
    registration(fullName, villageCode, serviceUnitId),
  );
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

interface UnassignedPerson {
  handle: string;
  fullName: string;
  village: { code: string; villageNumber: number; name: string } | null;
  subdistrict: { code: string; name: string } | null;
  suggestion:
    { kind: 'units'; units: { serviceUnitId: string; name: string }[] } | { kind: 'none' };
}

async function unassigned(headers: Record<string, string> = DHO) {
  const response = await read(`${QUEUES}/unassigned`, headers);
  expect(response.status).toBe(200);
  return ((await response.json()) as { people: UnassignedPerson[] }).people;
}

const namesOf = (people: { fullName: string }[]) => people.map((person) => person.fullName);

beforeAll(async () => {
  for (const [userId, subject, roles, permissionSets] of [
    [ADMIN_ID, 'queue-admin', [{ role: 'system_administrator' }], []],
    [DHO_STAFF_ID, 'queue-dho', [{ role: 'district_health_office_staff' }], []],
    [
      UNIT_A_STAFF_ID,
      'queue-unit-a',
      [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }],
      [],
    ],
    [AUDITOR_ID, 'queue-auditor', [], ['audit_viewer']],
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
    ['/subdistricts', { code: SUBDISTRICT, name: SUBDISTRICT_NAME }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านคิวหนึ่ง' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 2, name: 'บ้านคิวสอง' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 3, name: 'บ้านคิวสาม' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_A_ID, name: 'รพ.สต.คิวเอ', kind: 'health_promoting_hospital' },
    ],
    [
      '/service-units',
      { serviceUnitId: UNIT_B_ID, name: 'สสช.คิวบี', kind: 'community_health_station' },
    ],
  ] as const) {
    expect((await send('POST', `${masterData}${path}`, ADMIN, body)).status).toBe(201);
  }
  for (const [unit, villageCodes] of [
    [UNIT_A_ID, [COVERED_VILLAGE, SHARED_VILLAGE]],
    [UNIT_B_ID, [SHARED_VILLAGE]],
  ] as const) {
    const response = await send('PUT', `${masterData}/service-units/${unit}/service-area`, ADMIN, {
      villageCodes,
    });
    expect(response.status).toBe(200);
  }
});

describe('the Unassigned queue (Spec #4 story 88)', () => {
  it('lists every Active, not Deceased Person with no Primary Responsible Unit, and nobody with one', async () => {
    await register('นางสมมติ ไม่มีหน่วย', COVERED_VILLAGE);
    await register('นายสมมติ มีหน่วยแล้ว', COVERED_VILLAGE, UNIT_A_ID);

    const people = await unassigned();

    expect(namesOf(people)).toContain('นางสมมติ ไม่มีหน่วย');
    expect(namesOf(people)).not.toContain('นายสมมติ มีหน่วยแล้ว');
  });

  // Characterization: the queue reads the same Active, not Deceased rule as every list.
  it('leaves out a Deceased Person and one whose registration has ended', async () => {
    await register('นางสมมติ เสียชีวิตแล้ว', COVERED_VILLAGE);
    await register('นายสมมติ ย้ายออกแล้ว', COVERED_VILLAGE);
    await recordStatus(env.DB, 'นางสมมติ เสียชีวิตแล้ว', { kind: 'vital', status: 'deceased' });
    await recordStatus(env.DB, 'นายสมมติ ย้ายออกแล้ว', { kind: 'registration', status: 'moved_out' });

    const people = await unassigned();

    expect(namesOf(people)).not.toContain('นางสมมติ เสียชีวิตแล้ว');
    expect(namesOf(people)).not.toContain('นายสมมติ ย้ายออกแล้ว');
  });

  // Characterization: the village is joined only if there is one, so nobody is missed.
  it('still lists a Person with no village recorded, with no village and no suggestion', async () => {
    await insertPersonWithoutResidence(
      env.DB,
      '0b9f6a2e-0000-4000-8000-0000000053f1',
      'นางสมมติ ไม่มีที่อยู่',
    );

    const person = (await unassigned()).find((p) => p.fullName === 'นางสมมติ ไม่มีที่อยู่');

    expect(person).toMatchObject({
      village: null,
      subdistrict: null,
      suggestion: { kind: 'none' },
    });
  });
});

interface Entry {
  action: string;
  outcome: string;
  actorId: string;
  targetReference: string | null;
  reason: string | null;
}

async function auditEntries(action: string): Promise<Entry[]> {
  const response = await send('POST', `${BASE}/api/audit/search`, AUDITOR, {
    filters: { moduleId: 'registry', action },
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as { entries: Entry[] }).entries;
}

describe('only District Health Office Staff reach the queues (Spec #4 story 4)', () => {
  // Characterization: queue work is granted to District Health Office Staff alone.
  it('refuses Service Unit Staff and a System Administrator, and records each refusal', async () => {
    const responses = [
      await read(`${QUEUES}/unassigned`, UNIT_A),
      await read(`${QUEUES}/unassigned`, ADMIN),
    ];

    expect(responses.map((response) => response.status)).toEqual([403, 403]);
    const refused = (await auditEntries('queue.read')).filter((e) => e.outcome === 'refused');
    expect(refused.map((entry) => entry.actorId)).toEqual(
      expect.arrayContaining([UNIT_A_STAFF_ID, ADMIN_ID]),
    );
  });
});

describe('a suggested unit for an Unassigned Person (Spec #4 stories 89, 90)', () => {
  it('shows the village and subdistrict, and every unit whose Service Area covers the village as a suggestion', async () => {
    await register('นางสมมติ หมู่สอง', SHARED_VILLAGE);

    const person = (await unassigned()).find((p) => p.fullName === 'นางสมมติ หมู่สอง');

    // A suggestion is never applied by itself: the Person is still Unassigned once shown it.
    expect((await personPage(person!.handle)).responsibleUnit).toEqual({ kind: 'unassigned' });
    expect(person).toMatchObject({
      village: { code: SHARED_VILLAGE, villageNumber: 2, name: 'บ้านคิวสอง' },
      subdistrict: { code: SUBDISTRICT, name: SUBDISTRICT_NAME },
      suggestion: {
        kind: 'units',
        units: [
          { serviceUnitId: UNIT_A_ID, name: 'รพ.สต.คิวเอ' },
          { serviceUnitId: UNIT_B_ID, name: 'สสช.คิวบี' },
        ],
      },
    });
  });

  it('states that no suggestion exists when no Service Area covers the village', async () => {
    await register('นายสมมติ หมู่สาม', UNCOVERED_VILLAGE);

    const person = (await unassigned()).find((p) => p.fullName === 'นายสมมติ หมู่สาม');

    expect(person?.suggestion).toEqual({ kind: 'none' });
  });
});

function assign(handle: string, body: unknown, headers = DHO, dependencies = at(NOW)) {
  return send('POST', `${QUEUES}/unassigned/${handle}/assignment`, headers, body, dependencies);
}

/** The handle the Unassigned queue gives the Person of this name. */
async function queued(fullName: string) {
  const person = (await unassigned()).find((p) => p.fullName === fullName);
  expect(person).toBeDefined();
  return person!.handle;
}

async function myPeople(headers: Record<string, string>) {
  const response = await read(`${REGISTRY}/people`, headers);
  expect(response.status).toBe(200);
  return namesOf(((await response.json()) as { people: { fullName: string }[] }).people);
}

interface CareHistoryEntry {
  responsibleUnit: { kind: string; serviceUnitId?: string; name?: string };
  from: string;
  recordedBy: string | null;
  reason: string | null;
}

async function personPage(handle: string, headers: Record<string, string> = DHO) {
  const response = await read(`${REGISTRY}/people/${handle}`, headers);
  expect(response.status).toBe(200);
  return (
    (await response.json()) as {
      person: { responsibleUnit: { kind: string }; careHistory: CareHistoryEntry[] };
    }
  ).person;
}

const REASON = 'โทรสอบถาม รพ.สต. แล้ว ยืนยันว่าดูแลอยู่';

describe('assigning a unit to an Unassigned Person (Spec #4 stories 91, 99)', () => {
  it("makes the unit the Primary Responsible Unit, so the Person leaves the queue and appears on that unit's list with the assignment in their history", async () => {
    await register('นางสมมติ รอมอบหมาย', COVERED_VILLAGE);
    const handle = await queued('นางสมมติ รอมอบหมาย');

    const response = await assign(handle, { serviceUnitId: UNIT_A_ID, reason: REASON });

    expect(response.status).toBe(200);
    expect(namesOf(await unassigned())).not.toContain('นางสมมติ รอมอบหมาย');
    expect(await myPeople(UNIT_A)).toContain('นางสมมติ รอมอบหมาย');
    const page = await personPage(handle);
    expect(page.responsibleUnit).toEqual({
      kind: 'unit',
      serviceUnitId: UNIT_A_ID,
      name: 'รพ.สต.คิวเอ',
    });
    // Newest first; the Unassigned period stays in history.
    expect(page.careHistory).toEqual([
      {
        responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_A_ID, name: 'รพ.สต.คิวเอ' },
        from: '2026-12-14T03:00:00.000Z',
        to: null,
        recordedBy: 'เจ้าหน้าที่ queue-dho',
        reason: REASON,
      },
      {
        responsibleUnit: { kind: 'unassigned' },
        from: '2026-12-14T03:00:00.000Z',
        to: '2026-12-14T03:00:00.000Z',
        recordedBy: 'เจ้าหน้าที่ queue-dho',
        reason: null,
      },
    ]);
  });
});

async function refusalOf(response: Response) {
  return { status: response.status, ...((await response.json()) as { error: { code: string } }) };
}

describe('an assignment that cannot be made', () => {
  it('is refused without a reason, records the refusal, and leaves the Person Unassigned (story 10)', async () => {
    await register('นายสมมติ ไม่มีเหตุผล', COVERED_VILLAGE);
    const handle = await queued('นายสมมติ ไม่มีเหตุผล');

    const response = await assign(handle, { serviceUnitId: UNIT_A_ID, reason: '   ' });

    expect(await refusalOf(response)).toMatchObject({
      status: 422,
      error: { code: 'REASON_REQUIRED' },
    });
    expect(namesOf(await unassigned())).toContain('นายสมมติ ไม่มีเหตุผล');
    expect(await auditEntries('queue.assign-unit')).toContainEqual(
      expect.objectContaining({ outcome: 'refused', reason: 'REASON_REQUIRED' }),
    );
  });

  it('is refused for any unit not in master data, such as the legacy District Health Office code, so the office is never made responsible (story 95)', async () => {
    await register('นางสมมติ ไม่ใช่ สสอ.', COVERED_VILLAGE);
    const handle = await queued('นางสมมติ ไม่ใช่ สสอ.');

    const responses = [
      // The legacy code the old Care Map gave every unclear record: it is the office, not a unit.
      await assign(handle, { serviceUnitId: '00588', reason: REASON }),
      await assign(handle, { serviceUnitId: 'SU-T53-NONE', reason: REASON }),
    ];

    for (const response of responses) {
      expect(await refusalOf(response)).toMatchObject({
        status: 422,
        error: { code: 'SERVICE_UNIT_NOT_FOUND' },
      });
    }
    expect(namesOf(await unassigned())).toContain('นางสมมติ ไม่ใช่ สสอ.');
  });

  it('is refused once the Person has a unit, so a second decision never overwrites the first (story 18)', async () => {
    await register('นายสมมติ มอบแล้ว', COVERED_VILLAGE);
    const handle = await queued('นายสมมติ มอบแล้ว');
    expect((await assign(handle, { serviceUnitId: UNIT_A_ID, reason: REASON })).status).toBe(200);

    const response = await assign(handle, { serviceUnitId: UNIT_B_ID, reason: REASON });

    expect(await refusalOf(response)).toMatchObject({
      status: 409,
      error: { code: 'NOT_UNASSIGNED' },
    });
    expect(await myPeople(UNIT_A)).toContain('นายสมมติ มอบแล้ว');
    // Characterization: every refusal is recorded with its code (BEH-006).
    const refused = (await auditEntries('queue.assign-unit')).filter(
      (e) => e.outcome === 'refused',
    );
    expect(refused.map((entry) => entry.reason)).toEqual(
      expect.arrayContaining(['NOT_UNASSIGNED', 'SERVICE_UNIT_NOT_FOUND']),
    );
  });

  it('saves only one of two decisions made at the same time', async () => {
    await register('นางสมมติ ตัดสินพร้อมกัน', SHARED_VILLAGE);
    const handle = await queued('นางสมมติ ตัดสินพร้อมกัน');

    const responses = await Promise.all([
      assign(handle, { serviceUnitId: UNIT_A_ID, reason: REASON }),
      assign(handle, { serviceUnitId: UNIT_B_ID, reason: REASON }),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect((await personPage(handle)).careHistory).toHaveLength(2);
  });
});

describe('an assignment is saved whole or not at all (stories 17, 120–122)', () => {
  const brokenSink = {
    statementFor: (db: D1Database) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
  };

  // Characterization: commitChange fails closed when the Audit Log cannot be written (BEH-047).
  it('saves nothing when the Audit Log cannot be written, and the Person stays Unassigned', async () => {
    await register('นางสมมติ บันทึกไม่ได้', COVERED_VILLAGE);
    const handle = await queued('นางสมมติ บันทึกไม่ได้');

    const response = await assign(handle, { serviceUnitId: UNIT_A_ID, reason: REASON }, DHO, {
      ...at(NOW),
      auditSink: brokenSink,
    });

    expect(response.status).toBe(503);
    expect(namesOf(await unassigned())).toContain('นางสมมติ บันทึกไม่ได้');
    expect(await myPeople(UNIT_A)).not.toContain('นางสมมติ บันทึกไม่ได้');
  });

  // Characterization: handles are bound to the session that was given them (#12).
  it('refuses a handle from another session as no such Person', async () => {
    await register('นายสมมติ คนละรอบ', COVERED_VILLAGE);
    const handle = await queued('นายสมมติ คนละรอบ');

    const response = await assign(
      handle,
      { serviceUnitId: UNIT_A_ID, reason: REASON },
      as('queue-dho', 'session-2'),
    );

    expect(await refusalOf(response)).toMatchObject({
      status: 404,
      error: { code: 'PERSON_NOT_FOUND' },
    });
  });
});

/** A test-only Module that notes every change of responsibility it hears of (OI-40). */
const listener: BackendModuleManifest = {
  ...exampleModule,
  moduleId: moduleIdSchema.parse('care-listener'),
  ownedTables: { prefix: 'care_listener_', tables: ['care_listener_heard'] },
  permissions: { namespace: 'care-listener', actions: [] },
  routes: new Hono<AppEnv>().get('/heard', async (c) => {
    const { results } = await c.env.DB.prepare('SELECT heard FROM care_listener_heard').all<{
      heard: string;
    }>();
    return c.json({ heard: results.map((row) => row.heard) });
  }),
  eventSubscriptions: [
    {
      eventType: 'registry.care-responsibility-changed',
      handle: async (event) => [
        {
          sql: 'INSERT INTO care_listener_heard (heard) VALUES (?)',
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
      ['care-listener', 'activated'],
    ],
  ),
};

describe('an assignment is recorded and announced (ADR-0013, ADR-0029)', () => {
  beforeAll(async () => {
    await env.DB.prepare('CREATE TABLE care_listener_heard (heard TEXT PRIMARY KEY)').run();
  });

  it('records the decision by Person ID with its reason and no values, and tells subscribing Modules which Person, and nothing more', async () => {
    const before = new Set((await auditEntries('person.register')).map((e) => e.targetReference));
    await register('นางสมมติ ประกาศหน่วย', COVERED_VILLAGE);
    const personId = (await auditEntries('person.register'))
      .map((entry) => entry.targetReference)
      .find((reference) => !before.has(reference));
    const handle = await queued('นางสมมติ ประกาศหน่วย');

    expect((await assign(handle, { serviceUnitId: UNIT_A_ID, reason: REASON })).status).toBe(200);
    await createScheduledHandler(withListener)(
      createScheduledController(),
      env,
      createExecutionContext(),
    );

    const granted = (await auditEntries('queue.assign-unit')).filter(
      (entry) => entry.targetReference === personId,
    );
    expect(granted).toEqual([
      expect.objectContaining({ outcome: 'granted', actorId: DHO_STAFF_ID, reason: REASON }),
    ]);
    const heard = await createApp(withListener).request(
      `${BASE}/api/modules/care-listener/heard`,
      { headers: ADMIN },
      env,
    );
    expect(((await heard.json()) as { heard: string[] }).heard).toContain(`${personId} v2 {}`);
  });
});

async function counts(headers: Record<string, string> = DHO) {
  return read(`${QUEUES}/counts`, headers);
}

async function openUnassigned() {
  const response = await counts();
  expect(response.status).toBe(200);
  return ((await response.json()) as { unassigned: { open: number } }).unassigned.open;
}

describe('the size of each queue (Spec #4 stories 2, 3)', () => {
  it('counts the open Unassigned Persons, one more for each registered without a unit and one less for each assigned', async () => {
    const before = await openUnassigned();

    await register('นายสมมติ นับเพิ่ม', COVERED_VILLAGE);
    const added = await openUnassigned();
    await assign(await queued('นายสมมติ นับเพิ่ม'), { serviceUnitId: UNIT_A_ID, reason: REASON });

    expect([added, await openUnassigned()]).toEqual([before + 1, before]);
  });

  it('refuses the counts to Service Unit Staff and a System Administrator', async () => {
    expect([(await counts(UNIT_A)).status, (await counts(ADMIN)).status]).toEqual([403, 403]);
  });
});

describe('only District Health Office Staff assign a unit (Spec #4 story 4, stories 121, 123)', () => {
  // Characterization: queue work is granted to District Health Office Staff alone.
  it('refuses Service Unit Staff and a System Administrator, records each refusal, and leaves the Person Unassigned', async () => {
    await register('นางสมมติ ห้ามมอบ', COVERED_VILLAGE);
    const handle = await queued('นางสมมติ ห้ามมอบ');
    const body = { serviceUnitId: UNIT_A_ID, reason: REASON };

    const responses = [await assign(handle, body, UNIT_A), await assign(handle, body, ADMIN)];

    expect(responses.map((response) => response.status)).toEqual([403, 403]);
    expect(namesOf(await unassigned())).toContain('นางสมมติ ห้ามมอบ');
    const refused = (await auditEntries('queue.assign-unit')).filter(
      (entry) => entry.outcome === 'refused' && entry.reason === 'FORBIDDEN',
    );
    expect(refused.map((entry) => entry.actorId)).toEqual(
      expect.arrayContaining([UNIT_A_STAFF_ID, ADMIN_ID]),
    );
  });

  // Characterization: authorization reads the account's roles on every request.
  it('stops working on the next request once the role is revoked', async () => {
    await seedAccount(env.DB, {
      userId: '0b9f6a2e-0000-4000-8000-0000000053a5',
      displayName: 'เจ้าหน้าที่ สสอ. ถูกถอนสิทธิ์',
      status: 'approved',
      issuer: 'test',
      subject: 'queue-dho-revoked',
      roles: [{ role: 'district_health_office_staff' }],
    });
    const revokable = as('queue-dho-revoked');
    await register('นายสมมติ ถอนสิทธิ์', COVERED_VILLAGE);
    expect((await read(`${QUEUES}/unassigned`, revokable)).status).toBe(200);

    await env.DB.prepare('DELETE FROM platform_role_assignment WHERE user_id = ?')
      .bind('0b9f6a2e-0000-4000-8000-0000000053a5')
      .run();

    expect((await read(`${QUEUES}/unassigned`, revokable)).status).toBe(403);
  });
});
