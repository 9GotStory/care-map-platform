import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { createApp, type AppDependencies } from './app';
import { MODULES } from './modules';
import { registryModule } from './modules/registry/manifest';
import { createScheduledHandler } from './scheduled';
import { seedAccount } from './test/accounts';
import { createEnrollmentTable, enrollingModule } from './test/enrolling-module';
import { activateModule } from './test/modules';
import { overtakenBy } from './test/overtaken';
import { named, recordSupportingCareUnit } from './test/registry';

/**
 * Moved Out, Inactive, Return to Active and Registered in Error (#22; Spec #1 stories 22 and
 * 115 to 118), through the Worker HTTP API and the scheduler against Local D1. Synthetic Data
 * only (ADR-0018): every name, code and date is made up.
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const NOW = Date.parse('2026-12-17T03:00:00.000Z');
const TODAY = '2026-12-17';
const YESTERDAY = '2026-12-16';

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000022a1';
const STEWARD_ID = '0b9f6a2e-0000-4000-8000-0000000022a2';
const DHO_ID = '0b9f6a2e-0000-4000-8000-0000000022a3';
const UNIT_A_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000022a4';
const UNIT_B_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000022a5';
const AUDITOR_ID = '0b9f6a2e-0000-4000-8000-0000000022a6';

type Headers = Record<string, string>;
const as = (subject: string): Headers => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': 'session-1',
});
const ADMIN = as('status-admin');
/** District Health Office Staff who hold the Registry Steward permission set, and who do not. */
const STEWARD = as('status-steward');
const DHO = as('status-dho');
const UNIT_A = as('status-unit-a');
const UNIT_B = as('status-unit-b');
const AUDITOR = as('status-auditor');

const UNIT_A_ID = 'SU-T22-A';
const UNIT_B_ID = 'SU-T22-B';
const UNIT_C_ID = 'SU-T22-C';
const SUBDISTRICT = '990122';
const VILLAGE = '99012201';

const ENROLLING = enrollingModule('status-care');

const at = (now = NOW): AppDependencies => ({
  now: () => now,
  modules: [...MODULES, ENROLLING],
});

function post(
  url: string,
  headers: Headers,
  body: unknown,
  dependencies = at(),
  bindings: Env = env,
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
    bindings,
  );
}

const read = (url: string, headers: Headers) => createApp(at()).request(url, { headers }, env);

/** The scheduler's ticks at one moment, enough to work through what earlier tests left queued. */
async function tick(now = NOW) {
  const handler = createScheduledHandler(at(now));
  for (let run = 0; run < 6; run += 1) {
    await handler(
      createScheduledController({ scheduledTime: new Date(now) }),
      env as unknown as Cloudflare.Env,
      createExecutionContext(),
    );
  }
}

/** An Audit Log that cannot be written: a save that depends on it must save nothing (BEH-047). */
const brokenSink = {
  statementFor: (db: D1Database) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
};

const person = (handle: string, path = '') => `${REGISTRY}/people/${handle}${path}`;

/** Registers a Person of unit A, Bed-bound by a score of 3, and answers the registrar's handle. */
async function register(fullName: string, more: Record<string, unknown> = {}, headers = UNIT_A) {
  const registration = {
    ...named(fullName),
    sex: 'female',
    dateOfBirth: { precision: 'year', year: 1946 },
    dwelling: { houseNumber: '22', villageCode: VILLAGE },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 3, carriedOutOn: '2026-12-10' },
    ...more,
  };
  // Registered a week before, so that what follows can be dated in between.
  const response = await post(
    `${REGISTRY}/people`,
    headers,
    registration,
    at(Date.parse('2026-12-11T03:00:00.000Z')),
  );
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

interface ChecklistItem {
  kind: string;
  vulnerabilityGroup?: string;
  unit?: { serviceUnitId: string };
}

interface PersonPage {
  registrationStatus: string;
  registrationStatusRecord: unknown;
  earlierRegistrationStatuses: unknown[];
  movedOut: { checklist: ChecklistItem[]; endsYourAccess: boolean } | null;
  statusChangesOffered: string[];
  temporaryReasonStands: boolean;
  canRequestTransfer: boolean;
  vitalStatus: string;
  responsibleUnit: { kind: string; serviceUnitId?: string };
  memberships: { current: { vulnerabilityGroup: string; since: string }[]; earlier: unknown[] };
  dwelling: { houseNumber: string } | null;
  residenceHistory: { earlier: unknown[] };
  supportingUnits: { current: unknown[]; earlier: unknown[] };
  adlHistory: { handle: string; canMarkInError: boolean }[];
  openItems: unknown[];
  toComplete: string[];
}

async function pageOf(handle: string, headers: Headers = UNIT_A) {
  const response = await read(person(handle), headers);
  expect(response.status).toBe(200);
  return ((await response.json()) as { person: PersonPage }).person;
}

/** The names this reader's working list holds when it is kept to one name. */
async function listed(fullName: string, headers: Headers) {
  const response = await post(`${REGISTRY}/people/list`, headers, { name: fullName });
  expect(response.status).toBe(200);
  const { people } = (await response.json()) as { people: { fullName: string }[] };
  return people.map((listing) => listing.fullName);
}

async function found(fullName: string, headers: Headers) {
  const response = await post(`${REGISTRY}/people/search`, headers, { name: fullName });
  expect(response.status).toBe(200);
  return ((await response.json()) as { people: { handle: string; registrationStatus: string }[] })
    .people;
}

/** The handle this reader is given for the Person of this name, by search. */
async function handleFor(fullName: string, headers: Headers) {
  const people = await found(fullName, headers);
  expect(people).toHaveLength(1);
  return people[0]?.handle ?? '';
}

async function refusalOf(response: Response) {
  const { error } = (await response.json()) as { error: { code: string } };
  return [response.status, error.code];
}

interface AuditEntry {
  action: string;
  outcome: string;
  actorId: string;
  reason: string | null;
}

