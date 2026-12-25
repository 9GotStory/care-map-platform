import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp, type AppDependencies } from './app';
import { mockAirQualityProvider } from './modules/pm25/air-quality/mock-provider';
import { DECLARED_CRITERIA } from './modules/pm25/criteria/criteria';
import { createPm25Module } from './modules/pm25/manifest';
import { createRegistryModule, registryModule } from './modules/registry/manifest';
import { createScheduledHandler } from './scheduled';
import { seedAccount } from './test/accounts';
import { activateModule, reviewsCitedFor } from './test/modules';
import { clearPm25, closeEpisodes } from './test/pm25';
import { named, registeringAnyway } from './test/registry';

/**
 * PM2.5 follows the registry lifecycle (#52; Spec #3 stories 39 and 84 to 86), through the
 * Worker HTTP API and the scheduler against Local D1. Synthetic Data only (ADR-0018): every
 * name, number and code is made up, in a synthetic district that is not Song (BEH-058).
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const PM25 = `${BASE}/api/modules/pm25`;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000052a1';

type Headers = Record<string, string>;
const as = (subject: string): Headers => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': 's1',
});
const ADMIN = as('pm25-lifecycle-admin');
/** District Health Office Staff, who also coordinates events: they reach everyone, whatever ends. */
const DHO = as('pm25-lifecycle-dho');
const UNIT = as('pm25-lifecycle-unit');
/** The other of the two a Data Disposition takes. */
const APPROVER = as('pm25-lifecycle-approver');

const UNIT_ID = 'SU-T52-A';
const SUBDISTRICT = '995201';
const VILLAGE = '99520101';

/** 10:00 in Thailand. Each test has a day of its own, so that its smoke is new to the system. */
let now = Date.parse('2026-12-24T03:00:00.000Z');
/** The calendar day in Thailand, this many days before now. */
const dayBefore = (days = 0) =>
  new Date(now - days * DAY + 7 * 60 * MINUTE).toISOString().slice(0, 10);

/** One made-up item to screen for, as none is declared until the health officer's (OI-26). */
const SCREENING = {
  version: 'screening-test-only-1',
  approverRole: 'product_owner',
  synthetic: true,
  status: 'approved',
  approvedOn: '2026-12-01',
  items: [{ code: 'item_a', label: 'ข้อทดสอบหนึ่ง' }],
} as const;

/** How many times the provider was asked for readings. */
let retrievals = 0;

/** The PM2.5 Module, with smoke in every subdistrict. */
const pm25Module = createPm25Module(
  () => {
    const mock = mockAirQualityProvider({ now: () => now });
    return {
      ...mock,
      latest: async (codes: readonly string[]) => {
        retrievals += 1;
        return (await mock.latest(codes)).map((result) =>
          'readings' in result
            ? { ...result, readings: result.readings.map((each) => ({ ...each, value: 40 })) }
            : result,
        );
      },
    };
  },
  { ...DECLARED_CRITERIA, warning_sign_screening: [SCREENING] },
);
const dependencies: AppDependencies = {
  now: () => now,
  modules: [registryModule, pm25Module],
};
const square = [[[[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1], [0, 0]]]]; // prettier-ignore
const bindings = {
  ...env,
  GEOGRAPHIC_SCOPE_DISTRICT: '9952',
  SUBDISTRICT_BOUNDARIES: JSON.stringify({ [SUBDISTRICT]: square }),
  SYNTHETIC_CRITERIA: 'on',
} as unknown as Cloudflare.Env;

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

/** Does something that must be taken. */
async function done(url: string, headers: Headers, body: unknown = {}) {
  const response = await post(url, headers, body);
  expect([url, response.status < 300 ? 'taken' : await response.text()]).toEqual([url, 'taken']);
  return response;
}

const change = (handle: string, path: string, headers: Headers, body: unknown = {}) =>
  done(person(handle, path), headers, body);

