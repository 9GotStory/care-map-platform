import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { createApp, type AppDependencies } from './app';
import { MODULES } from './modules';
import { registryModule } from './modules/registry/manifest';
import { createScheduledHandler } from './scheduled';
import { createEnrollmentTable, enrollingModule } from './test/enrolling-module';
import { exampleModule } from './test/example-module';
import { seedAccount } from './test/accounts';
import { activateModule } from './test/modules';
import { named, recordSupportingCareUnit } from './test/registry';

/**
 * Recording and correcting a death (#21; Spec #1 stories 45, 50, 51 and 112 to 114),
 * through the Worker HTTP API and the scheduler against Local D1. Synthetic Data only
 * (ADR-0018): every name, code and date is made up.
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const NOW = Date.parse('2026-12-16T03:00:00.000Z');
const YESTERDAY = '2026-12-15';

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000021a1';
const DHO_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000021a2';
const UNIT_A_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000021a3';
const UNIT_B_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000021a4';
const AUDITOR_ID = '0b9f6a2e-0000-4000-8000-0000000021a5';

const as = (subject: string, session = 'session-1') => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': session,
});
const ADMIN = as('death-admin');
const DHO = as('death-dho');
const UNIT_A = as('death-unit-a');
const UNIT_B = as('death-unit-b');
const AUDITOR = as('death-auditor');

const UNIT_A_ID = 'SU-T21-A';
const UNIT_B_ID = 'SU-T21-B';
const UNIT_C_ID = 'SU-T21-C';
const SUBDISTRICT = '990121';
const VILLAGE = '99012101';

type Headers = Record<string, string>;

/** The registry with the example Module, as the test composition root adds it (OI-40). */
const at = (now = NOW): AppDependencies => ({
  now: () => now,
  modules: [...MODULES, exampleModule, ...ENROLLING],
});

/** The Modules that enroll Persons here, each in its own state. */
let broken = false;
/** What the broken Module's handler reads or changes outside its own tables, while a test says so. */
let astray: { read?: string; change?: string } | undefined;
const ENROLLING = [
  enrollingModule('active-care'),
  enrollingModule('suspended-care'),
  enrollingModule('retired-care'),
  enrollingModule('broken-care', { failing: () => broken, astray: () => astray }),
  enrollingModule('waiting-care', { handles: false }),
];

/**
 * The scheduler's ticks at one moment, enough of them to work through what the tests before
 * left queued: one run takes 50 events. A failed delivery waits, so it is tried once here.
 */
async function tick(now = NOW, dependencies: AppDependencies = {}) {
  const handler = createScheduledHandler({ ...at(now), ...dependencies });
  for (let run = 0; run < 6; run += 1) {
    await handler(
      createScheduledController({ scheduledTime: new Date(now) }),
      env as unknown as Cloudflare.Env,
      createExecutionContext(),
    );
  }
}

/** Moves a Module on from Activated, as an approved change of status would. */
const moveTo = (moduleId: string, status: 'suspended' | 'retired') =>
  env.DB.prepare(
    `INSERT INTO platform_module_status_change (module_id, sequence, from_status, to_status,
       processing_declaration_version, review_references, reason, approved_by, changed_at)
     SELECT module_id, 2, 'activated', ?, processing_declaration_version, review_references,
            reason, approved_by, '2026-12-15T00:00:00.000Z'
       FROM platform_module_status_change WHERE module_id = ?`,
  )
    .bind(status, moduleId)
    .run();

const enrollment = (moduleId: string, handle: string) =>
  `${BASE}/api/modules/${moduleId}/people/${handle}/enrollment`;