async function auditEntries(action: string): Promise<AuditEntry[]> {
  const response = await post(`${BASE}/api/audit/search`, AUDITOR, {
    filters: { moduleId: 'registry', action },
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as { entries: AuditEntry[] }).entries;
}

const moveOut = (handle: string, headers: Headers = UNIT_A, more = {}) =>
  post(person(handle, '/moved-out'), headers, {
    movedOutOn: YESTERDAY,
    reason: 'ไปอยู่กับลูกต่างอำเภอ',
    ...more,
  });

beforeAll(async () => {
  for (const [userId, subject, roles, permissionSets] of [
    [ADMIN_ID, 'status-admin', [{ role: 'system_administrator' }], []],
    [
      STEWARD_ID,
      'status-steward',
      [{ role: 'district_health_office_staff' }],
      ['registry_steward'],
    ],
    [DHO_ID, 'status-dho', [{ role: 'district_health_office_staff' }], []],
    [
      UNIT_A_STAFF_ID,
      'status-unit-a',
      [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }],
      [],
    ],
    [
      UNIT_B_STAFF_ID,
      'status-unit-b',
      [{ role: 'service_unit_staff', serviceUnitId: UNIT_B_ID }],
      [],
    ],
    [AUDITOR_ID, 'status-auditor', [], ['audit_viewer']],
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
  await createEnrollmentTable(env.DB, ENROLLING.moduleId);
  for (const { moduleId, processingDeclaration } of [registryModule, ENROLLING]) {
    await activateModule(env.DB, moduleId, processingDeclaration.version, ADMIN_ID);
  }
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ตำบลสมมติยี่สิบสอง' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านสมมติหนึ่ง' }],
    ...[UNIT_A_ID, UNIT_B_ID, UNIT_C_ID].map(
      (serviceUnitId) =>
        [
          '/service-units',
          { serviceUnitId, name: `รพ.สต.สมมติ ${serviceUnitId}`, kind: 'health_promoting_hospital' },
        ] as const,
    ),
  ] as const) {
    const response = await post(`${REGISTRY}/master-data${path}`, ADMIN, body);
    expect(response.status).toBe(201);
  }
});

describe('recording Moved Out (#1 story 115)', () => {
  it('keeps the date and the reason, ends nothing, and answers what should end', async () => {
    const fullName = 'นางสมมติ ย้ายไปแล้ว';
    const handle = await register(fullName);
    await recordSupportingCareUnit(env.DB, fullName, {
      serviceUnitId: UNIT_C_ID,
      from: '2026-12-12T03:00:00.000Z',
      by: UNIT_A_STAFF_ID,
    });
    expect((await pageOf(handle)).registrationStatusRecord).toBeNull();

    const response = await moveOut(handle);

    expect(response.status).toBe(201);
    const checklist = [
      { kind: 'membership', vulnerabilityGroup: 'bed_bound' },
      { kind: 'residence', address: { houseNumber: '22' } },
      { kind: 'supporting_unit', unit: { serviceUnitId: UNIT_C_ID } },
      { kind: 'responsible_unit', unit: { serviceUnitId: UNIT_A_ID } },
    ];
    expect(await response.json()).toMatchObject({ movedOut: true, checklist });
    expect(await pageOf(handle)).toMatchObject({
      registrationStatus: 'moved_out',
      registrationStatusRecord: {
        operation: 'moved_out',
        effectiveOn: YESTERDAY,
        reason: 'ไปอยู่กับลูกต่างอำเภอ',
        recorded: { at: new Date(NOW).toISOString(), by: 'เจ้าหน้าที่ status-unit-a' },
      },
      movedOut: { checklist },
      vitalStatus: 'alive',
      dwelling: { houseNumber: '22' },
      responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_A_ID },
      memberships: { current: [{ vulnerabilityGroup: 'bed_bound' }], earlier: [] },
    });
  });
});

describe('what should end on leaving ends item by item (#1 story 115)', () => {
  const end = (handle: string, item: string, body: unknown = {}, headers = UNIT_A) =>
    post(person(handle, `/moved-out/${item}`), headers, body);

  it('ends each confirmed item from the day they left, and leaves the others as they are', async () => {
    const fullName = 'นางสมมติ จบทีละรายการ';
    const handle = await register(fullName);
    await recordSupportingCareUnit(env.DB, fullName, {
      serviceUnitId: UNIT_C_ID,
      from: '2026-12-12T03:00:00.000Z',
      by: UNIT_A_STAFF_ID,
    });
    await moveOut(handle);

    expect((await end(handle, 'residence')).status).toBe(201);
    expect(await pageOf(handle)).toMatchObject({
      dwelling: null,
      residenceHistory: { earlier: [{ address: { houseNumber: '22' }, to: YESTERDAY }] },
      memberships: { current: [{ vulnerabilityGroup: 'bed_bound' }] },
      supportingUnits: { current: [{ serviceUnitId: UNIT_C_ID }] },
      responsibleUnit: { serviceUnitId: UNIT_A_ID },
    });

    expect((await end(handle, 'membership', { vulnerabilityGroup: 'bed_bound' })).status).toBe(201);
    expect((await end(handle, 'supporting-unit', { serviceUnitId: UNIT_C_ID })).status).toBe(201);
    expect(await pageOf(handle)).toMatchObject({
      memberships: { current: [], earlier: [{ vulnerabilityGroup: 'bed_bound', to: YESTERDAY }] },
      supportingUnits: { current: [], earlier: [{ serviceUnitId: UNIT_C_ID, to: YESTERDAY }] },
      movedOut: { checklist: [{ kind: 'responsible_unit', unit: { serviceUnitId: UNIT_A_ID } }] },
    });

    expect((await end(handle, 'responsible-unit')).status).toBe(201);
    // Nobody's Person now: the office alone still reaches them (ADR-0009).
    expect(await refusalOf(await read(person(handle), UNIT_A))).toEqual([404, 'PERSON_NOT_FOUND']);
    expect(await pageOf(await handleFor(fullName, DHO), DHO)).toMatchObject({
      registrationStatus: 'moved_out',
      responsibleUnit: { kind: 'unassigned' },
      movedOut: { checklist: [] },
      // Not waiting for a unit, nor for anything to be completed: they have left.
      openItems: [],
      toComplete: [],
    });
  });

  it.each([
    ['residence', {}],
    ['membership', { vulnerabilityGroup: 'bed_bound' }],
    ['responsible-unit', {}],
    ['supporting-unit', { serviceUnitId: UNIT_C_ID }],
  ])('ends no %s of a Person who has not moved out', async (item, body) => {
    const fullName = `นางสมมติ ยังอยู่ ${item}`;
    const handle = await register(fullName);
    await recordSupportingCareUnit(env.DB, fullName, {
      serviceUnitId: UNIT_C_ID,
      from: '2026-12-12T03:00:00.000Z',
      by: UNIT_A_STAFF_ID,
    });

    expect(await refusalOf(await end(handle, item, body))).toEqual([409, 'NOTHING_TO_END']);

    expect(await pageOf(handle)).toMatchObject({
      dwelling: { houseNumber: '22' },
      responsibleUnit: { serviceUnitId: UNIT_A_ID },
      memberships: { current: [{ vulnerabilityGroup: 'bed_bound' }] },
      supportingUnits: { current: [{ serviceUnitId: UNIT_C_ID }] },
    });
  });

  it('ends an item once, also when two confirm at once', async () => {
    const fullName = 'นางสมมติ ยืนยันซ้ำ';
    const handle = await register(fullName);
    await moveOut(handle);
    const office = await handleFor(fullName, DHO);

    const both = await Promise.all([end(handle, 'residence'), end(office, 'residence', {}, DHO)]);

    expect(both.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await refusalOf(await end(handle, 'residence'))).toEqual([409, 'NOTHING_TO_END']);
  });

  it('is never dated before the item began', async () => {
    const handle = await register('นางสมมติ ย้ายวันลงทะเบียน', {
      adl: { totalScore: 3, carriedOutOn: '2026-12-11' },
    });
    await moveOut(handle, UNIT_A, { movedOutOn: '2026-12-11' });

    await end(handle, 'residence');

    expect((await pageOf(handle)).residenceHistory.earlier).toMatchObject([
      { from: '2026-12-11', to: '2026-12-11' },
    ]);
  });
});