beforeAll(async () => {
  for (const [userId, subject, roles, permissionSets] of [
    [
      ADMIN_ID,
      'pm25-lifecycle-admin',
      [{ role: 'system_administrator' }],
      ['module_activation_approver', 'audit_viewer'],
    ],
    [
      '0b9f6a2e-0000-4000-8000-0000000052a2',
      'pm25-lifecycle-dho',
      [{ role: 'district_health_office_staff' }],
      ['event_coordinator', 'registry_steward'],
    ],
    [
      '0b9f6a2e-0000-4000-8000-0000000052a3',
      'pm25-lifecycle-unit',
      [{ role: 'service_unit_staff', serviceUnitId: UNIT_ID }],
      [],
    ],
    [
      '0b9f6a2e-0000-4000-8000-0000000052a4',
      'pm25-lifecycle-approver',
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
  for (const { moduleId, processingDeclaration } of [registryModule, pm25Module]) {
    await activateModule(env.DB, moduleId, processingDeclaration.version, ADMIN_ID);
  }
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ทดสอบวงจรฝุ่น' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านวงจรฝุ่น' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_ID, name: 'รพ.สต.ทดสอบฝุ่น', kind: 'health_promoting_hospital' },
    ],
  ] as const) {
    await done(`${REGISTRY}/master-data${path}`, ADMIN, body);
  }
});

/** A PM2.5 Episode proposed on the smoke now and confirmed over the subdistrict. */
async function confirmed(): Promise<string> {
  await tick();
  const { entries } = await (
    await read(`${BASE}/api/open-events`, DHO)
  ).json<{ entries: { key: string }[] }>();
  const key = entries[0]?.key ?? '';
  await done(`${PM25}/episodes/${key}/confirm`, DHO, {
    name: 'ฝุ่นสมมติ',
    subdistrictCodes: [SUBDISTRICT],
  });
  return key;
}

let episodeId: string;

// Each test starts with nobody monitored, in an open episode of its own.
beforeEach(async () => {
  now += DAY;
  await clearPm25(env.DB);
  episodeId = await confirmed();
});

let houses = 0;
/** Registers a Person of the unit who relies on an oxygen cylinder, and gives their handle. */
async function register(fullName: string): Promise<string> {
  houses += 1;
  const response = await registeringAnyway((body) => post(`${REGISTRY}/people`, UNIT, body), {
    ...named(fullName),
    sex: 'female',
    dateOfBirth: { precision: 'year', year: 1946 },
    dwelling: { houseNumber: `52/${houses}`, villageCode: VILLAGE },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 3, carriedOutOn: '2026-12-10' },
  });
  expect(response.status).toBe(201);
  const { handle } = await response.json<{ handle: string }>();
  await change(handle, '/devices', UNIT, {
    device: 'oxygen_cylinder',
    effectiveDate: '2026-12-11',
  });
  return handle;
}

interface Section {
  equipment: { issuing: { dwelling?: { handle: string } }; out: { handle: string }[] };
  eligibility: { reasons?: { handle: string }[] };
  enrollment: { handle: string } | null;
  followUps: { handle: string }[];
  earlier: Record<string, unknown>[];
}

/** The Person's PM2.5 section, as this reader is shown it. */
async function sectionOf(handle: string, headers: Headers = DHO): Promise<Section> {
  const response = await read(`${PM25}/people/${handle}/monitoring`, headers);
  expect(response.status).toBe(200);
  return response.json();
}

async function enroll(handle: string, effectiveDate?: string) {
  const { eligibility } = await sectionOf(handle, UNIT);
  await done(`${PM25}/people/${handle}/monitoring`, UNIT, {
    reason: eligibility.reasons?.[0]?.handle,
    effectiveDate,
  });
}

