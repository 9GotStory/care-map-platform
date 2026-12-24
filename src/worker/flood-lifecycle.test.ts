import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp, type AppDependencies } from './app';
import { MODULES } from './modules';
import { floodModule } from './modules/flood/manifest';
import { createRegistryModule, registryModule } from './modules/registry/manifest';
import { createScheduledHandler } from './scheduled';
import { seedAccount } from './test/accounts';
import { recordEnrollment } from './test/flood';
import { activateModule, reviewsCitedFor } from './test/modules';
import {
  mergeAway,
  named,
  recordedIdOf,
  recordMembership,
  recordResponsibleUnit,
  registeringAnyway,
} from './test/registry';

/**
 * Flood follows the registry lifecycle (#38; Spec #2 stories 102 to 104 and 106), through the
 * Worker HTTP API and the scheduler against Local D1. Synthetic Data only (ADR-0018): every
 * name, number and code is made up, in a synthetic district that is not Song (BEH-058).
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const EVENTS = `${BASE}/api/modules/flood/events`;
const NOW = Date.parse('2026-12-24T03:00:00.000Z');
const MINUTE = 60_000;
const TODAY = '2026-12-24';
const YESTERDAY = '2026-12-23';

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000038a1';

type Headers = Record<string, string>;
const as = (subject: string): Headers => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': 's1',
});
const ADMIN = as('lifecycle-admin');
/** District Health Office Staff, who also coordinates events: they reach everyone, whatever ends. */
const DHO = as('lifecycle-dho');
/** The other of the two a Data Disposition takes. */
const APPROVER = as('lifecycle-approver');
const UNIT_A = as('lifecycle-unit-a');
const UNIT_B = as('lifecycle-unit-b');

const UNIT_A_ID = 'SU-T38-A';
const UNIT_B_ID = 'SU-T38-B';
const SUBDISTRICT = '990138';
/** The one village every test's event covers. */
const VILLAGE = '99013801';
/** A village none covers. */
const DRY_VILLAGE = '99013802';

/** The clock of every request and tick. */
let now = NOW;
const dependencies: AppDependencies = { now: () => now, modules: MODULES };
/** Made-up Evacuation Priority criteria are in force here, as in local runs and staging. */
const bindings = { ...env, SYNTHETIC_CRITERIA: 'on' } as unknown as Cloudflare.Env;

const read = (url: string, headers: Headers, on = dependencies) =>
  createApp(on).request(url, { headers }, bindings);