describe('what Moved Out refuses', () => {
  it.each([
    ['after today', { movedOutOn: '2026-12-18' }, 'FUTURE_DATE'],
    ['before they were registered', { movedOutOn: '2026-12-10' }, 'BEFORE_CURRENT_STATUS'],
    ['without a reason', { reason: '  ' }, 'REASON_REQUIRED'],
  ])('is not recorded %s', async (what, more, code) => {
    const handle = await register(`นางสมมติ ย้ายไม่ได้ ${what.replaceAll(' ', '')}`);

    expect(await refusalOf(await moveOut(handle, UNIT_A, more))).toEqual([422, code]);

    expect((await pageOf(handle)).registrationStatus).toBe('active');
  });

  it('is not recorded twice, nor by a unit the Person is not with', async () => {
    const handle = await register('นางสมมติ ย้ายซ้ำ');
    expect(await refusalOf(await moveOut(handle, UNIT_B))).toEqual([404, 'PERSON_NOT_FOUND']);
    expect((await moveOut(handle)).status).toBe(201);

    expect(await refusalOf(await moveOut(handle))).toEqual([409, 'PERSON_NOT_ACTIVE']);
  });

  it('is saved whole with its audit entry, or not at all', async () => {
    const handle = await register('นางสมมติ ย้ายบันทึกไม่ได้');

    const response = await post(
      person(handle, '/moved-out'),
      UNIT_A,
      { movedOutOn: TODAY, reason: 'ย้ายตามครอบครัว' },
      { ...at(), auditSink: brokenSink },
    );

    expect(response.status).toBe(503);
    expect((await pageOf(handle)).registrationStatus).toBe('active');
  });

  it('never tells a reader of the Audit Log, in a refusal, what the status is (BEH-050)', async () => {
    const handle = await register('นางสมมติ ไม่บอกสถานะ');
    await moveOut(handle);
    await moveOut(handle);

    const entries = await auditEntries('registration-status.record-moved-out');

    expect(entries.map(({ outcome }) => outcome)).toContain('granted');
    expect(entries.map(({ reason }) => reason)).toContain('STATUS_FORBIDS');
    expect(entries.map(({ reason }) => reason)).not.toContain('PERSON_NOT_ACTIVE');
  });
});