/** What a follow-up that reached the Person holds, with something of every kind one may hold. */
const REACHED = {
  channel: 'phone',
  result: 'reached',
  advice: ['stay_indoors'],
  measures: ['masks'],
  screening: { version: SCREENING.version, answers: [{ item: 'item_a', answer: 'no' }] },
  referral: { kind: 'other', description: 'คลินิกสมมติ' },
};

/** Records a follow-up of this Person in the open episode. */
const followUp = (handle: string) =>
  done(`${PM25}/episodes/${episodeId}/follow-ups`, UNIT, {
    record: crypto.randomUUID(),
    person: handle,
    ...REACHED,
  });

/** Lends an air purifier to the Dwelling of this Person, who is under Individual Monitoring. */
async function lend(handle: string) {
  const { equipment } = await sectionOf(handle, UNIT);
  await done(`${PM25}/people/${handle}/equipment`, UNIT, {
    record: crypto.randomUUID(),
    kind: 'air_purifier',
    dwelling: equipment.issuing.dwelling?.handle,
  });
}

/** Someone under Individual Monitoring, already followed up once: the unit's handle for them. */
async function monitored(fullName: string): Promise<string> {
  const handle = await register(fullName);
  await enroll(handle);
  await followUp(handle);
  return handle;
}

/** The handle this reader is given for the Person of this name, by search. */
async function handleFor(fullName: string, headers: Headers = DHO): Promise<string> {
  const response = await post(`${REGISTRY}/people/search`, headers, { name: fullName });
  const { people } = await response.json<{ people: { handle: string }[] }>();
  expect(people).toHaveLength(1);
  return people[0]?.handle ?? '';
}

async function confirmDeath(handle: string) {
  const response = await read(person(handle, '/death-consequences'), UNIT);
  const { seen } = await response.json<{ seen: string }>();
  await change(handle, '/death', UNIT, {
    diedOn: dayBefore(1),
    source: 'civil_registration',
    seen,
  });
}

/** Where PM2.5 stands with the command, as the person page tells the office. */
async function pm25Progress(office: string) {
  const { person: page } = await (
    await read(person(office), DHO)
  ).json<{ person: { endingEnrollments: { moduleId: string; state: string }[] } }>();
  return page.endingEnrollments.find(({ moduleId }) => moduleId === 'pm25')?.state;
}

/** What an enrollment the registry ended at this moment says of its end: the fact, and no one's name. */
const endedByRegistry = (endedBecause: string, at: number) => ({
  ended: { effectiveAt: new Date(at).toISOString(), enteredAt: new Date(at).toISOString() },
  endReason: null,
  endedBecause,
});

describe('a confirmed death ends Individual Monitoring (Spec #3 story 85; BEH-015)', () => {
  it('confirms the command, keeps the history, and reopens nothing if the death proves a mistake', async () => {
    const fullName = 'นางสมมติ จบการติดตาม';
    const handle = await monitored(fullName);
    await confirmDeath(handle);
    const office = await handleFor(fullName);

    now += MINUTE;
    const commanded = now;
    await tick();

    expect(await pm25Progress(office)).toBe('confirmed');
    await change(office, '/death-correction', DHO, { reason: 'บันทึกผิดคน' });
    now += MINUTE;
    await tick();
    const { enrollment, earlier, followUps } = await sectionOf(office);
    expect(enrollment).toBeNull();
    expect(earlier).toEqual([expect.objectContaining(endedByRegistry('deceased', commanded))]);
    expect(followUps).toHaveLength(1);
  });
});