function post(url: string, headers: Headers, body: unknown, dependencies = at()) {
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

const read = (url: string, headers: Headers, dependencies = at()) =>
  createApp(dependencies).request(url, { headers }, env);

/** An Audit Log that cannot be written: a save that depends on it must save nothing (BEH-047). */
const brokenSink = {
  statementFor: (db: D1Database) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
};

const person = (handle: string, path = '') => `${REGISTRY}/people/${handle}${path}`;

/** Registers a Person of unit A, Bed-bound by a score of 3, and answers unit A's handle. */
async function register(fullName: string, more: Record<string, unknown> = {}, headers = UNIT_A) {
  const response = await post(`${REGISTRY}/people`, headers, {
    ...named(fullName),
    sex: 'female',
    dateOfBirth: { precision: 'year', year: 1946 },
    dwelling: { houseNumber: '21', villageCode: VILLAGE },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 3, carriedOutOn: '2026-12-10' },
    ...more,
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

interface PersonPage {
  fullName: string;
  vitalStatus: string;
  vitalStatusRecord: unknown;
  canCorrectDeath: boolean;
  responsibleUnit: { kind: string; serviceUnitId?: string };
  memberships: { current: { vulnerabilityGroup: string }[]; earlier: unknown[] };
  dwelling: { houseNumber: string } | null;
  adlHistory: { handle: string }[];
  residenceHistory: { earlier: unknown[] };
  supportingUnits: { current: unknown[]; earlier: unknown[] };
  openItems: unknown[];
  endingEnrollments: { moduleId: string; state: string }[];
  toComplete: string[];
  deathCorrection: { checklist: ChecklistItem[] } | null;
}

async function pageOf(handle: string, headers: Headers = UNIT_A) {
  const response = await read(person(handle), headers);
  expect(response.status).toBe(200);
  return ((await response.json()) as { person: PersonPage }).person;
}

/** The handle this reader is given for the Person of this name, by search. */
async function handleFor(fullName: string, headers: Headers) {
  const people = await found(fullName, headers);
  expect(people).toHaveLength(1);
  return people[0]?.handle ?? '';
}

async function found(fullName: string, headers: Headers) {
  const response = await post(`${REGISTRY}/people/search`, headers, { name: fullName });
  expect(response.status).toBe(200);
  return ((await response.json()) as { people: { handle: string; fullName: string }[] }).people;
}

async function listed(headers: Headers) {
  const response = await read(`${REGISTRY}/people`, headers);
  expect(response.status).toBe(200);
  const { people } = (await response.json()) as { people: { fullName: string }[] };
  return people.map(({ fullName }) => fullName);
}

/** The status and code a request was refused with. */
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

beforeAll(async () => {
  for (const [userId, subject, roles, permissionSets] of [
    [ADMIN_ID, 'death-admin', [{ role: 'system_administrator' }], []],
    [DHO_STAFF_ID, 'death-dho', [{ role: 'district_health_office_staff' }], ['delivery_reviewer']],
    [
      UNIT_A_STAFF_ID,
      'death-unit-a',
      [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }],
      [],
    ],
    [
      UNIT_B_STAFF_ID,
      'death-unit-b',
      [{ role: 'service_unit_staff', serviceUnitId: UNIT_B_ID }],
      [],
    ],
    [AUDITOR_ID, 'death-auditor', [], ['audit_viewer']],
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
  for (const { moduleId } of ENROLLING) await createEnrollmentTable(env.DB, moduleId);
  for (const { moduleId, processingDeclaration } of [registryModule, exampleModule, ...ENROLLING]) {
    await activateModule(env.DB, moduleId, processingDeclaration.version, ADMIN_ID);
  }
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ตำบลสมมติยี่สิบเอ็ด' }],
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

describe('an unconfirmed report of death (#1 story 113)', () => {
  it('makes the Vital Status unknown and ends nothing', async () => {
    const handle = await register('นางสมมติ มีข่าวว่าเสีย');

    const response = await post(person(handle, '/death-report'), UNIT_A, {
      source: 'family_or_health_volunteer',
    });

    expect(response.status).toBe(201);
    expect(await pageOf(handle)).toMatchObject({
      vitalStatus: 'unknown',
      responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_A_ID },
      memberships: { current: [{ vulnerabilityGroup: 'bed_bound' }], earlier: [] },
      dwelling: { houseNumber: '21' },
    });
  });

  it('is refused when the Vital Status is already unknown, also when two arrive at once', async () => {
    const handle = await register('นางสมมติ ข่าวซ้ำ');
    const report = () =>
      post(person(handle, '/death-report'), UNIT_A, { source: 'health_facility' });

    const responses = await Promise.all([report(), report()]);

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await refusalOf(await report())).toEqual([409, 'ALREADY_REPORTED']);
  });

  it('is refused from another unit, which is told of nobody, and the refusal is recorded', async () => {
    const fullName = 'นางสมมติ ข่าวจากหน่วยอื่น';
    await register(fullName);
    const response = await post(
      person(await handleFor(fullName, UNIT_A), '/death-report'),
      UNIT_B,
      { source: 'health_facility' },
    );

    expect(await refusalOf(response)).toEqual([404, 'PERSON_NOT_FOUND']);
    expect(await auditEntries('death.report')).toContainEqual(
      expect.objectContaining({ actorId: UNIT_B_STAFF_ID, outcome: 'refused' }),
    );
  });

  it('is refused to a System Administrator, and with a source not on the declared list', async () => {
    const handle = await register('นางสมมติ ข่าวไม่มีที่มา');

    const byAdmin = await post(person(handle, '/death-report'), ADMIN, {
      source: 'health_facility',
    });
    const undeclared = await post(person(handle, '/death-report'), UNIT_A, { source: 'rumour' });

    expect(byAdmin.status).toBe(403);
    expect(await refusalOf(undeclared)).toEqual([400, 'VALIDATION_ERROR']);
    expect((await pageOf(handle)).vitalStatus).toBe('alive');
  });
});

interface Consequences {
  memberships: string[];
  residence: { houseNumber: string; village: { name: string } } | null;
  responsibleUnit: { kind: string; serviceUnitId?: string };
  supportingUnits: { serviceUnitId: string }[];
}

/** What confirming the death would end now, and the token that says this reader was shown it. */
async function consequencesOf(handle: string, headers: Headers = UNIT_A) {
  const response = await read(person(handle, '/death-consequences'), headers);
  expect(response.status).toBe(200);
  return (await response.json()) as { consequences: Consequences; seen: string };
}

/** Confirms a death as someone who was just shown its consequences. */
async function confirmDeath(handle: string, headers: Headers = UNIT_A, more = {}) {
  const { seen } = await consequencesOf(handle, headers);
  return post(person(handle, '/death'), headers, {
    diedOn: YESTERDAY,
    source: 'civil_registration',
    seen,
    ...more,
  });
}

describe('a confirmed death (#1 story 112; BEH-015)', () => {
  it('shows what it would end first, and has ended nothing by then', async () => {
    const fullName = 'นางสมมติ ดูผลก่อน';
    const handle = await register(fullName);
    await recordSupportingCareUnit(env.DB, fullName, {
      serviceUnitId: UNIT_C_ID,
      from: '2026-12-12T03:00:00.000Z',
      by: UNIT_A_STAFF_ID,
    });

    const { consequences } = await consequencesOf(handle);

    expect(consequences).toMatchObject({
      memberships: ['bed_bound'],
      residence: { houseNumber: '21', village: { name: 'บ้านสมมติหนึ่ง' } },
      responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_A_ID },
      supportingUnits: [{ serviceUnitId: UNIT_C_ID }],
    });
    expect((await pageOf(handle)).vitalStatus).toBe('alive');
  });

  it('ends memberships, Residence and Care Responsibility at once, with the history kept', async () => {
    const fullName = 'นางสมมติ เสียชีวิตแล้วจริง';
    const handle = await register(fullName);
    await recordSupportingCareUnit(env.DB, fullName, {
      serviceUnitId: UNIT_C_ID,
      from: '2026-12-12T03:00:00.000Z',
      by: UNIT_A_STAFF_ID,
    });

    const response = await confirmDeath(handle);

    expect(response.status).toBe(201);
    const page = await pageOf(await handleFor(fullName, DHO), DHO);
    expect(page).toMatchObject({
      vitalStatus: 'deceased',
      responsibleUnit: { kind: 'unassigned' },
      memberships: { current: [], earlier: [{ vulnerabilityGroup: 'bed_bound', to: YESTERDAY }] },
      dwelling: null,
      residenceHistory: { earlier: [{ address: { houseNumber: '21' } }] },
      supportingUnits: { current: [], earlier: [{ serviceUnitId: UNIT_C_ID }] },
      // Nothing waits for a decision, and nothing is left to complete, about someone who died.
      openItems: [],
      toComplete: [],
    });
  });

  it('takes the Person off the working list, and only the District Health Office opens them after', async () => {
    const fullName = 'นางสมมติ ออกจากรายชื่อ';
    const handle = await register(fullName);
    expect(await listed(UNIT_A)).toContain(fullName);

    expect((await confirmDeath(handle)).status).toBe(201);

    expect(await listed(UNIT_A)).not.toContain(fullName);
    expect(await listed(DHO)).not.toContain(fullName);
    expect(await refusalOf(await read(person(handle), UNIT_A))).toEqual([404, 'PERSON_NOT_FOUND']);
    expect(await found(fullName, UNIT_A)).toEqual([]);
    // Still findable by the office, and recognised by where they last lived (#14).
    expect(await found(fullName, DHO)).toEqual([
      expect.objectContaining({ vitalStatus: 'deceased', houseNumber: '21' }),
    ]);
  });

  it('follows a report, and is recorded by the District Health Office for an Unassigned Person too', async () => {
    const fullName = 'นางสมมติ ไม่มีหน่วยดูแล';
    const handle = await register(fullName, { responsibleUnit: { kind: 'unassigned' } }, DHO);
    await post(person(handle, '/death-report'), DHO, { source: 'health_facility' });

    expect((await confirmDeath(handle, DHO)).status).toBe(201);

    expect((await pageOf(handle, DHO)).vitalStatus).toBe('deceased');
  });

  it('is refused, and ends nothing, when the consequences changed after they were shown', async () => {
    const fullName = 'นางสมมติ ผลเปลี่ยนไป';
    const handle = await register(fullName);
    const { seen } = await consequencesOf(handle);
    await post(person(handle, '/relocation'), UNIT_A, {
      dwelling: { houseNumber: '22', villageCode: VILLAGE },
      effectiveDate: '2026-12-16',
    });

    const response = await confirmDeath(handle, UNIT_A, { seen });

    expect(await refusalOf(response)).toEqual([409, 'CONSEQUENCES_CHANGED']);
    expect(await pageOf(handle)).toMatchObject({
      vitalStatus: 'alive',
      dwelling: { houseNumber: '22' },
      memberships: { current: [{ vulnerabilityGroup: 'bed_bound' }] },
    });
  });

  it.each([
    ['after today', '2026-12-17', 'FUTURE_DATE'],
    ['before the Person was born', '1945-12-31', 'BEFORE_BIRTH'],
  ])('is refused when dated %s', async (what, diedOn, code) => {
    const handle = await register(`นางสมมติ วันที่ ${what.replaceAll(' ', '')}`);

    const response = await confirmDeath(handle, UNIT_A, { diedOn });

    expect(await refusalOf(response)).toEqual([422, code]);
    expect((await pageOf(handle)).vitalStatus).toBe('alive');
  });

  it('is recorded once, also when two confirm at once', async () => {
    const fullName = 'นางสมมติ ยืนยันพร้อมกัน';
    const handle = await register(fullName);
    const office = await handleFor(fullName, DHO);

    const responses = await Promise.all([confirmDeath(handle), confirmDeath(office, DHO)]);

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    const again = await post(person(office, '/death'), DHO, {
      diedOn: YESTERDAY,
      source: 'health_facility',
      seen: 'x',
    });
    expect(await refusalOf(again)).toEqual([409, 'PERSON_DECEASED']);
  });

  it('is saved whole with its audit entry, or not at all', async () => {
    const handle = await register('นางสมมติ บันทึกไม่ได้');
    const { seen } = await consequencesOf(handle);

    const response = await post(
      person(handle, '/death'),
      UNIT_A,
      { diedOn: YESTERDAY, source: 'civil_registration', seen },
      { ...at(), auditSink: brokenSink },
    );

    expect(response.status).toBe(503);
    expect(await pageOf(handle)).toMatchObject({
      vitalStatus: 'alive',
      dwelling: { houseNumber: '21' },
    });
  });

  it('is dated no earlier than each thing it ends began', async () => {
    const fullName = 'นางสมมติ เสียก่อนลงทะเบียน';
    const handle = await register(fullName);

    expect((await confirmDeath(handle, UNIT_A, { diedOn: '2026-12-01' })).status).toBe(201);

    expect(await pageOf(await handleFor(fullName, DHO), DHO)).toMatchObject({
      memberships: { earlier: [{ from: '2026-12-10', to: '2026-12-10' }] },
      residenceHistory: { earlier: [{ from: '2026-12-16', to: '2026-12-16' }] },
    });
  });
});

describe('the page says how the Vital Status came to be what it is (ADR-0008)', () => {
  it('shows the date, source, reason and recorder of the last report, death or correction', async () => {
    const fullName = 'นางสมมติ ที่มาของสถานะ';
    const handle = await register(fullName);
    expect((await pageOf(handle)).vitalStatusRecord).toBeNull();

    await post(person(handle, '/death-report'), UNIT_A, { source: 'family_or_health_volunteer' });
    expect((await pageOf(handle)).vitalStatusRecord).toEqual({
      operation: 'death_report',
      effectiveOn: '2026-12-16',
      source: 'family_or_health_volunteer',
      reason: null,
      recorded: { at: new Date(NOW).toISOString(), by: 'เจ้าหน้าที่ death-unit-a' },
    });

    await confirmDeath(handle);
    const office = await handleFor(fullName, DHO);
    expect((await pageOf(office, DHO)).vitalStatusRecord).toMatchObject({
      operation: 'death_confirmation',
      effectiveOn: YESTERDAY,
      source: 'civil_registration',
    });

    const reason = 'บันทึกผิดคน';
    await post(person(office, '/death-correction'), DHO, { reason });
    expect((await pageOf(office, DHO)).vitalStatusRecord).toMatchObject({
      operation: 'death_correction',
      reason,
      recorded: { by: 'เจ้าหน้าที่ death-dho' },
    });
  });
});

describe('nothing begins for a Person whose death is confirmed (BEH-014, BEH-015)', () => {
  const deceased = async (fullName: string) => {
    expect((await confirmDeath(await register(fullName))).status).toBe(201);
    return handleFor(fullName, DHO);
  };

  it.each([
    [
      'a Relocation',
      '/relocation',
      { dwelling: { houseNumber: '30', villageCode: VILLAGE }, effectiveDate: '2026-12-16' },
    ],
    [
      'an ADL Assessment',
      '/adl-assessments',
      {
        totalScore: 8,
        carriedOutOn: '2026-12-16',
        criteriaVersion: 'adl-provisional-1',
        assessor: { kind: 'account' },
        dataSource: 'home_visit',
      },
    ],
    ['a report of death', '/death-report', { source: 'health_facility' }],
  ])('refuses %s', async (what, path, body) => {
    const handle = await deceased(`นายสมมติ ปฏิเสธ ${what.replaceAll(' ', '')}`);

    const response = await post(person(handle, path), DHO, body);

    expect(await refusalOf(response)).toEqual([409, 'PERSON_DECEASED']);
    expect(await pageOf(handle, DHO)).toMatchObject({
      dwelling: null,
      memberships: { current: [] },
    });
  });

  it('never tells a reader of the Audit Log, in a refusal, that the Person died (BEH-050)', async () => {
    const handle = await deceased('นายสมมติ ไม่บอกในบันทึก');
    await post(person(handle, '/relocation'), DHO, {
      dwelling: { houseNumber: '31', villageCode: VILLAGE },
      effectiveDate: '2026-12-16',
    });

    const refused = (await auditEntries('person.relocate')).filter(
      ({ outcome }) => outcome === 'refused',
    );

    expect(refused.length).toBeGreaterThan(0);
    expect(refused.map(({ reason }) => reason)).not.toContain('PERSON_DECEASED');
  });

  it('still lets the office mark an assessment recorded in error, beginning no membership', async () => {
    const fullName = 'นายสมมติ ประเมินผิดก่อนเสีย';
    const alive = await register(fullName);
    // Bed-bound by the later assessment; without it, Home-bound by the earlier one.
    await post(person(alive, '/adl-assessments'), UNIT_A, {
      totalScore: 8,
      carriedOutOn: '2026-12-01',
      criteriaVersion: 'adl-provisional-1',
      assessor: { kind: 'account' },
      dataSource: 'existing_record',
    });
    expect((await confirmDeath(alive)).status).toBe(201);
    const handle = await handleFor(fullName, DHO);
    const [latest] = (await pageOf(handle, DHO)).adlHistory;

    const response = await post(person(handle, `/adl-assessments/${latest?.handle}/error`), DHO, {
      reason: 'กรอกคะแนนผิดคน',
    });

    expect(response.status).toBe(200);
    expect((await pageOf(handle, DHO)).memberships.current).toEqual([]);
  });

  it('is never put in the Unassigned queue, nor given a unit', async () => {
    const fullName = 'นายสมมติ ไม่รอหน่วย';
    const handle = await deceased(fullName);

    const queue = await read(`${REGISTRY}/work-queues/unassigned`, DHO);
    const assigned = await post(`${REGISTRY}/work-queues/unassigned/${handle}/assignment`, DHO, {
      serviceUnitId: UNIT_B_ID,
      reason: 'มอบหมายหลังเสียชีวิต',
    });

    expect(await queue.text()).not.toContain(fullName);
    expect(await refusalOf(assigned)).toEqual([409, 'NOT_UNASSIGNED']);
  });

  it('ends whatever a change made at the same moment began, or refuses one of the two', async () => {
    const fullName = 'นายสมมติ ย้ายขณะเสีย';
    const handle = await register(fullName);

    const [died, moved] = await Promise.all([
      confirmDeath(handle),
      post(person(handle, '/relocation'), UNIT_A, {
        dwelling: { houseNumber: '32', villageCode: VILLAGE },
        effectiveDate: '2026-12-16',
      }),
    ]);

    const page = await pageOf(await handleFor(fullName, DHO), DHO);
    expect([died.status, moved.status]).not.toContain(503);
    if (page.vitalStatus === 'deceased') expect(page.dwelling).toBeNull();
    else expect([died.status, page.dwelling?.houseNumber]).toEqual([409, '32']);
  });
});

describe('every Module concerned ends its active enrollments (#1 stories 45, 50; BEH-066)', () => {
  const MODULES_HERE: string[] = ENROLLING.map(({ moduleId }) => moduleId);

  /** Where each of these Modules stands with the command, as the office reads it. */
  async function progressOf(handle: string) {
    const { endingEnrollments } = await pageOf(handle, DHO);
    return Object.fromEntries(
      endingEnrollments
        .filter(({ moduleId }) => MODULES_HERE.includes(moduleId))
        .map(({ moduleId, state }) => [moduleId, state]),
    );
  }

  async function enrollmentsIn(moduleId: string, handle: string) {
    const response = await read(enrollment(moduleId, handle), DHO);
    expect(response.status).toBe(200);
    return ((await response.json()) as { enrollments: string[] }).enrollments;
  }

  it('sends the command to every other Module holding Person data but a Retired one, and tracks each', async () => {
    const fullName = 'นางสมมติ อยู่หลายโมดูล';
    const handle = await register(fullName);
    for (const moduleId of MODULES_HERE) {
      expect((await post(enrollment(moduleId, handle), UNIT_A, {})).status).toBe(201);
    }
    await moveTo('suspended-care', 'suspended');
    await moveTo('retired-care', 'retired');
    expect((await confirmDeath(handle)).status).toBe(201);

    await tick();

    const office = await handleFor(fullName, DHO);
    expect(await progressOf(office)).toEqual({
      'active-care': 'confirmed',
      // Suspended stops its screens and jobs, never this duty (BEH-009).
      'suspended-care': 'confirmed',
      'broken-care': 'confirmed',
      // No handler yet: it waits and is seen to wait, and nothing has failed.
      'waiting-care': 'waiting',
    });
    expect(await enrollmentsIn('active-care', office)).toEqual(['ended']);
  });

  it('asks nothing of the registry itself, which ends its own facts with the death (#105)', async () => {
    const fullName = 'นางสมมติ ทะเบียนไม่รอตัวเอง';
    const handle = await register(fullName);
    expect((await confirmDeath(handle)).status).toBe(201);

    await tick();

    const { endingEnrollments } = await pageOf(await handleFor(fullName, DHO), DHO);
    const concerned = endingEnrollments.map(({ moduleId }) => moduleId);
    expect(concerned).toContain('waiting-care');
    expect(concerned).not.toContain('registry');
  });

  it('never lets a failing Module block the death, and tracks it until it confirms (#1 story 47)', async () => {
    const fullName = 'นางสมมติ โมดูลเสีย';
    const handle = await register(fullName);
    await post(enrollment('broken-care', handle), UNIT_A, {});
    broken = true;

    expect((await confirmDeath(handle)).status).toBe(201);
    const office = await handleFor(fullName, DHO);
    const minutes = (n: number) => NOW + n * 60_000;
    await tick();
    expect(await pageOf(office, DHO)).toMatchObject({ vitalStatus: 'deceased', dwelling: null });
    expect(await progressOf(office)).toMatchObject({
      'active-care': 'confirmed',
      'broken-care': 'waiting',
    });
    // After its last try it waits for the reviewer, with a code and never the Person.
    for (const at of [2, 5, 10, 20]) await tick(minutes(at));
    expect(await progressOf(office)).toMatchObject({ 'broken-care': 'failed' });
    const review = await read(`${BASE}/api/deliveries`, DHO);
    const { deliveries } = (await review.json()) as {
      deliveries: { eventId: string; subscriber: string; eventType: string }[];
    };
    const stuck = deliveries.filter(({ subscriber }) => subscriber === 'broken-care');
    expect(stuck).toEqual([
      expect.objectContaining({
        eventType: 'platform.end-active-enrollments',
        state: 'failed',
        lastErrorCode: 'ENROLLING_BROKEN',
      }),
    ]);

    broken = false;
    await post(`${BASE}/api/deliveries/retry`, DHO, {
      eventId: stuck[0]?.eventId,
      subscriber: 'broken-care',
    });
    await tick(minutes(21));

    expect(await progressOf(office)).toMatchObject({ 'broken-care': 'confirmed' });
    expect(await enrollmentsIn('broken-care', office)).toEqual(['ended']);
  });

  // Characterization: a command's handler is given the port an event's handler is (#78, #227).
  it.each([
    [
      "a change to another Module's table",
      'ล้ำตารางโมดูลอื่น',
      { change: 'UPDATE waiting_care_enrollment SET ended = 1' },
    ],
    [
      'a change to a platform table',
      'ล้ำตารางแพลตฟอร์ม',
      { change: 'DELETE FROM platform_outbox_processed' },
    ],
    [
      "a read of another Module's table",
      'อ่านตารางโมดูลอื่น',
      { read: 'SELECT person_id FROM waiting_care_enrollment' },
    ],
  ])('refuses %s by a command handler, and applies nothing of it', async (_label, name, sql) => {
    const fullName = `นางสมมติ ${name}`;
    const handle = await register(fullName);
    await post(enrollment('broken-care', handle), UNIT_A, {});
    await post(enrollment('waiting-care', handle), UNIT_A, {});
    astray = sql;

    expect((await confirmDeath(handle)).status).toBe(201);
    const office = await handleFor(fullName, DHO);
    await tick();
    astray = undefined;

    expect(await progressOf(office)).toMatchObject({ 'broken-care': 'waiting' });
    expect(await enrollmentsIn('waiting-care', office)).toEqual(['active']);
    expect(await enrollmentsIn('broken-care', office)).toEqual(['active']);
    const review = await read(`${BASE}/api/deliveries`, DHO);
    const { deliveries } = (await review.json()) as {
      deliveries: { subscriber: string; state: string; lastErrorCode: string }[];
    };
    expect(deliveries.filter(({ subscriber }) => subscriber === 'broken-care')).toEqual([
      expect.objectContaining({ state: 'retrying', attempts: 1, lastErrorCode: 'FOREIGN_TABLE' }),
    ]);

    // Its own tables alone, it is carried out as any other.
    await tick(NOW + 2 * 60_000);
    expect(await progressOf(office)).toMatchObject({ 'broken-care': 'confirmed' });
    expect(await enrollmentsIn('broken-care', office)).toEqual(['ended']);
    expect(await enrollmentsIn('waiting-care', office)).toEqual(['active']);
  });

  it('lets a Module see the death before its command arrives (#1 story 51; BEH-014)', async () => {
    const fullName = 'นางสมมติ คำสั่งยังไม่ถึง';
    const handle = await register(fullName);
    expect((await confirmDeath(handle)).status).toBe(201);
    const office = await handleFor(fullName, DHO);

    const response = await post(enrollment('active-care', office), DHO, {});

    expect(await progressOf(office)).toEqual({});
    expect(await refusalOf(response)).toEqual([409, 'PERSON_DECEASED']);
  });

  it('holds the command back while a status cannot be told, and delivers it once it can', async () => {
    const fullName = 'นางสมมติ สถานะโมดูลไม่ชัด';
    const handle = await register(fullName);
    expect((await confirmDeath(handle)).status).toBe(201);
    const office = await handleFor(fullName, DHO);

    await tick(NOW, { moduleStatuses: { read: () => Promise.reject(new Error('unreadable')) } });
    expect(await progressOf(office)).toMatchObject({ 'active-care': 'waiting' });

    await tick();
    expect(await progressOf(office)).toMatchObject({ 'active-care': 'confirmed' });
  });

  it('keeps the command waiting for Flood and PM2.5, which handle it with #38 and #52', async () => {
    const fullName = 'นางสมมติ รอน้ำท่วมและฝุ่น';
    const handle = await register(fullName);
    expect((await confirmDeath(handle)).status).toBe(201);

    await tick();

    const { endingEnrollments } = await pageOf(await handleFor(fullName, DHO), DHO);
    expect(endingEnrollments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ moduleId: 'flood', state: 'waiting', settledAt: null }),
        expect.objectContaining({ moduleId: 'pm25', state: 'waiting', settledAt: null }),
      ]),
    );
    // A Module that declares no Person data is not concerned.
    expect(endingEnrollments.map(({ moduleId }) => moduleId)).not.toContain('example');
  });
});