describe('nothing begins for a Person who is not Active (#141)', () => {
  const ADL = {
    totalScore: 8,
    carriedOutOn: YESTERDAY,
    criteriaVersion: 'adl-provisional-1',
    assessor: { kind: 'account' },
    dataSource: 'home_visit',
  };
  const RELOCATION = {
    dwelling: { houseNumber: '30', villageCode: VILLAGE },
    effectiveDate: YESTERDAY,
  };

  it.each([
    ['a Relocation', '/relocation', RELOCATION],
    ['an ADL Assessment', '/adl-assessments', ADL],
  ])('refuses %s of someone who moved out', async (what, path, body) => {
    const handle = await register(`นายสมมติ ไม่เริ่ม ${what.replaceAll(' ', '')}`);
    await moveOut(handle);

    const response = await post(person(handle, path), UNIT_A, body);

    expect(await refusalOf(response)).toEqual([409, 'PERSON_NOT_ACTIVE']);
    expect(await pageOf(handle)).toMatchObject({
      dwelling: { houseNumber: '22' },
      memberships: { current: [{ vulnerabilityGroup: 'bed_bound' }] },
    });
  });

  it('still marks an assessment recorded in error, which ends a membership and begins none', async () => {
    const handle = await register('นายสมมติ ประเมินผิดก่อนย้าย');
    // Home-bound by the earlier assessment, once the one that counts is marked in error.
    await post(person(handle, '/adl-assessments'), UNIT_A, { ...ADL, carriedOutOn: '2026-12-01' });
    await moveOut(handle);
    const office = await handleFor('นายสมมติ ประเมินผิดก่อนย้าย', DHO);
    const [latest] = (await pageOf(office, DHO)).adlHistory;

    const response = await post(person(office, `/adl-assessments/${latest?.handle}/error`), DHO, {
      reason: 'กรอกคะแนนผิดคน',
    });

    expect(response.status).toBe(200);
    expect((await pageOf(handle)).memberships).toMatchObject({
      current: [],
      earlier: [{ vulnerabilityGroup: 'bed_bound' }],
    });
  });

  it('restores nothing a mistaken death ended until they are Active again', async () => {
    const fullName = 'นายสมมติ ย้ายแล้วแจ้งตาย';
    const handle = await register(fullName);
    await moveOut(handle);
    const { seen } = (await (await read(person(handle, '/death-consequences'), UNIT_A)).json()) as {
      seen: string;
    };
    const died = await post(person(handle, '/death'), UNIT_A, {
      diedOn: YESTERDAY,
      source: 'civil_registration',
      seen,
    });
    expect(died.status).toBe(201);
    const office = await handleFor(fullName, DHO);
    await post(person(office, '/death-correction'), DHO, { reason: 'แจ้งผิดคน' });

    const response = await post(person(office, '/death-correction/residence'), DHO, {});

    expect(await refusalOf(response)).toEqual([409, 'PERSON_NOT_ACTIVE']);
    expect((await pageOf(office, DHO)).dwelling).toBeNull();
  });

  it('refuses a Relocation the Person left before it was saved', async () => {
    const handle = await register('นายสมมติ ย้ายออกก่อนบันทึก');
    const leaving = overtakenBy(() => moveOut(handle));

    const response = await post(
      person(handle, '/relocation'),
      UNIT_A,
      { ...RELOCATION, effectiveDate: TODAY },
      at(),
      leaving,
    );

    expect(await refusalOf(response)).toEqual([409, 'PERSON_NOT_ACTIVE']);
    expect((await pageOf(handle)).dwelling?.houseNumber).toBe('22');
  });

  it('gives no unit to an Unassigned Person who left before it was saved', async () => {
    const handle = await register(
      'นายสมมติ ย้ายก่อนมีหน่วย',
      { responsibleUnit: { kind: 'unassigned' } },
      DHO,
    );

    const response = await post(
      `${REGISTRY}/work-queues/unassigned/${handle}/assignment`,
      DHO,
      { serviceUnitId: UNIT_B_ID, reason: 'อยู่ในพื้นที่' },
      at(),
      overtakenBy(() => moveOut(handle, DHO)),
    );

    expect(await refusalOf(response)).toEqual([409, 'PERSON_NOT_ACTIVE']);
    expect((await pageOf(handle, DHO)).responsibleUnit).toEqual({ kind: 'unassigned' });
  });
});

const giveBack = (handle: string, headers: Headers, more = {}, bindings?: Env) =>
  post(
    person(handle, '/return-to-active'),
    headers,
    { returnedOn: TODAY, reason: 'กลับมาอยู่บ้านเดิม', ...more },
    at(),
    bindings,
  );

const ASSESSED = (totalScore: number, carriedOutOn = TODAY) => ({
  totalScore,
  carriedOutOn,
  criteriaVersion: 'adl-provisional-1',
  assessor: { kind: 'account' },
  dataSource: 'home_visit',
});