describe('equipment still out when someone dies (#50)', () => {
  it('is kept, and the District Health Office records its return', async () => {
    const fullName = 'นางสมมติ เครื่องยังไม่คืน';
    const handle = await monitored(fullName);
    await lend(handle);
    await confirmDeath(handle);
    const office = await handleFor(fullName);
    now += MINUTE;
    await tick();

    const { equipment } = await sectionOf(office);
    expect(equipment).toMatchObject({
      issuing: { open: false, because: 'person_deceased' },
      // Their Residence ended with them, which is no move: it is still at the house it was lent to.
      out: [{ kind: 'air_purifier', atFormerDwelling: false }],
    });
    // No unit answers for them any more, so the unit that lent it no longer reaches the record.
    const unit = await post(`${PM25}/people/${handle}/equipment/return`, UNIT, {
      equipment: equipment.out[0]?.handle,
    });
    expect(unit.status).toBe(404);

    await done(`${PM25}/people/${office}/equipment/return`, DHO, {
      equipment: equipment.out[0]?.handle,
    });
    expect((await sectionOf(office)).equipment).toMatchObject({
      out: [],
      returned: [{ returned: { organization: { kind: 'district_health_office' } } }],
    });
  });
});

describe('a death corrected before its command arrives (BEH-014)', () => {
  it('ends no Individual Monitoring', async () => {
    const fullName = 'นางสมมติ แก้ทันก่อนคำสั่ง';
    const handle = await monitored(fullName);
    await confirmDeath(handle);
    const office = await handleFor(fullName);
    await change(office, '/death-correction', DHO, { reason: 'บันทึกผิดคน' });

    now += MINUTE;
    await tick();

    expect(await pm25Progress(office)).toBe('withdrawn');
    const { enrollment, earlier } = await sectionOf(office);
    expect(enrollment).not.toBeNull();
    expect(earlier).toEqual([]);
  });
});

interface FollowUpList {
  people: { fullName: string }[];
  total: number;
  progress: { inArea: Record<string, number> }[];
}

/** The open episode's follow-up list, as this reader is given it. */
async function listOf(headers: Headers = DHO): Promise<FollowUpList> {
  const response = await read(`${PM25}/episodes/${episodeId}/people`, headers);
  expect(response.status).toBe(200);
  return response.json();
}

/** Who is on the list, how many it says there are, and how many of them were referred. */
async function listed(headers: Headers = DHO) {
  const { people, total, progress } = await listOf(headers);
  return {
    names: people.map(({ fullName }) => fullName),
    total,
    referred: progress.reduce((sum, { inArea }) => sum + (inArea.referral_pending ?? 0), 0),
  };
}

const assessed = (totalScore: number) => ({
  totalScore,
  carriedOutOn: dayBefore(),
  criteriaVersion: 'adl-provisional-1',
  assessor: { kind: 'account' },
  dataSource: 'home_visit',
});

const moveOut = (handle: string, headers: Headers = DHO) =>
  change(handle, '/moved-out', headers, {
    movedOutOn: dayBefore(),
    reason: 'ไปอยู่กับลูกต่างอำเภอ',
  });

const returnToActive = (handle: string, more = {}) =>
  change(handle, '/return-to-active', DHO, {
    returnedOn: dayBefore(),
    reason: 'กลับมาอยู่บ้านเดิม',
    ...more,
  });

/** Confirms an operation as someone who was just shown its consequences. */
async function shownThen(handle: string, path: string) {
  const response = await read(person(handle, `${path}/consequences`), DHO);
  const { seen } = await response.json<{ seen: string }>();
  return change(handle, path, DHO, { reason: 'ข้อมูลสมมติ', seen });
}

/** Each way a registration stops being Active, by the registry's own operation, and its way back. */
const LEAVING = [
  { status: 'moved_out', leave: moveOut, comeBack: returnToActive },
  {
    status: 'inactive',
    leave: async (handle: string) => {
      await change(handle, '/adl-assessments', DHO, assessed(20));
      await change(handle, '/inactive', DHO, {
        inactiveFrom: dayBefore(),
        reason: 'ไม่มีเหตุแล้ว',
      });
    },
    comeBack: (handle: string) => returnToActive(handle, { adl: assessed(3) }),
  },
  {
    status: 'registered_in_error',
    leave: (handle: string) => shownThen(handle, '/registered-in-error'),
    comeBack: (handle: string) => shownThen(handle, '/registered-in-error/reversal'),
  },
] as const;

