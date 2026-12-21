import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ModuleActivationStatus } from '@shared/schemas/modules';
import { createApp, type AppDependencies } from './app';
import { mockAirQualityProvider } from './modules/pm25/air-quality/mock-provider';
import { DECLARED_CRITERIA, type DeclaredCriteria } from './modules/pm25/criteria/criteria';
import { SYNTHETIC_ENROLLMENT_CRITERIA_1 } from './modules/pm25/criteria/synthetic-enrollment-criteria';
import { createPm25Module } from './modules/pm25/manifest';
import { registryModule } from './modules/registry/manifest';
import { createScheduledHandler } from './scheduled';
import { seedAccount } from './test/accounts';
import {
  recordMembership,
  recordStatus,
  registeringAnyway,
  startDisposition,
} from './test/registry';

/**
 * Individual Monitoring: enrolling a Person and ending it (#44; Spec #3 stories 56–62),
 * through the Worker HTTP API against Local D1. Synthetic Data only (ADR-0018): every name
 * and code is made up, in a synthetic district that is not Song (BEH-058), under the
 * synthetic Enrollment Criteria, which accept three breathing devices and nothing else.
 */

const BASE = 'https://caremap.test';
const REGISTRY = '/modules/registry';

/** 10:00 in Thailand. */
const NOW = Date.parse('2026-12-16T03:00:00.000Z');
const DAY = 24 * 3_600_000;

type Headers = Record<string, string>;
const as = (subject: string) => ({ 'X-Test-Identity': `test|${subject}`, 'X-Test-Session': 's1' });
const DHO = as('monitoring-dho');
const COORDINATOR = as('monitoring-coordinator');
const UNIT_A = as('monitoring-unit-a');
const UNIT_B = as('monitoring-unit-b');
const ADMIN = as('monitoring-admin');

const UNIT_A_ID = 'SU-T44-A';
const UNIT_B_ID = 'SU-T44-B';
const UNIT_A_NAME = 'รพ.สต.ทดสอบลมเอ';

const SUBDISTRICT = '994401';
const VILLAGE = '99440101';

interface Scene {
  now?: number;
  /** Whether synthetic criteria are in force here. */
  synthetic?: 'on' | 'off';
  declared?: DeclaredCriteria;
  pm25?: ModuleActivationStatus;
  /** What the 1-hour reading is, everywhere. */
  air?: number;
  extra?: AppDependencies;
}

const square = [[[[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1], [0, 0]]]]; // prettier-ignore

/** Care Map as this scene has it. */
function careMap({
  now = NOW,
  synthetic = 'on',
  declared = DECLARED_CRITERIA,
  pm25 = 'activated',
  air = 10,
  extra,
}: Scene = {}) {
  const deployment = {
    ...env,
    GEOGRAPHIC_SCOPE_DISTRICT: '9944',
    SUBDISTRICT_BOUNDARIES: JSON.stringify({ [SUBDISTRICT]: square }),
    SYNTHETIC_CRITERIA: synthetic,
  } as unknown as Cloudflare.Env;
  const provider = () => {
    const mock = mockAirQualityProvider({ now: () => now });
    return {
      ...mock,
      latest: async (codes: readonly string[]) =>
        (await mock.latest(codes)).map((result) =>
          'readings' in result
            ? { ...result, readings: result.readings.map((each) => ({ ...each, value: air })) }
            : result,
        ),
    };
  };
  const dependencies: AppDependencies = {
    modules: [registryModule, createPm25Module(provider, declared)],
    moduleStatuses: {
      read: async () =>
        new Map<string, ModuleActivationStatus>([
          ['registry', 'activated'],
          ['pm25', pm25],
        ]),
    },
    now: () => now,
    ...extra,
  };
  const get = (path: string, headers: Headers) =>
    createApp(dependencies).request(`${BASE}/api${path}`, { headers }, deployment);
  const send = (path: string, headers: Headers, body: unknown) =>
    createApp(dependencies).request(
      `${BASE}/api${path}`,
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
      deployment,
    );
  const monitoring = (handle: string) => `/modules/pm25/people/${handle}/monitoring`;
  return {
    get,
    send,
    tick: () =>
      createScheduledHandler(dependencies)(
        createScheduledController(),
        deployment,
        createExecutionContext(),
      ),
    read: (handle: string, headers: Headers = UNIT_A) => get(monitoring(handle), headers),
    section: async (handle: string, headers: Headers = UNIT_A) => {
      const response = await get(monitoring(handle), headers);
      expect(response.status).toBe(200);
      return response.json<Section>();
    },
    enroll: (handle: string, body: unknown, headers: Headers = UNIT_A) =>
      send(monitoring(handle), headers, body),
    /** Ends the enrolment the section shows now, unless the body names another. */
    end: async (handle: string, body: object, headers: Headers = UNIT_A) =>
      send(`${monitoring(handle)}/end`, headers, {
        enrollment: await currentEnrollment(handle, headers),
        ...body,
      }),
  };
}