interface ChecklistItem {
  kind: string;
  state: 'to_confirm' | 'settled';
}

const CORRECTION = { reason: 'บันทึกผิดคน ยืนยันกับครอบครัวแล้วว่ายังมีชีวิต' };

const correct = (handle: string, headers: Headers = DHO, body: unknown = CORRECTION) =>
  post(person(handle, '/death-correction'), headers, body);

describe('a mistaken death is corrected, reopening nothing (#1 story 114; BEH-067)', () => {
  /** A Person with every kind of care, whose death is confirmed: the office's handle. */
  async function deceasedByMistake(fullName: string) {
    const handle = await register(fullName);
    await recordSupportingCareUnit(env.DB, fullName, {
      serviceUnitId: UNIT_C_ID,
      from: '2026-12-12T03:00:00.000Z',
      by: UNIT_A_STAFF_ID,
    });
    await post(enrollment('active-care', handle), UNIT_A, {});
    expect((await confirmDeath(handle)).status).toBe(201);
    return handleFor(fullName, DHO);
  }

  const checklistOf = async (handle: string) =>
    (await pageOf(handle, DHO)).deathCorrection?.checklist.map(({ kind, state }) => [kind, state]);

  const restore = (handle: string, item: string, body: unknown = {}, headers: Headers = DHO) =>
    post(person(handle, `/death-correction/${item}`), headers, body);

  it('restores the Vital Status alone, and returns a checklist of what the death ended', async () => {
    const fullName = 'นางสมมติ ยังมีชีวิต';
    const handle = await deceasedByMistake(fullName);

    const response = await correct(handle);

    expect(response.status).toBe(201);
    expect(((await response.json()) as { checklist: ChecklistItem[] }).checklist).toEqual([
      { kind: 'membership', vulnerabilityGroup: 'bed_bound', state: 'to_confirm' },
      {
        kind: 'residence',
        address: expect.objectContaining({ houseNumber: '21' }) as unknown,
        state: 'to_confirm',
      },
      {
        kind: 'responsible_unit',
        unit: { serviceUnitId: UNIT_A_ID, name: `รพ.สต.สมมติ ${UNIT_A_ID}` },
        state: 'to_confirm',
      },
      {
        kind: 'supporting_unit',
        unit: { serviceUnitId: UNIT_C_ID, name: `รพ.สต.สมมติ ${UNIT_C_ID}` },
        state: 'to_confirm',
      },
    ]);
    expect(await pageOf(handle, DHO)).toMatchObject({
      vitalStatus: 'alive',
      dwelling: null,
      responsibleUnit: { kind: 'unassigned' },
      memberships: { current: [] },
      supportingUnits: { current: [] },
    });
    // Alive with nowhere to live recorded and no unit: in plain sight, never lost.
    expect(await listed(DHO)).toContain(fullName);
    expect(await (await read(`${REGISTRY}/work-queues/unassigned`, DHO)).text()).toContain(
      fullName,
    );
  });

  it('restores only what a person confirms, each by its own operation, from the day it ended', async () => {
    const fullName = 'นางสมมติ คืนทีละอย่าง';
    const handle = await deceasedByMistake(fullName);
    await correct(handle);

    expect((await restore(handle, 'residence')).status).toBe(201);

    expect(await checklistOf(handle)).toEqual([
      ['membership', 'to_confirm'],
      ['residence', 'settled'],
      ['responsible_unit', 'to_confirm'],
      ['supporting_unit', 'to_confirm'],
    ]);
    expect(await pageOf(handle, DHO)).toMatchObject({
      dwelling: { houseNumber: '21' },
      responsibleUnit: { kind: 'unassigned' },
      memberships: { current: [] },
    });

    expect((await restore(handle, 'membership', { vulnerabilityGroup: 'bed_bound' })).status).toBe(
      201,
    );
    expect((await restore(handle, 'responsible-unit')).status).toBe(201);
    expect((await restore(handle, 'supporting-unit', { serviceUnitId: UNIT_C_ID })).status).toBe(
      201,
    );

    // Back in unit A's hands, with no day on which it was not.
    expect(await pageOf(await handleFor(fullName, UNIT_A))).toMatchObject({
      vitalStatus: 'alive',
      memberships: { current: [{ vulnerabilityGroup: 'bed_bound', since: YESTERDAY }] },
      supportingUnits: { current: [{ serviceUnitId: UNIT_C_ID }] },
      dwelling: { houseNumber: '21' },
    });
    for (const action of ['residence', 'membership', 'responsible-unit', 'supporting-unit']) {
      expect(await auditEntries(`${action}.restore`)).toContainEqual(
        expect.objectContaining({ actorId: DHO_STAFF_ID, outcome: 'granted' }),
      );
    }
  });

  it('never reopens an enrollment the death ended', async () => {
    const handle = await deceasedByMistake('นางสมมติ ไม่เปิดการติดตาม');
    await tick();

    await correct(handle);
    await tick(NOW + 60 * 60_000);

    const response = await read(enrollment('active-care', handle), DHO);
    expect(await response.json()).toEqual({ enrollments: ['ended'] });
    expect((await pageOf(handle, DHO)).endingEnrollments).toContainEqual(
      expect.objectContaining({ moduleId: 'active-care', state: 'confirmed' }),
    );
  });

  it('withdraws the command from a Module that had not acted yet', async () => {
    const handle = await deceasedByMistake('นางสมมติ แก้ก่อนคำสั่งถึง');

    await correct(handle);
    await tick();

    const response = await read(enrollment('active-care', handle), DHO);
    expect(await response.json()).toEqual({ enrollments: ['active'] });
    expect((await pageOf(handle, DHO)).endingEnrollments).toContainEqual(
      expect.objectContaining({ moduleId: 'active-care', state: 'withdrawn' }),
    );
  });

  it('is for the District Health Office alone, with a reason, and only where there is one to correct', async () => {
    const fullName = 'นางสมมติ แก้ไม่ได้';
    const alive = await register(fullName);
    const office = await handleFor(fullName, DHO);

    expect((await correct(alive, UNIT_A)).status).toBe(403);
    expect(await refusalOf(await correct(office))).toEqual([409, 'NOTHING_TO_CORRECT']);

    await confirmDeath(alive);
    expect(await refusalOf(await correct(office, DHO, { reason: '  ' }))).toEqual([
      422,
      'REASON_REQUIRED',
    ]);
    expect(await refusalOf(await restore(office, 'residence'))).toEqual([409, 'PERSON_DECEASED']);
    expect((await pageOf(office, DHO)).vitalStatus).toBe('deceased');
  });

  it('puts right a report that proved untrue, with nothing to restore', async () => {
    const fullName = 'นางสมมติ ข่าวลือ';
    const handle = await register(fullName);
    await post(person(handle, '/death-report'), UNIT_A, { source: 'family_or_health_volunteer' });

    const response = await correct(await handleFor(fullName, DHO));

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ checklist: [] });
    expect((await pageOf(handle)).vitalStatus).toBe('alive');
  });

  it('restores each thing once, also when asked twice at once', async () => {
    const handle = await deceasedByMistake('นางสมมติ คืนซ้ำ');
    await correct(handle);

    for (const [item, body] of [
      ['residence', {}],
      ['membership', { vulnerabilityGroup: 'bed_bound' }],
      ['responsible-unit', {}],
      ['supporting-unit', { serviceUnitId: UNIT_C_ID }],
    ] as const) {
      const responses = await Promise.all([
        restore(handle, item, body),
        restore(handle, item, body),
      ]);
      expect([item, responses.map(({ status }) => status).sort()]).toEqual([item, [201, 409]]);
      expect(await refusalOf(await restore(handle, item, body))).toEqual([
        409,
        'NOTHING_TO_RESTORE',
      ]);
    }
  });

  it('leaves an item to the operation that replaced it: a new home instead of the old one', async () => {
    const handle = await deceasedByMistake('นางสมมติ ไปอยู่บ้านใหม่');
    await correct(handle);

    const moved = await post(person(handle, '/relocation'), DHO, {
      dwelling: { houseNumber: '40', villageCode: VILLAGE },
      effectiveDate: '2026-12-16',
    });

    expect(moved.status).toBe(200);
    expect(await checklistOf(handle)).toContainEqual(['residence', 'settled']);
    expect(await refusalOf(await restore(handle, 'residence'))).toEqual([
      409,
      'NOTHING_TO_RESTORE',
    ]);
    expect((await pageOf(handle, DHO)).dwelling).toMatchObject({ houseNumber: '40' });
  });

  it('does not restore a membership the Current Assessment no longer places them in', async () => {
    const handle = await deceasedByMistake('นางสมมติ ประเมินใหม่');
    await correct(handle);
    await post(person(handle, '/adl-assessments'), DHO, {
      totalScore: 8,
      carriedOutOn: '2026-12-16',
      criteriaVersion: 'adl-provisional-1',
      assessor: { kind: 'account' },
      dataSource: 'home_visit',
    });

    const response = await restore(handle, 'membership', { vulnerabilityGroup: 'bed_bound' });

    expect(await refusalOf(response)).toEqual([409, 'NOTHING_TO_RESTORE']);
    expect((await pageOf(handle, DHO)).memberships.current).toEqual([
      expect.objectContaining({ vulnerabilityGroup: 'home_bound' }),
    ]);
  });

  it('still answers a Module with their summary, with no village while no Residence is in effect', async () => {
    const fullName = 'นางสมมติ สรุปไม่มีบ้าน';
    const handle = await deceasedByMistake(fullName);
    await correct(handle);

    const response = await read(
      `${BASE}/api/modules/example/people/batch/summaries?handles=${handle}`,
      DHO,
    );

    expect(response.status).toBe(200);
    expect(((await response.json()) as { results: unknown[] }).results).toEqual([
      expect.objectContaining({ handle, fullName, vitalStatus: 'alive', village: null }),
    ]);
  });

  it('offers the membership the Current Assessment gives now, when the one it ended was recorded in error', async () => {
    const fullName = 'นางสมมติ ประเมินผิดระหว่างนั้น';
    const alive = await register(fullName);
    await post(person(alive, '/adl-assessments'), UNIT_A, {
      totalScore: 8,
      carriedOutOn: '2026-12-01',
      criteriaVersion: 'adl-provisional-1',
      assessor: { kind: 'account' },
      dataSource: 'existing_record',
    });
    await confirmDeath(alive);
    const handle = await handleFor(fullName, DHO);
    const [latest] = (await pageOf(handle, DHO)).adlHistory;
    await post(person(handle, `/adl-assessments/${latest?.handle}/error`), DHO, {
      reason: 'กรอกคะแนนผิดคน',
    });

    await correct(handle);

    expect((await pageOf(handle, DHO)).deathCorrection?.checklist).toEqual(
      expect.arrayContaining([
        { kind: 'membership', vulnerabilityGroup: 'bed_bound', state: 'settled' },
        { kind: 'membership', vulnerabilityGroup: 'home_bound', state: 'to_confirm' },
      ]),
    );
    const response = await restore(handle, 'membership', { vulnerabilityGroup: 'home_bound' });
    expect(response.status).toBe(201);
    expect((await pageOf(handle, DHO)).memberships.current).toEqual([
      expect.objectContaining({ vulnerabilityGroup: 'home_bound' }),
    ]);
  });

  it('shows no confirmation of an earlier death as one of the latest', async () => {
    const handle = await deceasedByMistake('นางสมมติ เสียครั้งที่สอง');
    await tick();
    await correct(handle);
    expect((await confirmDeath(handle, DHO)).status).toBe(201);

    expect((await pageOf(handle, DHO)).endingEnrollments).toEqual([]);

    await tick();
    expect((await pageOf(handle, DHO)).endingEnrollments).toContainEqual(
      expect.objectContaining({ moduleId: 'active-care', state: 'confirmed' }),
    );
  });

  it('never tells a reader of the Audit Log, in a refusal, what the Vital Status is (BEH-050)', async () => {
    const handle = await register('นางสมมติ ไม่บอกสถานะ');
    await correct(await handleFor('นางสมมติ ไม่บอกสถานะ', DHO));
    for (let time = 0; time < 2; time += 1) {
      await post(person(handle, '/death-report'), UNIT_A, { source: 'health_facility' });
    }

    const reasons = [
      ...(await auditEntries('death.report')),
      ...(await auditEntries('death.correct')),
    ]
      .filter(({ outcome }) => outcome === 'refused')
      .map(({ reason }) => reason);

    expect(reasons).toContain('STATUS_FORBIDS');
    expect(reasons).not.toContain('ALREADY_REPORTED');
    expect(reasons).not.toContain('NOTHING_TO_CORRECT');
  });
});