describe('Return to Active (#1 story 116; ADR-0008)', () => {
  /** Registers someone who moved out, with each of these items of the checklist then ended. */
  async function left(
    fullName: string,
    items: ('residence' | 'membership' | 'responsible-unit')[] = [],
  ) {
    const handle = await register(fullName);
    expect((await moveOut(handle)).status).toBe(201);
    for (const item of items) {
      const body = item === 'membership' ? { vulnerabilityGroup: 'bed_bound' } : {};
      expect((await post(person(handle, `/moved-out/${item}`), UNIT_A, body)).status).toBe(201);
    }
    return items.includes('responsible-unit')
      ? { handle: await handleFor(fullName, DHO), by: DHO }
      : { handle, by: UNIT_A };
  }

  it('makes the same Person Active again, keeping what never ended as it began', async () => {
    const fullName = 'นางสมมติ กลับมาแล้ว';
    const { handle, by } = await left(fullName);

    const response = await giveBack(handle, by);

    expect(response.status).toBe(201);
    expect(await pageOf(handle)).toMatchObject({
      registrationStatus: 'active',
      registrationStatusRecord: {
        operation: 'return_to_active',
        effectiveOn: TODAY,
        reason: 'กลับมาอยู่บ้านเดิม',
      },
      movedOut: null,
      dwelling: { houseNumber: '22' },
      memberships: { current: [{ vulnerabilityGroup: 'bed_bound', since: '2026-12-10' }] },
      responsibleUnit: { serviceUnitId: UNIT_A_ID },
    });
    // One Person, not a second one registered (ADR-0008).
    expect(await found(fullName, UNIT_A)).toHaveLength(1);
  });

  it('begins again what had ended, from the day they returned, with the history kept', async () => {
    const { handle, by } = await left('นางสมมติ กลับมาครบ', [
      'residence',
      'membership',
      'responsible-unit',
    ]);

    const response = await giveBack(handle, by, {
      dwelling: { lastLivedAt: true },
      responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_B_ID },
    });

    expect(response.status).toBe(201);
    expect(await pageOf(handle, DHO)).toMatchObject({
      registrationStatus: 'active',
      dwelling: { houseNumber: '22', residenceFrom: TODAY },
      residenceHistory: { earlier: [{ address: { houseNumber: '22' }, to: YESTERDAY }] },
      // Explained by the Current Assessment, which still places them in the group (ADR-0005).
      memberships: {
        current: [{ vulnerabilityGroup: 'bed_bound', since: TODAY }],
        earlier: [{ vulnerabilityGroup: 'bed_bound', to: YESTERDAY }],
      },
      responsibleUnit: { serviceUnitId: UNIT_B_ID },
    });
  });

  it('takes a new Dwelling, a new ADL Assessment and Unassigned with it', async () => {
    const { handle, by } = await left('นางสมมติ กลับมาบ้านใหม่', [
      'residence',
      'membership',
      'responsible-unit',
    ]);

    const response = await giveBack(handle, by, {
      dwelling: { houseNumber: '40', villageCode: VILLAGE },
      adl: ASSESSED(8),
      responsibleUnit: { kind: 'unassigned' },
    });

    expect(response.status).toBe(201);
    const page = await pageOf(handle, DHO);
    expect(page).toMatchObject({
      dwelling: { houseNumber: '40' },
      memberships: { current: [{ vulnerabilityGroup: 'home_bound', since: TODAY }] },
      responsibleUnit: { kind: 'unassigned' },
      openItems: [{ kind: 'unassigned' }],
    });
    expect(page.adlHistory).toHaveLength(2);
  });

  it.each([
    ['nowhere to live', ['residence'], {}, 422, 'DWELLING_REQUIRED'],
    ['a second place to live', [], { dwelling: { lastLivedAt: true } }, 409, 'RESIDENCE_IN_EFFECT'],
    ['nobody said to be responsible', ['responsible-unit'], {}, 422, 'RESPONSIBLE_UNIT_REQUIRED'],
    [
      'another unit while one is responsible',
      [],
      { responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_B_ID } },
      409,
      'RESPONSIBLE_UNIT_IN_EFFECT',
    ],
    [
      'nothing that places them in the registry',
      ['membership'],
      { adl: ASSESSED(20) },
      422,
      'NO_REGISTRY_REASON',
    ],
    ['an assessment after today', [], { adl: ASSESSED(3, '2026-12-18') }, 422, 'FUTURE_DATE'],
    ['a date after today', [], { returnedOn: '2026-12-18' }, 422, 'FUTURE_DATE'],
    ['a date before they left', [], { returnedOn: '2026-12-15' }, 422, 'BEFORE_CURRENT_STATUS'],
    ['no reason', [], { reason: ' ' }, 422, 'REASON_REQUIRED'],
  ] as const)('is refused with %s', async (what, items, more, status, code) => {
    const { handle, by } = await left(`นางสมมติ กลับไม่ได้ ${what.replaceAll(' ', '')}`, [...items]);

    expect(await refusalOf(await giveBack(handle, by, more))).toEqual([status, code]);

    expect(await pageOf(handle, by)).toMatchObject({
      registrationStatus: 'moved_out',
      adlHistory: [{}],
    });
  });

  it('is refused for someone already Active', async () => {
    const handle = await register('นางสมมติ ยังใช้งานอยู่');

    expect(await refusalOf(await giveBack(handle, UNIT_A))).toEqual([409, 'ALREADY_ACTIVE']);
  });

  it('is refused when what they return to ended while it was being saved', async () => {
    const { handle, by } = await left('นางสมมติ กลับมาสวนทาง');
    const response = await giveBack(
      handle,
      by,
      { adl: ASSESSED(3) },
      overtakenBy(() => post(person(handle, '/moved-out/residence'), UNIT_A, {})),
    );

    expect(await refusalOf(response)).toEqual([409, 'REGISTRATION_STATUS_CHANGED']);
    expect((await pageOf(handle)).registrationStatus).toBe('moved_out');
  });

  it('is refused when the assessment that explains it is marked in error as it is saved', async () => {
    const { handle, by } = await left('นางสมมติ ผลประเมินถูกยกเลิก', ['membership']);
    const office = await handleFor('นางสมมติ ผลประเมินถูกยกเลิก', DHO);
    const [latest] = (await pageOf(office, DHO)).adlHistory;
    const markInError = () =>
      post(person(office, `/adl-assessments/${latest?.handle}/error`), DHO, {
        reason: 'กรอกคะแนนผิดคน',
      });

    const response = await giveBack(handle, by, {}, overtakenBy(markInError));

    expect(await refusalOf(response)).toEqual([409, 'REGISTRATION_STATUS_CHANGED']);
    expect((await pageOf(handle)).memberships.current).toEqual([]);
    expect(await refusalOf(await giveBack(handle, by))).toEqual([422, 'NO_REGISTRY_REASON']);
  });
});

describe('Set Inactive (Spec #1; GLOSSARY)', () => {
  const setInactive = (handle: string, headers = DHO, more = {}, bindings?: Env) =>
    post(
      person(handle, '/inactive'),
      headers,
      { inactiveFrom: TODAY, reason: 'ทบทวนแล้วไม่มีเหตุให้อยู่ในทะเบียน', ...more },
      at(),
      bindings,
    );

  /** Someone whose latest assessment places them in no group. */
  async function unexplained(fullName: string) {
    const handle = await register(fullName);
    const assessed = await post(person(handle, '/adl-assessments'), UNIT_A, ASSESSED(20));
    expect(assessed.status).toBe(201);
    return handleFor(fullName, DHO);
  }

  it('records the status, its date and reason, and ends nothing else', async () => {
    const handle = await unexplained('นางสมมติ ไม่มีเหตุแล้ว');

    expect((await setInactive(handle)).status).toBe(201);

    expect(await pageOf(handle, DHO)).toMatchObject({
      registrationStatus: 'inactive',
      registrationStatusRecord: {
        operation: 'set_inactive',
        effectiveOn: TODAY,
        reason: 'ทบทวนแล้วไม่มีเหตุให้อยู่ในทะเบียน',
      },
      movedOut: null,
      dwelling: { houseNumber: '22' },
      responsibleUnit: { serviceUnitId: UNIT_A_ID },
    });
  });

  it('is refused while a membership is in effect, also one that begins as it is saved', async () => {
    const held = await register('นางสมมติ ยังติดเตียง');
    const office = await handleFor('นางสมมติ ยังติดเตียง', DHO);
    expect(await refusalOf(await setInactive(office))).toEqual([409, 'MEMBERSHIP_IN_EFFECT']);
    expect((await pageOf(held)).registrationStatus).toBe('active');

    const handle = await unexplained('นางสมมติ ติดบ้านสวนทาง');
    const response = await setInactive(
      handle,
      DHO,
      {},
      overtakenBy(() => post(person(handle, '/adl-assessments'), DHO, ASSESSED(8))),
    );
    expect(await refusalOf(response)).toEqual([409, 'REGISTRATION_STATUS_CHANGED']);
    expect((await pageOf(handle, DHO)).registrationStatus).toBe('active');
  });

  it('is never dated while a membership was still in effect', async () => {
    const handle = await unexplained('นางสมมติ ย้อนวันไม่ใช้งาน');

    // Bed-bound until the assessment of today: not Inactive the day before.
    const response = await setInactive(handle, DHO, { inactiveFrom: YESTERDAY });

    expect(await refusalOf(response)).toEqual([422, 'BEFORE_MEMBERSHIP_ENDED']);
    expect((await pageOf(handle, DHO)).registrationStatus).toBe('active');
  });

  it('is for the District Health Office alone', async () => {
    const handle = await unexplained('นางสมมติ หน่วยตั้งไม่ได้');
    const unit = await handleFor('นางสมมติ หน่วยตั้งไม่ได้', UNIT_A);

    expect(await refusalOf(await setInactive(unit, UNIT_A))).toEqual([403, 'FORBIDDEN']);
    expect((await pageOf(handle, DHO)).registrationStatus).toBe('active');
  });

  it('is undone by Return to Active only once something explains the registration again', async () => {
    const handle = await unexplained('นางสมมติ ไม่ใช้งานแล้วกลับ');
    await setInactive(handle);

    expect(await refusalOf(await giveBack(handle, DHO))).toEqual([422, 'NO_REGISTRY_REASON']);
    expect((await giveBack(handle, DHO, { adl: ASSESSED(4) })).status).toBe(201);

    expect(await pageOf(handle, DHO)).toMatchObject({
      registrationStatus: 'active',
      memberships: { current: [{ vulnerabilityGroup: 'bed_bound', since: TODAY }] },
    });
  });
});