describe('someone no longer Active is no longer followed (Spec #3 story 39; ADR-0008)', () => {
  it.each(LEAVING)(
    'takes someone $status off the list and its counts at once, then ends their enrollment with that reason',
    async ({ status, leave, comeBack }) => {
      const [leaving, staying] = [`นางสมมติ ออก ${status}`, `นางสมมติ อยู่ ${status}`];
      await monitored(leaving);
      await monitored(staying);
      const office = await handleFor(leaving);
      expect(await listed()).toMatchObject({ total: 2, referred: 2 });

      await leave(office);
      const leftAt = now;

      expect(await listed()).toEqual({ names: [staying], total: 1, referred: 1 });
      now += MINUTE;
      await tick();
      await comeBack(office);
      now += MINUTE;
      await tick();

      // Enrolling again is a decision of its own: coming back reopens nothing.
      expect(await listed()).toEqual({ names: [staying], total: 1, referred: 1 });
      const { enrollment, earlier, followUps } = await sectionOf(office);
      expect(enrollment).toBeNull();
      expect(earlier).toEqual([expect.objectContaining(endedByRegistry(status, leftAt))]);
      expect(followUps).toHaveLength(1);
    },
  );
});

describe('news of a Person that comes twice, together or late (BEH-013)', () => {
  it('ends their enrollment once, however the runs overlap and whatever came first', async () => {
    const fullName = 'นางสมมติ ข่าวซ้อนกัน';
    const handle = await monitored(fullName);
    await moveOut(handle, UNIT);
    now += MINUTE;
    await confirmDeath(handle);
    const office = await handleFor(fullName);

    now += MINUTE;
    await Promise.all([tick(), tick()]);
    now += 60 * MINUTE;
    await tick();

    expect(await pm25Progress(office)).toBe('confirmed');
    const { enrollment, earlier } = await sectionOf(office);
    expect(enrollment).toBeNull();
    // They had left before they died, so it ended for that.
    expect(earlier).toEqual([expect.objectContaining({ endedBecause: 'moved_out' })]);
  });

  it('ends no enrollment entered since they returned, though dated to before they left', async () => {
    const fullName = 'นางสมมติ ข่าวมาช้า';
    const handle = await register(fullName);
    const office = await handleFor(fullName);
    await moveOut(office);
    now += MINUTE;
    await returnToActive(office);
    now += MINUTE;
    await enroll(handle, dayBefore(1));

    // Both changes of status arrive only now.
    now += MINUTE;
    await tick();

    expect(await sectionOf(handle, UNIT)).toMatchObject({
      enrollment: { started: { enteredAt: new Date(now - MINUTE).toISOString() } },
      earlier: [],
    });
  });

  it('keeps the end someone recorded by hand before the news came', async () => {
    const fullName = 'นางสมมติ ยุติเองก่อน';
    const handle = await monitored(fullName);
    await moveOut(handle, UNIT);
    const { enrollment } = await sectionOf(handle, UNIT);
    await done(`${PM25}/people/${handle}/monitoring/end`, UNIT, {
      enrollment: enrollment?.handle,
      reason: 'ย้ายไปอยู่กับลูก (สมมติ)',
    });

    now += MINUTE;
    await tick();

    expect((await sectionOf(handle, UNIT)).earlier).toEqual([
      expect.objectContaining({ endReason: 'ย้ายไปอยู่กับลูก (สมมติ)', endedBecause: null }),
    ]);
  });
});

/** An approved change of PM2.5's Module Activation Status. */
const moveTo = (status: 'suspended' | 'activated') =>
  done(`${BASE}/api/module-activation/pm25`, ADMIN, {
    status,
    processingDeclarationVersion: pm25Module.processingDeclaration.version,
    ...reviewsCitedFor(status),
    reason: 'ทดสอบ (ข้อมูลสมมติ)',
  });