describe('what the screens ask the server instead of guessing (#21)', () => {
  it('says before a death is confirmed whether this reader can still open the Person after it', async () => {
    const handle = await register('นางสมมติ เปิดได้อีกไหม');
    const office = await handleFor('นางสมมติ เปิดได้อีกไหม', DHO);
    const endsAccess = async (one: string, headers: Record<string, string>) =>
      (
        (await (await read(person(one, '/death-consequences'), headers)).json()) as {
          consequences: { endsYourAccess: boolean };
        }
      ).consequences.endsYourAccess;

    expect(await endsAccess(handle, UNIT_A)).toBe(true);
    expect(await endsAccess(office, DHO)).toBe(false);
  });

  it('says who may correct a death, and names each Module in Thai', async () => {
    const fullName = 'นางสมมติ ชื่อโมดูล';
    const handle = await register(fullName);
    expect((await pageOf(handle)).canCorrectDeath).toBe(false);
    await confirmDeath(handle);
    await tick();

    const page = await pageOf(await handleFor(fullName, DHO), DHO);

    expect(page.canCorrectDeath).toBe(true);
    expect(page.endingEnrollments).toContainEqual(
      expect.objectContaining({ moduleId: 'flood', moduleName: 'น้ำท่วม', state: 'waiting' }),
    );
  });
});