describe('Registered in Error and its reversal (#1 stories 22, 117)', () => {
  const ERROR = '/registered-in-error';
  const REVERSAL = '/registered-in-error/reversal';

  async function consequencesOf(handle: string, path: string, headers = STEWARD) {
    const response = await read(person(handle, `${path}/consequences`), headers);
    expect(response.status).toBe(200);
    return (await response.json()) as { consequences: unknown; seen: string };
  }

  async function confirm(handle: string, path: string, more = {}, bindings?: Env) {
    const { seen } = await consequencesOf(handle, path);
    return post(
      person(handle, path),
      STEWARD,
      { reason: 'บันทึกทดสอบระบบ ไม่ใช่บุคคลจริง', seen, ...more },
      at(),
      bindings,
    );
  }

  it('shows what it would do first, and has changed nothing by then', async () => {
    const fullName = 'นางสมมติ ดูผลก่อนผิดพลาด';
    await register(fullName);
    const handle = await handleFor(fullName, STEWARD);

    const { consequences } = await consequencesOf(handle, ERROR);

    expect(consequences).toEqual({
      from: 'active',
      to: 'registered_in_error',
      // What the record keeps as it is: nothing is deleted or ended by it.
      kept: {
        memberships: ['bed_bound'],
        residence: expect.objectContaining({ houseNumber: '22' }) as unknown,
        responsibleUnit: expect.objectContaining({ serviceUnitId: UNIT_A_ID }) as unknown,
        supportingUnits: [],
      },
      // Nothing is waiting to be decided about them (#59).
      cancelsTransfers: [],
    });
    expect((await pageOf(handle, STEWARD)).registrationStatus).toBe('active');
  });

  it('marks the record and keeps everything on it, then restores the status it had', async () => {
    const fullName = 'นางสมมติ ขึ้นทะเบียนผิด';
    await register(fullName);
    const handle = await handleFor(fullName, STEWARD);

    expect((await confirm(handle, ERROR)).status).toBe(201);

    expect(await pageOf(handle, STEWARD)).toMatchObject({
      registrationStatus: 'registered_in_error',
      registrationStatusRecord: {
        operation: 'registered_in_error',
        effectiveOn: TODAY,
        reason: 'บันทึกทดสอบระบบ ไม่ใช่บุคคลจริง',
        recorded: { by: 'เจ้าหน้าที่ status-steward' },
      },
      dwelling: { houseNumber: '22' },
      memberships: { current: [{ vulnerabilityGroup: 'bed_bound' }] },
      responsibleUnit: { serviceUnitId: UNIT_A_ID },
    });

    expect((await consequencesOf(handle, REVERSAL)).consequences).toMatchObject({
      from: 'registered_in_error',
      to: 'active',
    });
    const reversed = await confirm(handle, REVERSAL, { reason: 'เป็นบุคคลจริง' });

    expect(reversed.status).toBe(201);
    expect(await pageOf(handle, STEWARD)).toMatchObject({
      registrationStatus: 'active',
      registrationStatusRecord: { operation: 'error_reversal', reason: 'เป็นบุคคลจริง' },
    });
    expect(await listed(fullName, UNIT_A)).toEqual([fullName]);
    const entries = [
      ...(await auditEntries('registration-status.mark-registered-in-error')),
      ...(await auditEntries('registration-status.reverse-registered-in-error')),
    ];
    expect(entries.map(({ actorId, reason }) => [actorId, reason])).toEqual(
      expect.arrayContaining([
        [STEWARD_ID, 'บันทึกทดสอบระบบ ไม่ใช่บุคคลจริง'],
        [STEWARD_ID, 'เป็นบุคคลจริง'],
      ]),
    );
  });

  it('restores Moved Out as it was, its checklist dated from the day they left', async () => {
    const fullName = 'นางสมมติ ย้ายแล้วผิดพลาด';
    const unit = await register(fullName);
    await moveOut(unit);
    const handle = await handleFor(fullName, STEWARD);
    await confirm(handle, ERROR);
    expect((await pageOf(handle, STEWARD)).movedOut).toBeNull();

    expect((await confirm(handle, REVERSAL)).status).toBe(201);

    expect(await pageOf(handle, STEWARD)).toMatchObject({
      registrationStatus: 'moved_out',
      // The day they left and why stay readable behind the reversal (ADR-0008).
      earlierRegistrationStatuses: [
        { status: 'registered_in_error', operation: 'registered_in_error', effectiveOn: TODAY },
        {
          status: 'moved_out',
          operation: 'moved_out',
          effectiveOn: YESTERDAY,
          reason: 'ไปอยู่กับลูกต่างอำเภอ',
          recorded: { by: 'เจ้าหน้าที่ status-unit-a' },
        },
        { status: 'active', operation: null, reason: null },
      ],
    });
    await post(person(unit, '/moved-out/residence'), UNIT_A, {});
    expect((await pageOf(handle, STEWARD)).residenceHistory.earlier).toMatchObject([
      { to: YESTERDAY },
    ]);
  });

  it.each([
    ['District Health Office Staff without the permission set', DHO],
    ['Service Unit Staff', UNIT_A],
  ])('is refused to %s, the consequences too', async (who, headers) => {
    const fullName = `นางสมมติ ไม่มีสิทธิ์ ${who.slice(0, 4)}`;
    await register(fullName);
    const handle = await handleFor(fullName, headers);

    for (const path of [ERROR, REVERSAL]) {
      const body = { reason: 'ผิดพลาด', seen: 'x' };
      expect(await refusalOf(await post(person(handle, path), headers, body))).toEqual([
        403,
        'FORBIDDEN',
      ]);
      expect(await refusalOf(await read(person(handle, `${path}/consequences`), headers))).toEqual([
        403,
        'FORBIDDEN',
      ]);
    }
    expect((await pageOf(handle, headers)).registrationStatus).toBe('active');
  });

  it('is refused when what was shown has changed since, or no reason is given', async () => {
    const fullName = 'นางสมมติ ผลที่แสดงเปลี่ยน';
    const unit = await register(fullName);
    const handle = await handleFor(fullName, STEWARD);
    const { seen } = await consequencesOf(handle, ERROR);
    await moveOut(unit);

    expect(await refusalOf(await confirm(handle, ERROR, { seen }))).toEqual([
      409,
      'CONSEQUENCES_CHANGED',
    ]);
    expect(await refusalOf(await confirm(handle, ERROR, { reason: ' ' }))).toEqual([
      422,
      'REASON_REQUIRED',
    ]);
    const overtaken = overtakenBy(() => giveBack(unit, UNIT_A));
    expect((await confirm(handle, ERROR, {}, overtaken)).status).toBe(409);
    expect((await pageOf(handle, STEWARD)).registrationStatus).not.toBe('registered_in_error');
  });

  it('is marked once and reversed once, and never undone by Return to Active', async () => {
    const fullName = 'นางสมมติ ทำซ้ำ';
    await register(fullName);
    const handle = await handleFor(fullName, STEWARD);
    const body = { reason: 'ซ้ำ', seen: 'x' };
    expect(await refusalOf(await post(person(handle, REVERSAL), STEWARD, body))).toEqual([
      409,
      'NOT_REGISTERED_IN_ERROR',
    ]);
    await confirm(handle, ERROR);

    expect(await refusalOf(await post(person(handle, ERROR), STEWARD, body))).toEqual([
      409,
      'REGISTERED_IN_ERROR',
    ]);
    expect(await refusalOf(await giveBack(handle, STEWARD))).toEqual([409, 'REGISTERED_IN_ERROR']);
  });

  it('leaves the assessments alone until it is reversed, so that the status comes back as it was', async () => {
    const fullName = 'นางสมมติ ประเมินในรายการผิด';
    await register(fullName);
    const handle = await handleFor(fullName, STEWARD);
    await confirm(handle, ERROR);
    const [latest] = (await pageOf(handle, STEWARD)).adlHistory;

    const response = await post(
      person(handle, `/adl-assessments/${latest?.handle}/error`),
      STEWARD,
      { reason: 'กรอกผิด' },
    );

    expect(await refusalOf(response)).toEqual([409, 'REGISTERED_IN_ERROR']);
    expect((await pageOf(handle, STEWARD)).memberships.current).toHaveLength(1);
  });

  it('is saved whole with its audit entry, or not at all', async () => {
    const fullName = 'นางสมมติ ผิดพลาดบันทึกไม่ได้';
    await register(fullName);
    const handle = await handleFor(fullName, STEWARD);
    const { seen } = await consequencesOf(handle, ERROR);

    const response = await post(
      person(handle, ERROR),
      STEWARD,
      { reason: 'ผิดพลาด', seen },
      { ...at(), auditSink: brokenSink },
    );

    expect(response.status).toBe(503);
    expect((await pageOf(handle, STEWARD)).registrationStatus).toBe('active');
  });
});