/** The enrolment a page opened now would end; made up where there is none to see. */
async function currentEnrollment(handle: string, headers: Headers): Promise<string> {
  const response = await careMap().read(handle, headers);
  if (response.status !== 200) return 'made-up';
  return (await response.json<Section>()).enrollment?.handle ?? 'made-up';
}

interface Section {
  approvedCriteria: Record<string, string | null>;
  criteria: { version: string; synthetic: boolean; statement: string } | null;
  eligibility: { state: string; reasons?: { handle: string; device: string; since: string }[] };
  enrolling: { open: boolean; because?: string };
  enrollment: ({ handle: string } & Record<string, unknown>) | null;
  earlier: Record<string, unknown>[];
}

beforeAll(async () => {
  for (const [index, subject, role, unit, permissionSets] of [
    [1, 'monitoring-dho', 'district_health_office_staff', undefined, []],
    [2, 'monitoring-coordinator', 'district_health_office_staff', undefined, ['event_coordinator']],
    [3, 'monitoring-unit-a', 'service_unit_staff', UNIT_A_ID, []],
    [4, 'monitoring-unit-b', 'service_unit_staff', UNIT_B_ID, []],
    [5, 'monitoring-admin', 'system_administrator', undefined, ['audit_viewer']],
  ] as const) {
    await seedAccount(env.DB, {
      userId: `0b9f6a2e-0000-4000-8000-0000000044a${index}`,
      displayName: `ผู้ใช้สมมติ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [{ role, ...(unit === undefined ? {} : { serviceUnitId: unit }) }],
      permissionSets: [...permissionSets],
    });
  }
  const { send } = careMap();
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ทดสอบลม' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านลมหนึ่ง' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_A_ID, name: UNIT_A_NAME, kind: 'health_promoting_hospital' },
    ],
    [
      '/service-units',
      { serviceUnitId: UNIT_B_ID, name: 'รพ.สต.ทดสอบลมบี', kind: 'health_promoting_hospital' },
    ],
  ] as const) {
    expect((await send(`${REGISTRY}/master-data${path}`, ADMIN, body)).status).toBe(201);
  }
});

let houses = 0;
/** Registers a bed-bound Person aged 82, relying on these devices, and gives their handle. */
async function register(
  fullName: string,
  devices: readonly string[] = ['oxygen_cylinder'],
  { headers = UNIT_A, ...over }: { headers?: Headers } & Record<string, unknown> = {},
): Promise<string> {
  houses += 1;
  const { send } = careMap();
  const response = await registeringAnyway((body) => send(`${REGISTRY}/people`, headers, body), {
    fullName,
    sex: 'female',
    dateOfBirth: { precision: 'date', date: '1944-12-01' },
    dwelling: { houseNumber: String(houses), villageCode: VILLAGE },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 3, carriedOutOn: '2026-12-01' },
    ...over,
  });
  expect(response.status).toBe(201);
  const { handle } = await response.json<{ handle: string }>();
  for (const device of devices) {
    const added = await send(`${REGISTRY}/people/${handle}/devices`, headers, {
      device,
      effectiveDate: '2026-12-01',
    });
    expect(added.status).toBe(201);
  }
  return handle;
}

/** The first reason the criteria accept for this Person, as the section offers it. */
async function reasonFor(handle: string, headers: Headers = UNIT_A): Promise<string> {
  const { eligibility } = await careMap().section(handle, headers);
  const reason = eligibility.reasons?.[0];
  if (!reason) throw new Error('No accepted reason');
  return reason.handle;
}

describe('enrolling a Person in Individual Monitoring (Spec #3 stories 56, 59 and 61)', () => {
  it('cites a device the criteria accept, and shows on the section from then on', async () => {
    const handle = await register('นางสมมติ เริ่มติดตาม');
    const before = await careMap().section(handle);
    expect(before).toMatchObject({
      criteria: { version: 'enrollment-synthetic-1', synthetic: true },
      eligibility: {
        state: 'eligible',
        reasons: [{ device: 'oxygen_cylinder', since: '2026-11-30T17:00:00.000Z' }],
      },
      enrolling: { open: true },
      enrollment: null,
      earlier: [],
    });

    const response = await careMap().enroll(handle, {
      reason: before.eligibility.reasons?.[0]?.handle,
      effectiveDate: '2026-12-10',
    });

    expect(response.status).toBe(201);
    const after = await careMap().section(handle);
    expect(after.enrollment).toEqual({
      handle: expect.any(String) as string,
      criteria: { version: 'enrollment-synthetic-1', synthetic: true },
      reason: { device: 'oxygen_cylinder', since: '2026-11-30T17:00:00.000Z', until: null },
      started: {
        effectiveAt: '2026-12-09T17:00:00.000Z',
        enteredAt: '2026-12-16T03:00:00.000Z',
        by: 'ผู้ใช้สมมติ monitoring-unit-a',
        organization: { kind: 'unit', name: UNIT_A_NAME },
      },
    });
    expect(after.eligibility.state).toBe('eligible');
  });
});

const codeOf = async (response: Response) =>
  (await response.json<{ error: { code: string } }>()).error.code;

/** What the Audit Log holds of a Monitoring action that was refused for this reason. */
async function refusalsOf(action: string, reason: string) {
  const response = await careMap().send('/audit/search', ADMIN, {
    filters: { moduleId: 'pm25', action, outcome: 'refused' },
  });
  expect(response.status).toBe(200);
  const { entries } = await response.json<{ entries: { reason: string }[] }>();
  return entries.filter((entry) => entry.reason === reason).length;
}

describe('when nobody can be enrolled, and why (Spec #3 stories 57, 58 and 59)', () => {
  it.each<[string, Scene]>([
    ['synthetic criteria are not in force', { synthetic: 'off' }],
    [
      'the only criteria are a draft',
      {
        declared: {
          ...DECLARED_CRITERIA,
          enrollment: [{ ...SYNTHETIC_ENROLLMENT_CRITERIA_1, status: 'draft', approvedOn: null }],
        },
      },
    ],
  ])('says there are no approved criteria, and refuses, when %s', async (_when, scene) => {
    const handle = await register('นางสมมติ ยังไม่มีเกณฑ์');
    const reason = await reasonFor(handle);

    expect(await careMap(scene).section(handle)).toMatchObject({
      approvedCriteria: { enrollment: null },
      criteria: null,
      // Not "not eligible": nothing says whether they are.
      eligibility: { state: 'no_approved_criteria' },
      enrolling: { open: false, because: 'no_approved_criteria' },
      enrollment: null,
    });
    const response = await careMap(scene).enroll(handle, { reason });

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('NO_APPROVED_CRITERIA');
    expect((await careMap().section(handle)).enrollment).toBeNull();
  });

  it('finds someone of 82 who is bed-bound not eligible: neither is a reason the criteria accept (BEH-043)', async () => {
    const handle = await register('นางสมมติ อายุอย่างเดียว', []);

    expect(await careMap().section(handle)).toMatchObject({
      eligibility: { state: 'not_eligible' },
      enrolling: { open: false, because: 'not_eligible' },
    });
    for (const reason of ['age', 'pregnancy', 'bed_bound']) {
      const response = await careMap().enroll(handle, { reason });
      expect(response.status).toBe(422);
      expect(await codeOf(response)).toBe('REASON_NOT_ACCEPTED');
    }
    expect((await careMap().section(handle)).enrollment).toBeNull();
  });

  it('refuses a device the criteria do not accept, and one no longer relied on', async () => {
    const handle = await register('นางสมมติ อุปกรณ์ไม่เข้าเกณฑ์', ['air_mattress', 'home_ventilator']);
    const { get, send, enroll, section } = careMap();
    const page = await get(`${REGISTRY}/people/${handle}`, UNIT_A);
    const { person } = await page.json<{
      person: { devices: { entries: { handle: string; device: string }[] } };
    }>();
    const entry = (device: string) =>
      person.devices.entries.find((each) => each.device === device)?.handle ?? '';
    const ended = await send(
      `${REGISTRY}/people/${handle}/devices/${entry('home_ventilator')}/end`,
      UNIT_A,
      { effectiveDate: '2026-12-12' },
    );
    expect(ended.status).toBe(200);

    expect((await section(handle)).eligibility).toEqual({ state: 'not_eligible' });
    for (const device of ['air_mattress', 'home_ventilator']) {
      const response = await enroll(handle, { reason: entry(device) });
      expect(response.status).toBe(422);
      expect(await codeOf(response)).toBe('REASON_NOT_ACCEPTED');
    }
  });

  it("refuses another Person's device as the reason", async () => {
    const reason = await reasonFor(await register('นางสมมติ เจ้าของถัง'));
    const handle = await register('นางสมมติ ขอยืมเหตุผล');
    const response = await careMap().enroll(handle, { reason });
    expect(response.status).toBe(422);
    expect(await codeOf(response)).toBe('REASON_NOT_ACCEPTED');
  });

  it.each([
    ['moved out', { kind: 'registration', status: 'moved_out' }, 'person_not_active'],
    ['is inactive', { kind: 'registration', status: 'inactive' }, 'person_not_active'],
    [
      'was registered in error',
      { kind: 'registration', status: 'registered_in_error' },
      'person_not_active',
    ],
    ['has died', { kind: 'vital', status: 'deceased' }, 'person_deceased'],
  ] as const)('refuses a Person who %s', async (_who, change, because) => {
    const fullName = `นางสมมติ สถานะ ${change.status}`;
    const handle = await register(fullName);
    const reason = await reasonFor(handle);
    await recordStatus(env.DB, fullName, change);

    expect((await careMap().section(handle)).enrolling).toEqual({ open: false, because });
    const response = await careMap().enroll(handle, { reason });

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe(because.toUpperCase());
  });

  it('enrols a Person once at a time, whatever two requests do at once', async () => {
    const handle = await register('นางสมมติ ติดตามซ้ำ');
    const reason = await reasonFor(handle);
    const before = await refusalsOf('monitoring.enroll', 'ALREADY_ENROLLED');

    const answers = await Promise.all([1, 2].map(() => careMap().enroll(handle, { reason })));

    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect((await careMap().section(handle)).enrolling).toEqual({
      open: false,
      because: 'already_enrolled',
    });
    const again = await careMap().enroll(handle, { reason });
    expect(again.status).toBe(409);
    expect(await codeOf(again)).toBe('ALREADY_ENROLLED');
    expect(await refusalsOf('monitoring.enroll', 'ALREADY_ENROLLED')).toBe(before + 2);
    expect((await careMap().section(handle)).earlier).toEqual([]);
  });

  it('never begins before the cited device was relied on', async () => {
    const handle = await register('นางสมมติ ก่อนมีเหตุผล');
    const reason = await reasonFor(handle);
    const before = await careMap().enroll(handle, { reason, effectiveDate: '2026-11-30' });
    expect(before.status).toBe(422);
    expect(await codeOf(before)).toBe('BEFORE_REASON');

    const sameDay = await careMap().enroll(handle, { reason, effectiveDate: '2026-12-01' });
    expect(sameDay.status).toBe(201);
  });

  it('refuses a day after today, and takes today', async () => {
    const handle = await register('นางสมมติ วันหน้า');
    const reason = await reasonFor(handle);
    const tomorrow = await careMap().enroll(handle, { reason, effectiveDate: '2026-12-17' });
    expect(tomorrow.status).toBe(422);
    expect(await codeOf(tomorrow)).toBe('FUTURE_DATE');

    expect((await careMap().enroll(handle, { reason })).status).toBe(201);
    expect((await careMap().section(handle)).enrollment).toMatchObject({
      started: { effectiveAt: '2026-12-16T03:00:00.000Z' },
    });
  });
});

/** A Person enrolled since 10 December, and their handle. */
async function enrolled(fullName: string, headers: Headers = UNIT_A) {
  const handle = await register(fullName, ['oxygen_cylinder'], { headers });
  const reason = await reasonFor(handle, headers);
  const response = await careMap().enroll(handle, { reason, effectiveDate: '2026-12-10' }, headers);
  expect(response.status).toBe(201);
  return { handle, reason };
}

describe('ending an enrolment (Spec #3 story 60)', () => {
  it('takes a reason and a day, and keeps the enrolment in the history', async () => {
    const { handle } = await enrolled('นางสมมติ ยุติติดตาม');
    const { enrollment } = await careMap().section(handle);
    const kept = Object.fromEntries(
      Object.entries(enrollment ?? {}).filter(([key]) => key !== 'handle'),
    );

    const response = await careMap().end(handle, {
      reason: '  ไม่ต้องใช้ออกซิเจนแล้ว (สมมติ) ',
      effectiveDate: '2026-12-15',
    });

    expect(response.status).toBe(200);
    expect(await careMap().section(handle)).toMatchObject({
      enrollment: null,
      enrolling: { open: true },
      earlier: [
        {
          ...kept,
          endReason: 'ไม่ต้องใช้ออกซิเจนแล้ว (สมมติ)',
          ended: {
            effectiveAt: '2026-12-14T17:00:00.000Z',
            enteredAt: '2026-12-16T03:00:00.000Z',
            by: 'ผู้ใช้สมมติ monitoring-unit-a',
            organization: { kind: 'unit', name: UNIT_A_NAME },
          },
        },
      ],
    });
  });

  it('never ends before it began, on the same day included', async () => {
    const handle = await register('นางสมมติ เริ่มวันนี้จบวันนี้');
    const reason = await reasonFor(handle);
    expect((await careMap().enroll(handle, { reason })).status).toBe(201);
    // Dated by the day alone, the end would be midnight, ten hours before the start.
    const later = careMap({ now: NOW + DAY });
    const response = await later.end(handle, { reason: 'ทดสอบ', effectiveDate: '2026-12-16' });
    expect(response.status).toBe(200);
    expect((await later.section(handle)).earlier).toMatchObject([
      { ended: { effectiveAt: '2026-12-16T03:00:00.000Z' } },
    ]);
  });

  it.each([
    ['no reason', {}, 400, 'VALIDATION_ERROR'],
    ['a blank reason', { reason: '   ' }, 400, 'VALIDATION_ERROR'],
    ['a day after today', { reason: 'x', effectiveDate: '2026-12-17' }, 422, 'FUTURE_DATE'],
    ['a day before it began', { reason: 'x', effectiveDate: '2026-12-09' }, 422, 'BEFORE_START'],
  ] as const)('refuses %s, and the Person stays enrolled', async (what, body, status, code) => {
    const { handle } = await enrolled(`นางสมมติ ยุติไม่ได้ ${what}`);
    const response = await careMap().end(handle, body);
    expect(response.status).toBe(status);
    expect(await codeOf(response)).toBe(code);
    expect((await careMap().section(handle)).enrollment).not.toBeNull();
  });

  it('neither begins nor ends once the Data Disposition of the Person started (BEH-016)', async () => {
    const [monitored, other] = ['นางสมมติ กำลังกำจัดหนึ่ง', 'นางสมมติ กำลังกำจัดสอง'] as const;
    const { handle } = await enrolled(monitored);
    const otherHandle = await register(other, ['oxygen_cylinder']);
    const reason = await reasonFor(otherHandle);
    await startDisposition(env.DB, monitored);
    await startDisposition(env.DB, other);

    const responses = [
      await careMap().end(handle, { reason: 'สายไป' }),
      await careMap().enroll(otherHandle, { reason }),
    ];

    for (const response of responses) {
      expect(response.status).toBe(409);
      expect(await codeOf(response)).toBe('DISPOSITION_STARTED');
    }
    expect((await careMap().section(handle)).enrollment).not.toBeNull();
    expect((await careMap().section(otherHandle)).enrollment).toBeNull();
  });

  it('ends only the enrolment the page showed, never a later one', async () => {
    const { handle, reason } = await enrolled('นางสมมติ หน้าเปิดค้าง');
    const stale = (await careMap().section(handle)).enrollment?.handle;
    // Meanwhile a colleague ends it, and enrols the Person again.
    expect((await careMap().end(handle, { reason: 'เพื่อนร่วมงานยุติ' })).status).toBe(200);
    expect((await careMap().enroll(handle, { reason })).status).toBe(201);

    const response = await careMap().end(handle, { enrollment: stale, reason: 'หน้าเก่า' });

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('ALREADY_ENDED');
    expect(await careMap().section(handle)).toMatchObject({
      enrollment: { reason: { device: 'oxygen_cylinder' } },
      earlier: [{ endReason: 'เพื่อนร่วมงานยุติ' }],
    });
  });

  it('refuses a Person who is not enrolled, and ends an enrolment once when two ask at once', async () => {
    const idle = await register('นางสมมติ ไม่ได้ติดตาม');
    const refused = await careMap().end(idle, { reason: 'ทดสอบ' });
    expect(refused.status).toBe(404);
    expect(await codeOf(refused)).toBe('ENROLLMENT_NOT_FOUND');

    const { handle } = await enrolled('นางสมมติ ยุติพร้อมกัน');
    const answers = await Promise.all([1, 2].map(() => careMap().end(handle, { reason: 'ทดสอบ' })));
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect((await careMap().section(handle)).earlier).toHaveLength(1);
  });

  it('leaves the Person to be enrolled again, deliberately, and never over the earlier days', async () => {
    const { handle, reason } = await enrolled('นางสมมติ ติดตามรอบสอง');
    const ended = await careMap().end(handle, { reason: 'ทดสอบ', effectiveDate: '2026-12-14' });
    expect(ended.status).toBe(200);

    const overlapping = await careMap().enroll(handle, { reason, effectiveDate: '2026-12-13' });
    expect(overlapping.status).toBe(422);
    expect(await codeOf(overlapping)).toBe('BEFORE_LAST_END');

    const again = await careMap().enroll(handle, { reason, effectiveDate: '2026-12-14' });
    expect(again.status).toBe(201);
    expect(await careMap().section(handle)).toMatchObject({
      enrollment: { started: { effectiveAt: '2026-12-13T17:00:00.000Z' } },
      earlier: [{ started: { effectiveAt: '2026-12-09T17:00:00.000Z' } }],
    });
  });

  it('can be done when no criteria are in force any more, and once the Person has moved out', async () => {
    const fullName = 'นางสมมติ ยุติหลังย้ายออก';
    const { handle } = await enrolled(fullName);
    await recordStatus(env.DB, fullName, { kind: 'registration', status: 'moved_out' });
    const later = careMap({ synthetic: 'off' });
    // Enrolled under criteria that no longer stand, and said so by their version.
    expect((await later.section(handle)).enrollment).toMatchObject({
      criteria: { version: 'enrollment-synthetic-1', synthetic: true },
    });
    expect((await later.end(handle, { reason: 'ย้ายออก (สมมติ)' })).status).toBe(200);
    expect((await later.section(handle)).enrollment).toBeNull();
  });
});

describe('who may see, enrol and end (ADR-0009; holders provisional until OI-52)', () => {
  it("keeps a unit to its own people, and answers another's as no Person at all", async () => {
    const { handle } = await enrolled('นางสมมติ ของหน่วยเอ');
    // A handle is bound to who holds it, so unit B is given its own for the same Person, as
    // if they had been moved from unit B since its page was opened.
    const moving = await register('นางสมมติ ย้ายหน่วย', ['oxygen_cylinder'], { headers: UNIT_B });
    const reason = await reasonFor(moving, UNIT_B);
    await env.DB.prepare(
      `INSERT INTO registry_care_responsibility_version (person_id, version,
         primary_service_unit_id, effective_from, recorded_at, recorded_by, source)
       SELECT person_id, 2, ?, '2026-12-16T00:00:00.000Z', '2026-12-16T00:00:00.000Z', 'test', 'test'
         FROM registry_person_identity_version WHERE full_name = ? AND version = 1`,
    )
      .bind(UNIT_A_ID, 'นางสมมติ ย้ายหน่วย')
      .run();

    for (const response of [
      await careMap().read(moving, UNIT_B),
      await careMap().enroll(moving, { reason }, UNIT_B),
      await careMap().end(moving, { reason: 'ทดสอบ' }, UNIT_B),
      await careMap().read(handle, UNIT_B),
      await careMap().read('made-up', UNIT_A),
    ]) {
      expect(response.status).toBe(404);
      expect(await codeOf(response)).toBe('PERSON_NOT_FOUND');
    }
  });

  it('lets District Health Office Staff enrol anyone, Unassigned included, and records it as theirs', async () => {
    const handle = await register('นางสมมติ ไม่มีหน่วย', ['home_ventilator'], {
      headers: DHO,
      responsibleUnit: { kind: 'unassigned' },
    });
    const reason = await reasonFor(handle, DHO);
    expect((await careMap().enroll(handle, { reason }, DHO)).status).toBe(201);
    expect((await careMap().section(handle, DHO)).enrollment).toMatchObject({
      reason: { device: 'home_ventilator' },
      started: {
        by: 'ผู้ใช้สมมติ monitoring-dho',
        organization: { kind: 'district_health_office' },
      },
    });
  });

  it('refuses a System Administrator every path, and records it', async () => {
    const { handle, reason } = await enrolled('นางสมมติ ผู้ดูแลระบบ');
    for (const [action, request] of [
      ['monitoring.view', () => careMap().read(handle, ADMIN)],
      ['monitoring.enroll', () => careMap().enroll(handle, { reason }, ADMIN)],
      ['monitoring.end', () => careMap().end(handle, { reason: 'ทดสอบ' }, ADMIN)],
    ] as const) {
      const before = await refusalsOf(action, 'FORBIDDEN');
      expect((await request()).status).toBe(403);
      expect(await refusalsOf(action, 'FORBIDDEN')).toBe(before + 1);
    }
  });

  it.each(['not_activated', 'suspended'] as const)(
    'refuses every path while the Module is %s',
    async (pm25) => {
      const { handle, reason } = await enrolled(`นางสมมติ โมดูล ${pm25}`);
      const off = careMap({ pm25 });
      for (const response of [
        await off.read(handle),
        await off.enroll(handle, { reason }),
        await off.end(handle, { reason: 'ทดสอบ' }),
      ]) {
        expect(response.status).toBe(403);
        expect(await codeOf(response)).toBe('MODULE_NOT_ACTIVATED');
      }
    },
  );
});

describe('what is recorded (BEH-047, BEH-048, BEH-050)', () => {
  it('records each view, enrolment and end, with no reason, device or name', async () => {
    const fullName = 'นางสมมติ บันทึกตรวจสอบ';
    const { handle } = await enrolled(fullName);
    expect((await careMap().end(handle, { reason: 'เหตุผลลับสมมติ' })).status).toBe(200);

    for (const action of ['monitoring.view', 'monitoring.enroll', 'monitoring.end']) {
      const response = await careMap().send('/audit/search', ADMIN, {
        filters: { moduleId: 'pm25', action, outcome: 'granted' },
      });
      const { entries } = await response.json<{ entries: { targetReference: string }[] }>();
      expect(entries.length).toBeGreaterThan(0);
      const said = JSON.stringify(entries);
      for (const kept of [fullName, 'เหตุผลลับสมมติ', 'oxygen']) expect(said).not.toContain(kept);
    }
  });

  it('never lets the Audit Log tell that someone has died, or holds no accepted device (BEH-050)', async () => {
    const before = await refusalsOf('monitoring.enroll', 'NOT_ENROLLABLE');
    const refused = async (handle: string, reason: string, code: string) => {
      const response = await careMap().enroll(handle, { reason });
      // The person page says why; the Audit Log, read by those who may not see it, does not.
      expect(await codeOf(response)).toBe(code);
    };
    for (const [change, code] of [
      [{ kind: 'vital', status: 'deceased' }, 'PERSON_DECEASED'],
      [{ kind: 'registration', status: 'moved_out' }, 'PERSON_NOT_ACTIVE'],
    ] as const) {
      const fullName = `นางสมมติ ไม่บอกเหตุ ${change.status}`;
      const handle = await register(fullName);
      const reason = await reasonFor(handle);
      await recordStatus(env.DB, fullName, change);
      await refused(handle, reason, code);
    }
    await refused(await register('นางสมมติ ไม่บอกเหตุ', []), 'age', 'REASON_NOT_ACCEPTED');
    await refused(await register('นางสมมติ ไม่บอกเหตุสอง'), 'age', 'REASON_NOT_ACCEPTED');

    expect(await refusalsOf('monitoring.enroll', 'NOT_ENROLLABLE')).toBe(before + 4);
    for (const code of ['PERSON_DECEASED', 'PERSON_NOT_ACTIVE', 'REASON_NOT_ACCEPTED']) {
      expect(await refusalsOf('monitoring.enroll', code)).toBe(0);
    }
  });

  it('gives, enrols and ends nothing when the Audit Log cannot be written', async () => {
    const { handle } = await enrolled('นางสมมติ บันทึกไม่ได้');
    const idle = await register('นางสมมติ บันทึกไม่ได้สอง');
    const reason = await reasonFor(idle);
    const broken = careMap({
      extra: {
        auditSink: {
          statementFor: (db) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
        },
      },
    });
    for (const response of [
      await broken.read(handle),
      await broken.enroll(idle, { reason }),
      await broken.end(handle, { reason: 'ทดสอบ' }),
    ]) {
      expect(response.status).toBe(503);
      expect(await codeOf(response)).toBe('AUDIT_UNAVAILABLE');
    }
    expect((await careMap().section(handle)).enrollment).not.toBeNull();
    expect((await careMap().section(idle)).enrollment).toBeNull();
  });
});

describe('enrolment stays a deliberate act (Spec #3 story 58; BEH-046)', () => {
  it('enrols nobody when an episode is proposed and confirmed over where they live', async () => {
    const handle = await register('นางสมมติ อยู่ในพื้นที่ฝุ่น');
    const smoke = careMap({ air: 90 });
    await smoke.tick();
    const strip = await smoke.get('/open-events', COORDINATOR);
    const { entries } = await strip.json<{ entries: { key: string; state: string }[] }>();
    expect(entries).toMatchObject([{ state: 'proposed' }]);
    expect(await smoke.section(handle)).toMatchObject({ enrollment: null, earlier: [] });

    const confirmed = await smoke.send(
      `/modules/pm25/episodes/${entries[0]?.key ?? ''}/confirm`,
      COORDINATOR,
      { name: 'ฝุ่นสมมติ', subdistrictCodes: [SUBDISTRICT] },
    );
    expect(confirmed.status).toBe(200);
    await smoke.tick();

    expect(await smoke.section(handle)).toMatchObject({ enrollment: null, earlier: [] });
  });

  it('enrols nobody, and ends nothing, when a membership or a device changes', async () => {
    const fullName = 'นางสมมติ ข้อมูลเปลี่ยน';
    const handle = await register(fullName);
    await recordMembership(env.DB, fullName, {
      group: 'home_bound',
      state: 'member',
      effectiveFrom: '2026-12-15',
    });
    expect((await careMap().section(handle)).enrollment).toBeNull();

    const { handle: followed } = await enrolled('นางสมมติ เลิกใช้ถัง');
    const reason = await reasonFor(followed);
    const ended = await careMap().send(
      `${REGISTRY}/people/${followed}/devices/${reason}/end`,
      UNIT_A,
      { effectiveDate: '2026-12-14' },
    );
    expect(ended.status).toBe(200);
    // Still enrolled, though no longer eligible: the two are never read as one.
    expect(await careMap().section(followed)).toMatchObject({
      eligibility: { state: 'not_eligible' },
      enrollment: { reason: { device: 'oxygen_cylinder', until: '2026-12-13T17:00:00.000Z' } },
    });
  });

  it("changes nothing of the registry's when it enrols or ends", async () => {
    const handle = await register('นางสมมติ ทะเบียนคงเดิม');
    const registryFacts = async () => {
      const response = await careMap().get(`${REGISTRY}/people/${handle}`, UNIT_A);
      const { person } = await response.json<{ person: Record<string, unknown> }>();
      // Handles are new each time; what they stand for is not.
      return JSON.parse(
        JSON.stringify(person, (key, value: unknown) => (key === 'handle' ? null : value)),
      ) as unknown;
    };
    const before = await registryFacts();
    const reason = await reasonFor(handle);
    expect((await careMap().enroll(handle, { reason })).status).toBe(201);
    expect(await registryFacts()).toEqual(before);
    expect((await careMap().end(handle, { reason: 'ทดสอบ' })).status).toBe(200);
    expect(await registryFacts()).toEqual(before);
  });

  it('gives no level of risk, and says that no assessment of it is approved (story 62)', async () => {
    const { handle } = await enrolled('นางสมมติ ไม่มีระดับเสี่ยง');
    const section = await careMap().section(handle);
    expect(section.approvedCriteria).toMatchObject({ hazard_risk_assessment: null });
    expect(JSON.stringify(section)).not.toMatch(/risk(?!_assessment)|level(?!_bands)/i);
  });
});