describe('while PM2.5 is Suspended (Spec #3 story 84; BEH-009)', () => {
  it('serves no screen and retrieves no reading, but still ends the enrollment of someone who died', async () => {
    const fullName = 'นางสมมติ เสียชีวิตช่วงระงับ';
    const handle = await monitored(fullName);
    await moveTo('suspended');
    const retrieved = retrievals;

    for (const path of [
      '/watch',
      `/episodes/${episodeId}/people`,
      `/people/${handle}/monitoring`,
    ]) {
      const response = await read(`${PM25}${path}`, DHO);
      expect([response.status, await response.json()]).toMatchObject([
        403,
        { error: { code: 'MODULE_NOT_ACTIVATED' } },
      ]);
    }
    await confirmDeath(handle);
    const office = await handleFor(fullName);
    // Long enough for the next readings to be due.
    now += 6 * 60 * MINUTE;
    const commanded = now;
    await tick();

    expect(retrievals).toBe(retrieved);
    expect(await pm25Progress(office)).toBe('confirmed');
    await moveTo('activated');
    expect((await sectionOf(office)).earlier).toEqual([
      expect.objectContaining(endedByRegistry('deceased', commanded)),
    ]);
    // The same moment does bring readings once it is Activated.
    await tick();
    expect(retrievals).toBe(retrieved + 1);
  });

  it('ends the enrollment of someone who moved out meanwhile once it is Activated again, as they left', async () => {
    const fullName = 'นางสมมติ ย้ายออกช่วงระงับ';
    const handle = await monitored(fullName);
    await moveTo('suspended');
    await moveOut(handle, UNIT);
    const leftAt = now;
    now += MINUTE;
    await tick();

    await moveTo('activated');
    now += MINUTE;
    await tick();

    expect((await sectionOf(await handleFor(fullName))).earlier).toEqual([
      expect.objectContaining(endedByRegistry('moved_out', leftAt)),
    ]);
  });
});