describe('someone no longer Active leaves the lists and stays findable (#1 story 118; ADR-0008)', () => {
  const ENROLLMENT = (handle: string) =>
    `${BASE}/api/modules/${ENROLLING.moduleId}/people/${handle}/enrollment`;

  async function enrollmentsOf(handle: string, headers = STEWARD) {
    const response = await read(ENROLLMENT(handle), headers);
    expect(response.status).toBe(200);
    return ((await response.json()) as { enrollments: string[] }).enrollments;
  }

  /** Each way a registration stops being Active, through its own operation. */
  const LEAVING: [string, string, (handle: string) => Promise<Response>][] = [
    ['Moved Out', 'moved_out', async (handle) => moveOut(handle, STEWARD)],
    [
      'Inactive',
      'inactive',
      async (handle) => {
        await post(person(handle, '/adl-assessments'), STEWARD, ASSESSED(20));
        return post(person(handle, '/inactive'), STEWARD, {
          inactiveFrom: TODAY,
          reason: 'ไม่มีเหตุแล้ว',
        });
      },
    ],
    [
      'Registered in Error',
      'registered_in_error',
      async (handle) => {
        const shown = await read(person(handle, '/registered-in-error/consequences'), STEWARD);
        const { seen } = (await shown.json()) as { seen: string };
        return post(person(handle, '/registered-in-error'), STEWARD, { reason: 'ผิดคน', seen });
      },
    ],
  ];

  it.each(LEAVING)('once %s', async (_status, status, leave) => {
    const fullName = `นางสมมติ ออกจากรายชื่อ ${status.replaceAll('_', ' ')}`;
    const unit = await register(fullName);
    const handle = await handleFor(fullName, STEWARD);
    expect((await post(ENROLLMENT(handle), STEWARD, {})).status).toBe(201);
    expect(await listed(fullName, UNIT_A)).toEqual([fullName]);

    expect((await leave(handle)).status).toBe(201);

    expect(await listed(fullName, UNIT_A)).toEqual([]);
    expect(await listed(fullName, STEWARD)).toEqual([]);
    for (const headers of [UNIT_A, STEWARD]) {
      expect(await found(fullName, headers)).toMatchObject([{ registrationStatus: status }]);
    }
    expect((await pageOf(unit)).registrationStatus).toBe(status);
    // The Module ends its enrollment on the Domain Event, and only that.
    expect(await enrollmentsOf(handle)).toEqual(['active']);
    await tick();
    expect(await enrollmentsOf(handle)).toEqual(['ended']);
  });

  it('ends no enrollment made after they returned, when the event is delivered late (BEH-013)', async () => {
    const fullName = 'นางสมมติ เหตุการณ์มาช้า';
    const unit = await register(fullName);
    const handle = await handleFor(fullName, STEWARD);
    await post(ENROLLMENT(handle), STEWARD, {});
    await moveOut(unit);
    const later = at(NOW + 60_000);
    const returned = await post(
      person(unit, '/return-to-active'),
      UNIT_A,
      { returnedOn: TODAY, reason: 'กลับมาแล้ว' },
      later,
    );
    expect(returned.status).toBe(201);
    await post(ENROLLMENT(handle), STEWARD, {}, at(NOW + 120_000));

    await tick(NOW + 180_000);

    expect(await enrollmentsOf(handle)).toEqual(['ended', 'active']);
  });

  it('reopens no enrollment when they are Active again', async () => {
    const fullName = 'นางสมมติ กลับมาไม่เปิดเอง';
    const unit = await register(fullName);
    const handle = await handleFor(fullName, STEWARD);
    await post(ENROLLMENT(handle), STEWARD, {});
    await moveOut(unit);
    await tick();

    expect((await giveBack(unit, UNIT_A)).status).toBe(201);
    await tick();

    expect(await enrollmentsOf(handle)).toEqual(['ended']);
    // Enrolled again on purpose, they stay enrolled.
    await post(ENROLLMENT(handle), STEWARD, {});
    await tick();
    expect(await enrollmentsOf(handle)).toEqual(['ended', 'active']);
    expect(await listed(fullName, UNIT_A)).toEqual([fullName]);
  });
});