const post = (url: string, headers: Headers, body: unknown = {}, on = dependencies) =>
  createApp(on).request(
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

/** The scheduler's ticks at this moment, enough of them for all that is queued. */
async function tick(on = dependencies) {
  const handler = createScheduledHandler(on);
  for (let run = 0; run < 3; run += 1) {
    await handler(
      createScheduledController({ scheduledTime: new Date(now) }),
      bindings,
      createExecutionContext(),
    );
  }
}

const person = (handle: string, path = '') => `${REGISTRY}/people/${handle}${path}`;

/** Does something to a Person in the registry, which must take it. */
async function change(handle: string, path: string, headers: Headers, body: unknown = {}) {
  const response = await post(person(handle, path), headers, body);
  expect([path, response.status < 300 ? 'taken' : await response.text()]).toEqual([path, 'taken']);
  return response;
}

let houses = 0;
/** Registers a Bed-bound Person of the unit in the area, who is on every list of its events. */
async function register(fullName: string, headers = UNIT_A): Promise<string> {
  houses += 1;
  const response = await registeringAnyway((body) => post(`${REGISTRY}/people`, headers, body), {
    ...named(fullName),
    sex: 'female',
    dateOfBirth: { precision: 'year', year: 1946 },
    dwelling: { houseNumber: `38/${houses}`, villageCode: VILLAGE },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 3, carriedOutOn: '2026-12-10' },
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

/** The handle this reader is given for the Person of this name, by search. */
async function handleFor(fullName: string, headers: Headers): Promise<string> {
  const response = await post(`${REGISTRY}/people/search`, headers, { name: fullName });
  const { people } = (await response.json()) as { people: { handle: string }[] };
  expect(people).toHaveLength(1);
  return people[0]?.handle ?? '';
}

/** The status and code a request was refused with. */
async function refusalOf(response: Response) {
  const { error } = (await response.json()) as { error: { code: string } };
  return [response.status, error.code];
}

let eventId: string;

interface Row {
  handle: string;
  fullName: string;
  enrollment: string;
  evacuationStatus: { status: string; version: number };
  priorityOverride: { level: string } | null;
}

interface EventList {
  people: Row[];
  total: number;
  statusCounts: Record<string, number>;
}

async function listOf(headers: Headers = DHO): Promise<EventList> {
  const response = await read(`${EVENTS}/${eventId}/people`, headers);
  expect(response.status).toBe(200);
  return response.json();
}

const rowOf = async (fullName: string, headers: Headers = DHO) =>
  (await listOf(headers)).people.find((row) => row.fullName === fullName);

/** An ordinary Flood enrollment of this Person, made before any test's event. */
const enrolled = (fullName: string) =>
  recordEnrollment(env.DB, fullName, { from: '2026-12-01T00:00:00.000Z' });

beforeAll(async () => {
  for (const [userId, subject, roles, permissionSets] of [
    [
      ADMIN_ID,
      'lifecycle-admin',
      [{ role: 'system_administrator' }],
      ['module_activation_approver', 'audit_viewer'],
    ],
    [
      '0b9f6a2e-0000-4000-8000-0000000038a2',
      'lifecycle-dho',
      [{ role: 'district_health_office_staff' }],
      ['event_coordinator', 'registry_steward'],
    ],
    [
      '0b9f6a2e-0000-4000-8000-0000000038a3',
      'lifecycle-unit-a',
      [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }],
      [],
    ],
    [
      '0b9f6a2e-0000-4000-8000-0000000038a4',
      'lifecycle-unit-b',
      [{ role: 'service_unit_staff', serviceUnitId: UNIT_B_ID }],
      [],
    ],
    [
      '0b9f6a2e-0000-4000-8000-0000000038a5',
      'lifecycle-approver',
      [{ role: 'district_health_office_staff' }],
      ['disposition_approver'],
    ],
  ] as const) {
    await seedAccount(env.DB, {
      userId,
      displayName: `ผู้ใช้สมมติ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [...roles],
      permissionSets: [...permissionSets],
    });
  }
  for (const { moduleId, processingDeclaration } of [registryModule, floodModule]) {
    await activateModule(env.DB, moduleId, processingDeclaration.version, ADMIN_ID);
  }
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ทดสอบวงจร' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านวงจรหนึ่ง' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 2, name: 'บ้านวงจรสอง' }],
    ...[UNIT_A_ID, UNIT_B_ID].map(
      (serviceUnitId) =>
        [
          '/service-units',
          {
            serviceUnitId,
            name: `หน่วยทดสอบ ${serviceUnitId}`,
            kind: 'health_promoting_hospital',
          },
        ] as const,
    ),
  ] as const) {
    expect((await post(`${REGISTRY}/master-data${path}`, ADMIN, body)).status).toBe(201);
  }
});

/** Closes every open event, as closing will (#37). Test arrangement only: nothing closes one yet. */
const closeAll = () =>
  env.DB.prepare(
    "UPDATE flood_event SET closed_at = '2026-12-24T02:30:00.000Z', closed_by = 'test' WHERE closed_at IS NULL",
  ).run();

const declare = () =>
  post(EVENTS, DHO, {
    name: 'น้ำท่วมสมมติ',
    startedAt: '2026-12-23T23:00:00.000Z',
    area: { subdistrictCodes: [], villageCodes: [VILLAGE] },
  });

/** The ID of an event declared now over the village. */
async function declared(): Promise<string> {
  const response = await declare();
  expect(response.status).toBe(201);
  return ((await response.json()) as { eventId: string }).eventId;
}

beforeEach(async () => {
  now = NOW;
  await closeAll();
  eventId = await declared();
});

/** Records an Evacuation Status for this Person, as the list shows them to this reader. */
async function recordAwaiting(fullName: string, headers: Headers = UNIT_A) {
  const row = await rowOf(fullName, headers);
  const response = await post(`${EVENTS}/${eventId}/evacuation-status`, headers, {
    person: row?.handle,
    seenVersion: row?.evacuationStatus.version,
    status: 'awaiting',
  });
  expect(response.status).toBe(201);
}

async function confirmDeath(handle: string) {
  const response = await read(person(handle, '/death-consequences'), UNIT_A);
  const { seen } = (await response.json()) as { seen: string };
  await change(handle, '/death', UNIT_A, {
    diedOn: YESTERDAY,
    source: 'civil_registration',
    seen,
  });
}

/** Puts right a death recorded by mistake, and gives back their home, unit and Vulnerability Group. */
async function correctDeath(office: string) {
  await change(office, '/death-correction', DHO, { reason: 'บันทึกผิดคน' });
  await change(office, '/death-correction/residence', DHO);
  await change(office, '/death-correction/membership', DHO, { vulnerabilityGroup: 'bed_bound' });
  await change(office, '/death-correction/responsible-unit', DHO);
}

/** Where Flood stands with the command, as the person page tells the office. */
async function floodProgress(office: string) {
  const response = await read(person(office), DHO);
  const { person: page } = (await response.json()) as {
    person: { endingEnrollments: { moduleId: string; state: string }[] };
  };
  return page.endingEnrollments.find(({ moduleId }) => moduleId === 'flood')?.state;
}

describe('a confirmed death ends the Flood enrollment (Spec #2 story 102; BEH-015)', () => {
  it('confirms the command, and the enrollment stays ended if the death proves a mistake', async () => {
    const fullName = 'นางสมมติ จบการดูแล';
    const handle = await register(fullName);
    await enrolled(fullName);
    await recordAwaiting(fullName);
    await confirmDeath(handle);
    const office = await handleFor(fullName, DHO);

    now += MINUTE;
    await tick();

    expect(await floodProgress(office)).toBe('confirmed');
    await correctDeath(office);
    expect(await rowOf(fullName)).toMatchObject({
      enrollment: 'not_enrolled',
      // What was recorded in the event is kept.
      evacuationStatus: { status: 'awaiting', version: 1 },
    });
  });

  it('leaves them out before the command arrives, by the latest Vital Status (BEH-014)', async () => {
    const fullName = 'นางสมมติ คำสั่งยังไม่มา';
    const handle = await register(fullName);
    await enrolled(fullName);
    const row = await rowOf(fullName, UNIT_A);
    expect(row).toMatchObject({ enrollment: 'enrolled' });
    const { total } = await listOf();

    await confirmDeath(handle);

    expect(await floodProgress(await handleFor(fullName, DHO))).not.toBe('confirmed');
    expect(await rowOf(fullName)).toBeUndefined();
    expect((await listOf()).total).toBe(total - 1);
    const update = await post(`${EVENTS}/${eventId}/evacuation-status`, DHO, {
      person: await handleFor(fullName, DHO),
      seenVersion: 0,
      status: 'awaiting',
    });
    expect(await refusalOf(update)).toEqual([409, 'PERSON_NOT_ON_LIST']);
  });

  it('ends nothing when the death was corrected before the command arrived', async () => {
    const fullName = 'นางสมมติ แก้ทันก่อนคำสั่ง';
    const handle = await register(fullName);
    await enrolled(fullName);
    await confirmDeath(handle);
    const office = await handleFor(fullName, DHO);
    await correctDeath(office);

    now += MINUTE;
    await tick();

    expect(await floodProgress(office)).toBe('withdrawn');
    expect(await rowOf(fullName)).toMatchObject({ enrollment: 'enrolled' });
  });
});

/** Takes a Person out of the one Vulnerability Group registration put them in: on no list by it. */
const outOfEveryGroup = (fullName: string) =>
  recordMembership(env.DB, fullName, {
    group: 'bed_bound',
    state: 'ended',
    effectiveFrom: YESTERDAY,
  });

/** Adds a Person to this event during it (GLOSSARY: Emergency Enrollment). */
async function enrolInEmergency(handle: string, headers: Headers = UNIT_A) {
  const response = await post(`${EVENTS}/${eventId}/emergency-enrollments`, headers, {
    person: handle,
  });
  expect(response.status).toBe(201);
}

const moveOut = (handle: string, headers: Headers = UNIT_A) =>
  change(handle, '/moved-out', headers, { movedOutOn: TODAY, reason: 'ไปอยู่กับลูกต่างอำเภอ' });

/** Each way a registration stops being Active, by the registry's own operation, and its way back. */
const LEAVING = [
  {
    status: 'Moved Out',
    leave: (handle: string) => moveOut(handle, DHO),
    comeBack: (handle: string) => returnToActive(handle),
  },
  {
    status: 'Inactive',
    leave: async (handle: string) => {
      await change(handle, '/adl-assessments', DHO, assessed(20));
      await change(handle, '/inactive', DHO, { inactiveFrom: TODAY, reason: 'ไม่มีเหตุแล้ว' });
    },
    comeBack: (handle: string) => returnToActive(handle, { adl: assessed(3) }),
  },
  {
    status: 'Registered in Error',
    leave: (handle: string) => shownThen(handle, '/registered-in-error'),
    comeBack: (handle: string) => shownThen(handle, '/registered-in-error/reversal'),
  },
] as const;

const assessed = (totalScore: number) => ({
  totalScore,
  carriedOutOn: TODAY,
  criteriaVersion: 'adl-provisional-1',
  assessor: { kind: 'account' },
  dataSource: 'home_visit',
});

function returnToActive(handle: string, more = {}) {
  return change(handle, '/return-to-active', DHO, {
    returnedOn: TODAY,
    reason: 'กลับมาอยู่บ้านเดิม',
    ...more,
  });
}

/** Confirms an operation as someone who was just shown its consequences. */
async function shownThen(handle: string, path: string) {
  const response = await read(person(handle, `${path}/consequences`), DHO);
  const { seen } = (await response.json()) as { seen: string };
  return change(handle, path, DHO, { reason: 'ข้อมูลสมมติ', seen });
}

describe('someone no longer Active leaves the event (Spec #2 story 102; ADR-0008)', () => {
  it.each(LEAVING)(
    'takes someone $status off the list and out of its counts, and keeps what was recorded',
    async ({ status, leave, comeBack }) => {
      const fullName = `นางสมมติ ออก ${status}`;
      await register(fullName);
      await enrolled(fullName);
      await recordAwaiting(fullName);
      const office = await handleFor(fullName, DHO);
      const before = await listOf();

      await leave(office);
      now += MINUTE;
      await tick();

      const after = await listOf();
      expect(await rowOf(fullName)).toBeUndefined();
      expect(after.total).toBe(before.total - 1);
      expect(after.statusCounts.awaiting).toBe((before.statusCounts.awaiting ?? 0) - 1);

      await comeBack(office);
      expect(await rowOf(fullName)).toMatchObject({
        // Enrolling again is a decision of its own: coming back reopens nothing.
        enrollment: 'not_enrolled',
        evacuationStatus: { status: 'awaiting', version: 1 },
      });
    },
  );

  it('ends an Emergency Enrollment they already had, and none made since they left', async () => {
    const [before, since] = ['นางสมมติ เพิ่มก่อนย้ายออก', 'นายสมมติ เพิ่มหลังย้ายออก'];
    for (const fullName of [before, since]) {
      const handle = await register(fullName);
      await outOfEveryGroup(fullName);
      if (fullName === before) await enrolInEmergency(handle);
      now += MINUTE;
      await moveOut(handle);
      now += MINUTE;
      if (fullName === since) await enrolInEmergency(handle);
    }
    expect(await rowOf(before)).toMatchObject({ enrollment: 'emergency' });

    now += MINUTE;
    await tick();

    expect(await rowOf(before)).toBeUndefined();
    expect(await rowOf(since)).toMatchObject({ enrollment: 'emergency' });
  });
});

describe('news of a Person that comes twice, together or late (BEH-013)', () => {
  it('ends their enrollments once, however the runs overlap and whatever came first', async () => {
    const fullName = 'นางสมมติ ข่าวซ้อนกัน';
    const handle = await register(fullName);
    await enrolled(fullName);
    await moveOut(handle);
    now += MINUTE;
    await confirmDeath(handle);
    const office = await handleFor(fullName, DHO);

    now += MINUTE;
    await Promise.all([tick(), tick()]);
    now += 60 * MINUTE;
    await tick();

    expect(await floodProgress(office)).toBe('confirmed');
    await change(office, '/death-correction', DHO, { reason: 'บันทึกผิดคน' });
    await change(office, '/return-to-active', DHO, {
      returnedOn: TODAY,
      reason: 'กลับมาอยู่บ้านเดิม',
      dwelling: { houseNumber: '38/900', villageCode: VILLAGE },
      responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_A_ID },
      adl: assessed(3),
    });
    expect(await rowOf(fullName)).toMatchObject({ enrollment: 'not_enrolled' });
  });
});

describe('a Person who moves or changes unit during an event (Spec #2 story 103)', () => {
  const relocate = (handle: string, villageCode: string, houseNumber: string) =>
    change(handle, '/relocation', UNIT_A, {
      dwelling: { houseNumber, villageCode },
      effectiveDate: TODAY,
    });

  it('leaves the list with a Relocation out of the area, and finds their status on coming back', async () => {
    const fullName = 'นางสมมติ ย้ายพ้นน้ำ';
    const handle = await register(fullName);
    await enrolled(fullName);
    await recordAwaiting(fullName);

    await relocate(handle, DRY_VILLAGE, '38/901');
    expect(await rowOf(fullName, UNIT_A)).toBeUndefined();
    expect(await rowOf(fullName)).toBeUndefined();

    await relocate(handle, VILLAGE, '38/902');
    now += MINUTE;
    await tick();
    expect(await rowOf(fullName, UNIT_A)).toMatchObject({
      enrollment: 'enrolled',
      evacuationStatus: { status: 'awaiting', version: 1 },
    });
  });

  it("moves from one unit's list to the other's with a change of responsible unit, status and all", async () => {
    const fullName = 'นายสมมติ เปลี่ยนหน่วย';
    await register(fullName);
    await recordAwaiting(fullName);
    expect(await rowOf(fullName, UNIT_B)).toBeUndefined();

    await recordResponsibleUnit(env.DB, await recordedIdOf(env.DB, 'person', fullName), UNIT_B_ID);

    expect(await rowOf(fullName, UNIT_A)).toBeUndefined();
    expect(await rowOf(fullName, UNIT_B)).toMatchObject({
      evacuationStatus: { status: 'awaiting', version: 1 },
    });
  });
});

describe('a Person merged from two records (Spec #2 story 104; BEH-018)', () => {
  let pairs = 0;
  /** Two records of one Person, each on the list, and what merges the second into the first. */
  async function twoRecords() {
    pairs += 1;
    const [staying, mergedAway] = [`นางสมมติ ระเบียนหลัก${pairs}`, `นางสมมติ ระเบียนซ้ำ${pairs}`];
    const handles = { staying: await register(staying), mergedAway: await register(mergedAway) };
    return {
      staying,
      mergedAway,
      handles,
      merge: () => mergeAway(env.DB, 'person', mergedAway, staying),
    };
  }

  it('stands on the list once, with what was recorded under either Person ID', async () => {
    const { staying, mergedAway, merge } = await twoRecords();
    await enrolled(mergedAway);
    await recordAwaiting(mergedAway);
    const { total } = await listOf();

    await merge();

    expect(await rowOf(mergedAway)).toBeUndefined();
    expect((await listOf()).total).toBe(total - 1);
    expect(await rowOf(staying, UNIT_A)).toMatchObject({
      enrollment: 'enrolled',
      evacuationStatus: { status: 'awaiting', version: 1 },
    });
  });

  it('takes the next status after both histories, once, from a list read since the merge', async () => {
    const { staying, mergedAway, merge } = await twoRecords();
    for (const fullName of [mergedAway, staying, mergedAway]) {
      now += MINUTE;
      await recordAwaiting(fullName);
    }
    await merge();
    expect(await rowOf(staying)).toMatchObject({ evacuationStatus: { version: 3 } });
    now += MINUTE;
    const update = {
      person: (await rowOf(staying, UNIT_A))?.handle,
      seenVersion: 3,
      status: 'unreachable',
    };
    const save = (body: object) => post(`${EVENTS}/${eventId}/evacuation-status`, UNIT_A, body);

    // Saved again because the answer never arrived, it is the same record.
    expect([(await save(update)).status, (await save(update)).status]).toEqual([201, 201]);

    expect(await rowOf(staying)).toMatchObject({
      evacuationStatus: { status: 'unreachable', version: 4 },
    });
    expect(await refusalOf(await save({ ...update, status: 'awaiting' }))).toEqual([
      409,
      'STATUS_CHANGED',
    ]);
  });

  it('is found by the handle of the merged-away record, given before the merge', async () => {
    const { staying, handles, merge } = await twoRecords();
    await merge();

    const response = await post(`${EVENTS}/${eventId}/evacuation-status`, UNIT_A, {
      person: handles.mergedAway,
      seenVersion: 0,
      status: 'awaiting',
    });

    expect(response.status).toBe(201);
    expect(await rowOf(staying)).toMatchObject({ evacuationStatus: { status: 'awaiting' } });
  });

  it.each([
    ['the merged-away ID', ['staying', 'mergedAway'], 'mid'],
    // Fewer were made under it, so its version says nothing of which came last.
    ['the ID that stands', ['mergedAway', 'mergedAway', 'staying'], 'high'],
  ] as const)(
    'keeps the Priority Override made last, under %s, and it can be withdrawn',
    async (_which, made, level) => {
      const { staying, merge, ...records } = await twoRecords();
      const levels = { staying: 'high', mergedAway: 'mid' };
      for (const which of made) {
        now += MINUTE;
        const response = await post(`${EVENTS}/${eventId}/priority-override`, DHO, {
          person: (await rowOf({ staying, ...records }[which]))?.handle,
          level: levels[which],
          reason: 'ข้อมูลสมมติ',
        });
        expect(response.status).toBe(201);
      }
      await merge();
      expect(await rowOf(staying)).toMatchObject({ priorityOverride: { level } });

      now += MINUTE;
      const withdrawn = await post(`${EVENTS}/${eventId}/priority-override/withdrawal`, DHO, {
        person: (await rowOf(staying))?.handle,
        reason: 'ข้อมูลสมมติ',
      });

      expect(withdrawn.status).toBe(201);
      expect(await rowOf(staying)).toMatchObject({ priorityOverride: null });
    },
  );

  it.each([
    ['is Active', false],
    ['had moved out before', true],
  ])(
    'keeps an Emergency Enrollment made under the merged-away ID, when the one that stands %s',
    async (_which, movedOut) => {
      const { staying, mergedAway, handles, merge } = await twoRecords();
      if (movedOut) await moveOut(handles.staying);
      now += MINUTE;
      await tick();
      await outOfEveryGroup(mergedAway);
      await enrolInEmergency(handles.mergedAway);

      await merge();

      const { people } = await listOf();
      expect(people.filter(({ fullName }) => fullName === staying)).toMatchObject([
        { enrollment: 'emergency' },
      ]);
    },
  );

  it('counts an enrollment made under the merged-away ID when an area is previewed', async () => {
    const { mergedAway, merge } = await twoRecords();
    const previewed = async () => {
      const response = await post(`${EVENTS}/preview`, DHO, {
        subdistrictCodes: [],
        villageCodes: [VILLAGE],
      });
      expect(response.status).toBe(200);
      return ((await response.json()) as { enrolled: { people: number } }).enrolled.people;
    };
    await enrolled(mergedAway);
    // The area may be chosen again once no open event covers it.
    await closeAll();
    const before = await previewed();

    await merge();

    expect(await previewed()).toBe(before);
  });
});

/** An approved change of Flood's Module Activation Status. */
const moveTo = (status: 'suspended' | 'activated') =>
  post(`${BASE}/api/module-activation/flood`, ADMIN, {
    status,
    processingDeclarationVersion: floodModule.processingDeclaration.version,
    ...reviewsCitedFor(status),
    reason: 'ทดสอบ (ข้อมูลสมมติ)',
  });

describe('suspending Flood (Spec #2 story 106; BEH-009)', () => {
  it('is refused while a Flood Event is open, and recorded as refused', async () => {
    expect(await refusalOf(await moveTo('suspended'))).toEqual([409, 'MODULE_HAS_OPEN_EVENT']);

    expect((await listOf()).total).toBeGreaterThan(0);
    const audited = await post(`${BASE}/api/audit/search`, ADMIN, {
      filters: { action: 'module.status.change', targetReference: 'flood' },
    });
    expect(((await audited.json()) as { entries: unknown[] }).entries).toMatchObject([
      { outcome: 'refused', reason: 'MODULE_HAS_OPEN_EVENT' },
    ]);
  });

  it('is granted once every event is closed, and Flood then takes no event operation but still ends the enrollment of someone who died', async () => {
    const fullName = 'นางสมมติ เสียชีวิตช่วงระงับ';
    const handle = await register(fullName);
    await enrolled(fullName);
    await closeAll();

    expect((await moveTo('suspended')).status).toBe(200);

    const refused = [
      await read(EVENTS, DHO),
      await read(`${EVENTS}/${eventId}/people`, DHO),
      await declare(),
    ];
    for (const response of refused) {
      expect(await refusalOf(response)).toEqual([403, 'MODULE_NOT_ACTIVATED']);
    }
    await confirmDeath(handle);
    const office = await handleFor(fullName, DHO);
    now += MINUTE;
    await tick();
    expect(await floodProgress(office)).toBe('confirmed');

    expect((await moveTo('activated')).status).toBe(200);
    await correctDeath(office);
    eventId = await declared();
    expect(await rowOf(fullName)).toMatchObject({ enrollment: 'not_enrolled' });
  });
});

describe('the Data Disposition of a Person (BEH-016)', () => {
  /** The registry under a made-up policy, for none exists until OI-12, and Flood as it is. */
  const disposing: AppDependencies = {
    ...dependencies,
    modules: [
      createRegistryModule([
        {
          policyId: 'person-moved-out',
          version: 'synthetic-1',
          trigger: 'moved_out',
          keepForDays: 30,
          method: 'permanent_deletion',
          owner: 'product_owner',
          synthetic: true,
        },
      ]),
      floodModule,
    ],
  };
  const DISPOSITIONS = `${REGISTRY}/dispositions`;

  interface Preview {
    modules: { moduleId: string; holds: string }[];
    seen: string;
  }

  async function dispositions(headers = DHO) {
    const response = await read(DISPOSITIONS, headers, disposing);
    expect(response.status).toBe(200);
    return (await response.json()) as Record<
      'due' | 'underway',
      { handle: string; fullName: string }[]
    >;
  }

  /** What this account is shown of the due Person, and their decision on it. */
  async function decide(fullName: string, step: 'review' | 'approval', headers: Headers) {
    const { due } = await dispositions(headers);
    const url = `${DISPOSITIONS}/people/${due.find((one) => one.fullName === fullName)?.handle}`;
    const shown = (await (await read(url, headers, disposing)).json()) as Preview;
    const response = await post(`${url}/${step}`, headers, { seen: shown.seen }, disposing);
    expect(response.status).toBe(201);
    return shown;
  }

  /** Someone with a row of each kind in Flood, who then moved out. */
  async function someoneFloodKnew(fullName: string) {
    const handle = await register(fullName);
    await enrolled(fullName);
    await recordAwaiting(fullName);
    const overridden = await post(`${EVENTS}/${eventId}/priority-override`, DHO, {
      person: (await rowOf(fullName))?.handle,
      level: 'low',
      reason: 'ข้อมูลสมมติ',
    });
    expect(overridden.status).toBe(201);
    return handle;
  }

  async function disposeOf(fullName: string) {
    now += 31 * 24 * 60 * MINUTE;
    const shown = await decide(fullName, 'review', DHO);
    expect(shown.modules).toEqual([{ moduleId: 'flood', holds: 'yes' }]);
    await decide(fullName, 'approval', APPROVER);
    now += MINUTE;
    await Promise.all([tick(disposing), tick(disposing)]);
  }

  /** The registry completes a disposition only once Flood is seen to hold nothing about them (#25). */
  async function expectCompleted(fullName: string) {
    const { due, underway } = await dispositions();
    expect([...due, ...underway].map((one) => one.fullName)).not.toContain(fullName);
    const response = await post(`${REGISTRY}/people/search`, DHO, { name: fullName });
    expect(await response.json()).toMatchObject({ people: [] });
  }

  it('deletes everything Flood holds about them, and nothing of anyone else', async () => {
    const [leaving, staying] = ['นางสมมติ ครบกำหนดลบ', 'นางสมมติ ยังดูแลอยู่'];
    await moveOut(await someoneFloodKnew(leaving));
    await someoneFloodKnew(staying);

    await disposeOf(leaving);

    await expectCompleted(leaving);
    expect(await rowOf(staying)).toMatchObject({
      enrollment: 'enrolled',
      evacuationStatus: { status: 'awaiting' },
      priorityOverride: { level: 'low' },
    });
  });

  it('is carried out while Flood is Suspended, in events since closed', async () => {
    const leaving = 'นางสมมติ ครบกำหนดช่วงระงับ';
    await moveOut(await someoneFloodKnew(leaving));
    await closeAll();
    expect((await moveTo('suspended')).status).toBe(200);

    await disposeOf(leaving);

    await expectCompleted(leaving);
    expect((await moveTo('activated')).status).toBe(200);
  });

  it.each(['flood_evacuation_status', 'flood_priority_override'])(
    'is the only way a row of %s is deleted',
    async (table) => {
      await someoneFloodKnew(`นางสมมติ ห้ามลบ ${table}`);

      await expect(
        env.DB.prepare(`DELETE FROM ${table} WHERE event_id = ?`).bind(eventId).run(),
      ).rejects.toThrow(/append-only/);
    },
  );
});