describe('the Data Disposition of a Person (Spec #3 story 84; BEH-016)', () => {
  /** The registry under a made-up policy, for none exists until OI-12, and PM2.5 as it is. */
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
      pm25Module,
    ],
  };
  const DISPOSITIONS = `${REGISTRY}/dispositions`;

  async function dispositions(headers = DHO) {
    const response = await read(DISPOSITIONS, headers, disposing);
    expect(response.status).toBe(200);
    return response.json<Record<'due' | 'underway', { handle: string; fullName: string }[]>>();
  }

  /** What this account is shown of the due Person, and their decision on it. */
  async function decide(fullName: string, step: 'review' | 'approval', headers: Headers) {
    const { due } = await dispositions(headers);
    const url = `${DISPOSITIONS}/people/${due.find((one) => one.fullName === fullName)?.handle}`;
    const shown = await (
      await read(url, headers, disposing)
    ).json<{ modules: { moduleId: string; holds: string }[]; seen: string }>();
    const response = await post(`${url}/${step}`, headers, { seen: shown.seen }, disposing);
    expect(response.status).toBe(201);
    return shown;
  }

  /** Someone with a row of every kind in PM2.5: the referral's outcome, a correction and equipment too. */
  async function someonePm25Knew(fullName: string) {
    const handle = await monitored(fullName);
    await lend(handle);
    const referred = async () => (await sectionOf(handle, UNIT)).followUps[0]?.handle;
    await done(`${PM25}/referral-outcomes`, UNIT, {
      referral: await referred(),
      outcome: 'attended',
    });
    await done(`${PM25}/follow-up-corrections`, UNIT, {
      correction: crypto.randomUUID(),
      record: await referred(),
      reason: 'ข้อมูลสมมติ',
      ...REACHED,
      channel: 'home_visit',
    });
    return handle;
  }

  async function disposeOf(fullName: string) {
    now += 31 * DAY;
    const shown = await decide(fullName, 'review', DHO);
    expect(shown.modules).toEqual([{ moduleId: 'pm25', holds: 'yes' }]);
    await decide(fullName, 'approval', APPROVER);
    now += MINUTE;
    await Promise.all([tick(disposing), tick(disposing)]);
  }

  /** The registry completes a disposition only once PM2.5 is seen to hold nothing about them (#25). */
  async function expectCompleted(fullName: string) {
    const { due, underway } = await dispositions();
    expect([...due, ...underway].map((one) => one.fullName)).not.toContain(fullName);
    const response = await post(`${REGISTRY}/people/search`, DHO, { name: fullName });
    expect(await response.json()).toMatchObject({ people: [] });
  }

  it('deletes everything PM2.5 holds about them, and nothing of anyone else', async () => {
    const [leaving, staying] = ['นางสมมติ ครบกำหนดลบ', 'นางสมมติ ยังติดตามอยู่'];
    await moveOut(await someonePm25Knew(leaving), UNIT);
    await someonePm25Knew(staying);

    await disposeOf(leaving);

    await expectCompleted(leaving);
    expect(await sectionOf(await handleFor(staying))).toMatchObject({
      enrollment: { criteria: { version: 'enrollment-synthetic-1' } },
      equipment: { out: [{ kind: 'air_purifier' }] },
      followUps: [
        {
          channel: 'home_visit',
          advice: ['stay_indoors'],
          measures: ['masks'],
          screening: { answers: [{ item: 'item_a', answer: 'no' }] },
          referral: { outcome: { outcome: 'attended' } },
          corrections: [{ replaced: { channel: 'phone' } }],
        },
      ],
    });
  });

  it('is carried out while PM2.5 is Suspended, in episodes since closed', async () => {
    const leaving = 'นางสมมติ ครบกำหนดช่วงระงับ';
    await moveOut(await someonePm25Knew(leaving), UNIT);
    await closeEpisodes(env.DB);
    await moveTo('suspended');

    await disposeOf(leaving);

    await expectCompleted(leaving);
    await moveTo('activated');
  });
});

describe('a System Administrator (Spec #3 story 86; BEH-004)', () => {
  it('is refused every path of follow-up data, and is given no PM2.5 section of a Person', async () => {
    const handle = await monitored('นางสมมติ ผู้ดูแลดูไม่ได้');
    const followed = (await sectionOf(handle, UNIT)).followUps[0]?.handle;
    const monitoring = `${PM25}/people/${handle}/monitoring`;

    const responses = [
      await read(monitoring, ADMIN),
      await post(monitoring, ADMIN, { reason: 'x' }),
      await post(`${monitoring}/end`, ADMIN, { enrollment: 'x', reason: 'ทดสอบ' }),
      await post(`${PM25}/people/${handle}/equipment`, ADMIN, {
        record: crypto.randomUUID(),
        kind: 'air_purifier',
        dwelling: 'x',
      }),
      await post(`${PM25}/people/${handle}/equipment/return`, ADMIN, { equipment: 'x' }),
      await read(`${PM25}/episodes/${episodeId}/people`, ADMIN),
      await read(`${PM25}/follow-up-options`, ADMIN),
      await post(`${PM25}/episodes/${episodeId}/follow-ups`, ADMIN, {
        record: crypto.randomUUID(),
        person: handle,
        ...REACHED,
      }),
      await post(`${PM25}/referral-outcomes`, ADMIN, { referral: followed, outcome: 'attended' }),
      await post(`${PM25}/follow-up-corrections`, ADMIN, {
        correction: crypto.randomUUID(),
        record: followed,
        reason: 'ทดสอบ',
        ...REACHED,
      }),
    ];

    for (const response of responses) {
      expect([response.status, await response.json()]).toMatchObject([
        403,
        { error: { code: 'FORBIDDEN' } },
      ]);
    }
  });
});