describe('what the person page offers of the Registration Status', () => {
  const offered = async (fullName: string, headers: Headers) =>
    (await pageOf(await handleFor(fullName, headers), headers)).statusChangesOffered;

  it('offers each reader the changes their account may make now, and no others', async () => {
    const name = 'นางสมมติ เปลี่ยนสถานะได้';
    const handle = await register(name);
    expect(await offered(name, UNIT_A)).toEqual(['moved_out']);
    expect(await offered(name, DHO)).toEqual(['moved_out', 'set_inactive']);
    expect(await offered(name, STEWARD)).toEqual([
      'moved_out',
      'set_inactive',
      'registered_in_error',
    ]);

    expect((await moveOut(handle)).status).toBe(201);
    expect(await offered(name, UNIT_A)).toEqual(['return_to_active']);
    expect(await offered(name, STEWARD)).toEqual(['return_to_active', 'registered_in_error']);

    const steward = await handleFor(name, STEWARD);
    const shown = await read(person(steward, '/registered-in-error/consequences'), STEWARD);
    const { seen } = (await shown.json()) as { seen: string };
    const marked = await post(person(steward, '/registered-in-error'), STEWARD, {
      reason: 'บันทึกซ้ำคน',
      seen,
    });
    expect(marked.status).toBe(201);
    expect(await offered(name, DHO)).toEqual([]);
    expect(await offered(name, STEWARD)).toEqual(['error_reversal']);
  });

  it('offers only what a death leaves possible', async () => {
    const name = 'นางสมมติ เสียชีวิตแล้ว';
    const handle = await register(name);
    const shown = await read(person(handle, '/death-consequences'), UNIT_A);
    const { seen } = (await shown.json()) as { seen: string };
    const confirmed = await post(person(handle, '/death'), UNIT_A, {
      diedOn: YESTERDAY,
      source: 'civil_registration',
      seen,
    });
    expect(confirmed.status).toBe(201);
    expect(await offered(name, DHO)).toEqual([]);
    expect(await offered(name, STEWARD)).toEqual(['registered_in_error']);
  });

  it('says whose access goes with the unit responsible', async () => {
    const name = 'นางสมมติ หน่วยเปิดไม่ได้';
    const handle = await register(name);
    expect((await moveOut(handle)).status).toBe(201);
    expect((await pageOf(handle)).movedOut?.endsYourAccess).toBe(true);
    expect((await pageOf(await handleFor(name, DHO), DHO)).movedOut?.endsYourAccess).toBe(false);
  });

  it('offers no Transfer of someone who is not Active, nor a mark that would be refused', async () => {
    const name = 'นางสมมติ ไม่เสนอ';
    const handle = await register(name);
    expect((await pageOf(handle)).canRequestTransfer).toBe(true);
    expect((await moveOut(handle)).status).toBe(201);
    expect((await pageOf(handle)).canRequestTransfer).toBe(false);
    const steward = await handleFor(name, STEWARD);
    expect((await pageOf(steward, STEWARD)).adlHistory[0]?.canMarkInError).toBe(true);
    const shown = await read(person(steward, '/registered-in-error/consequences'), STEWARD);
    const { seen } = (await shown.json()) as { seen: string };
    await post(person(steward, '/registered-in-error'), STEWARD, { reason: 'ผิดคน', seen });
    expect((await pageOf(steward, STEWARD)).adlHistory[0]?.canMarkInError).toBe(false);
  });
});
