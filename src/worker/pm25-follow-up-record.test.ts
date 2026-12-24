import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp, type AppDependencies } from './app';
import { mockAirQualityProvider } from './modules/pm25/air-quality/mock-provider';
import { DECLARED_CRITERIA, type DeclaredCriteria } from './modules/pm25/criteria/criteria';
import { createPm25Module } from './modules/pm25/manifest';
import { registryModule } from './modules/registry/manifest';
import { createScheduledHandler } from './scheduled';
import { seedAccount } from './test/accounts';
import { clearPm25, closeEpisodes } from './test/pm25';
import { named, registeringAnyway, startDisposition } from './test/registry';
import { withStatuses } from './test/modules';

/**
 * Recording a follow-up within a PM2.5 Episode (#47; Spec #3 stories 40 and 44–55), through
 * the Worker HTTP API against Local D1. Synthetic Data only (ADR-0018): every name, number and
 * code is made up, in a synthetic district that is not Song (BEH-058).
 */

const BASE = 'https://caremap.test';
const REGISTRY = '/modules/registry';
const PM25 = '/modules/pm25';

const DAY = 24 * 3_600_000;
/** 10:00 in Thailand. Each test has a day of its own, so that its smoke is new to the system. */
let now = Date.parse('2026-12-21T03:00:00.000Z');

type Headers = Record<string, string>;
const as = (subject: string) => ({ 'X-Test-Identity': `test|${subject}`, 'X-Test-Session': 's1' });
const DHO = as('record-dho');
const COORDINATOR = as('record-coordinator');
const UNIT_A = as('record-unit-a');
const UNIT_B = as('record-unit-b');
const ADMIN = as('record-admin');

const UNIT_A_ID = 'SU-T47-A';
const UNIT_B_ID = 'SU-T47-B';
const HOSPITAL_ID = 'SU-T47-H';
const UNIT_A_NAME = 'รพ.สต.ทดสอบติดตามเอ';
const UNIT_B_NAME = 'รพ.สต.ทดสอบติดตามบี';
const HOSPITAL_NAME = 'รพ.ทดสอบติดตาม';

/** The synthetic subdistricts, each with one village. */
const PLACES = [
  { code: '994701', name: 'ทดสอบไฟป่า', village: 'บ้านไฟป่าหนึ่ง' },
  { code: '994702', name: 'ทดสอบฟ้าใส', village: 'บ้านฟ้าใสหนึ่ง' },
] as const;
const [SMOKE, CLEAR] = PLACES.map(({ code }) => code) as [string, string];

interface Scene {
  declared?: DeclaredCriteria;
  /** Whether this deployment works under made-up criteria and lists, as no production one does. */
  synthetic?: boolean;
  extra?: AppDependencies;
}

const square = [[[[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1], [0, 0]]]]; // prettier-ignore

/** Care Map as this scene has it, with smoke in every subdistrict. */
function careMap({ declared = DECLARED_CRITERIA, synthetic = true, extra }: Scene = {}) {
  const deployment = {
    ...env,
    GEOGRAPHIC_SCOPE_DISTRICT: '9947',
    SUBDISTRICT_BOUNDARIES: JSON.stringify(
      Object.fromEntries(PLACES.map(({ code }) => [code, square])),
    ),
    SYNTHETIC_CRITERIA: synthetic ? 'on' : 'off',
  } as unknown as Cloudflare.Env;
  const provider = () => {
    const mock = mockAirQualityProvider({ now: () => now });
    return {
      ...mock,
      latest: async (codes: readonly string[]) =>
        (await mock.latest(codes)).map((result) =>
          'readings' in result
            ? { ...result, readings: result.readings.map((each) => ({ ...each, value: 40 })) }
            : result,
        ),
    };
  };
  const dependencies: AppDependencies = withStatuses(
    {
      modules: [registryModule, createPm25Module(provider, declared)],
      now: () => now,
      ...extra,
    },
    [
      ['registry', 'activated'],
      ['pm25', 'activated'],
    ] as const,
  );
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
  return {
    get,
    send,
    tick: () =>
      createScheduledHandler(dependencies)(
        createScheduledController(),
        deployment,
        createExecutionContext(),
      ),
    /** Records a follow-up within this episode. */
    followUp: (episodeId: string, headers: Headers, body: Record<string, unknown>) =>
      send(`${PM25}/episodes/${episodeId}/follow-ups`, headers, {
        record: crypto.randomUUID(),
        ...body,
      }),
    list: async (episodeId: string, headers: Headers) => {
      const response = await get(`${PM25}/episodes/${episodeId}/people`, headers);
      expect(response.status).toBe(200);
      return response.json<{ people: { handle: string; fullName: string; followUp: unknown }[] }>();
    },
  };
}

beforeAll(async () => {
  for (const [index, subject, role, unit, permissionSets] of [
    [1, 'record-dho', 'district_health_office_staff', undefined, []],
    [2, 'record-coordinator', 'district_health_office_staff', undefined, ['event_coordinator']],
    [3, 'record-unit-a', 'service_unit_staff', UNIT_A_ID, []],
    [4, 'record-unit-b', 'service_unit_staff', UNIT_B_ID, []],
    [5, 'record-admin', 'system_administrator', undefined, ['audit_viewer']],
  ] as const) {
    await seedAccount(env.DB, {
      userId: `0b9f6a2e-0000-4000-8000-0000000047a${index}`,
      displayName: `ผู้ใช้สมมติ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [{ role, ...(unit === undefined ? {} : { serviceUnitId: unit }) }],
      permissionSets: [...permissionSets],
    });
  }
  const masterData = async (path: string, body: unknown) =>
    expect((await careMap().send(`${REGISTRY}/master-data${path}`, ADMIN, body)).status).toBe(201);
  for (const { code, name, village } of PLACES) {
    await masterData('/subdistricts', { code, name });
    await masterData('/villages', { subdistrictCode: code, villageNumber: 1, name: village });
  }
  for (const [serviceUnitId, name, kind] of [
    [UNIT_A_ID, UNIT_A_NAME, 'health_promoting_hospital'],
    [UNIT_B_ID, UNIT_B_NAME, 'health_promoting_hospital'],
    [HOSPITAL_ID, HOSPITAL_NAME, 'hospital'],
  ]) {
    await masterData('/service-units', { serviceUnitId, name, kind });
  }
});

// Each test starts with nobody monitored and no episode.
beforeEach(async () => {
  now += DAY;
  await clearPm25(env.DB);
});

let houses = 0;

/** Registers a Person who relies on an oxygen cylinder, puts them under Individual Monitoring, and gives their handle. */
async function monitored(
  fullName: string,
  {
    headers = UNIT_A,
    villageCode = `${SMOKE}01`,
    ...over
  }: { headers?: Headers; villageCode?: string } & Record<string, unknown> = {},
): Promise<string> {
  houses += 1;
  const { get, send } = careMap();
  const registered = await registeringAnyway((body) => send(`${REGISTRY}/people`, headers, body), {
    ...named(fullName),
    sex: 'female',
    dateOfBirth: { precision: 'date', date: '1944-12-01' },
    dwelling: { houseNumber: String(houses), villageCode },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 3, carriedOutOn: '2026-12-01' },
    ...over,
  });
  expect(registered.status).toBe(201);
  const { handle } = await registered.json<{ handle: string }>();
  const device = await send(`${REGISTRY}/people/${handle}/devices`, headers, {
    device: 'oxygen_cylinder',
    effectiveDate: '2026-12-01',
  });
  expect(device.status).toBe(201);
  const path = `${PM25}/people/${handle}/monitoring`;
  const { eligibility } = await (
    await get(path, headers)
  ).json<{ eligibility: { reasons: { handle: string }[] } }>();
  const enrolled = await send(path, headers, { reason: eligibility.reasons[0]?.handle });
  expect(enrolled.status).toBe(201);
  return handle;
}

/** Confirms the PM2.5 Episode proposed on the smoke now over these subdistricts, and gives its ID. */
async function confirmed(subdistrictCodes: string[] = [SMOKE]): Promise<string> {
  const { tick, get, send } = careMap();
  await tick();
  const { entries } = await (
    await get('/open-events', COORDINATOR)
  ).json<{ entries: { key: string }[] }>();
  const episodeId = entries[0]?.key;
  if (!episodeId) throw new Error('No episode proposed');
  const response = await send(`${PM25}/episodes/${episodeId}/confirm`, COORDINATOR, {
    name: 'ฝุ่นสมมติ',
    subdistrictCodes,
  });
  expect(response.status).toBe(200);
  return episodeId;
}

/** The moment this many hours before now. */
const hoursAgo = (hours: number) => new Date(now - hours * 3_600_000).toISOString();

describe('recording a follow-up (Spec #3 stories 44, 45, 50 and 51)', () => {
  it('records a reached follow-up by phone, and the Person stands followed up with its dated stamp', async () => {
    const person = await monitored('นางสมมติ ติดตามได้');
    const episodeId = await confirmed();
    now += 3 * 3_600_000;

    const response = await careMap().followUp(episodeId, UNIT_A, {
      person,
      channel: 'phone',
      result: 'reached',
      advice: [],
      measures: [],
      effectiveAt: hoursAgo(2),
    });

    expect(response.status).toBe(201);
    const followUp = {
      state: 'followed_up',
      last: {
        result: 'reached',
        channel: 'phone',
        recorded: {
          effectiveAt: hoursAgo(2),
          enteredAt: new Date(now).toISOString(),
          by: 'ผู้ใช้สมมติ record-unit-a',
          organization: { kind: 'unit', name: UNIT_A_NAME },
        },
      },
    };
    expect(await response.json()).toEqual({ followUp });
    const { people } = await careMap().list(episodeId, UNIT_A);
    expect(people[0]?.followUp).toEqual(followUp);
  });
});

describe('an attempt that did not reach the Person (Spec #3 story 45)', () => {
  it('still counts, and the Person stands unreachable', async () => {
    const person = await monitored('นางสมมติ โทรไม่ติด');
    const episodeId = await confirmed();

    const response = await careMap().followUp(episodeId, UNIT_A, {
      person,
      channel: 'home_visit',
      result: 'unreachable',
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      followUp: { state: 'unreachable', last: { result: 'unreachable', channel: 'home_visit' } },
    });
  });

  it('holds no advice or measures, which were given to nobody', async () => {
    const person = await monitored('นางสมมติ ไม่พบแต่แนะนำ');
    const episodeId = await confirmed();

    const response = await careMap().followUp(episodeId, UNIT_A, {
      person,
      channel: 'phone',
      result: 'unreachable',
      advice: [],
      measures: [],
    });

    expect(response.status).toBe(400);
    const { people } = await careMap().list(episodeId, UNIT_A);
    expect(people[0]?.followUp).toMatchObject({ state: 'not_followed_up' });
  });
});

const codeOf = async (response: Response) =>
  (await response.json<{ error: { code: string } }>()).error.code;

/** A reached follow-up by phone with nothing given, for this Person. */
const reached = (person: string, over: Record<string, unknown> = {}) => ({
  person,
  channel: 'phone',
  result: 'reached',
  advice: [],
  measures: [],
  ...over,
});

describe('only within a confirmed, open episode (Spec #3, Recording only within an episode)', () => {
  it('is refused while the episode is only proposed, and unseen by a unit', async () => {
    const person = await monitored('นางสมมติ รอยืนยัน');
    const { tick, get } = careMap();
    await tick();
    const { entries } = await (
      await get('/open-events', COORDINATOR)
    ).json<{ entries: { key: string }[] }>();
    const episodeId = entries[0]?.key ?? '';

    const byUnit = await careMap().followUp(episodeId, UNIT_A, reached(person));
    const byCoordinator = await careMap().followUp(episodeId, COORDINATOR, reached(person));

    expect(byUnit.status).toBe(404);
    expect(await codeOf(byUnit)).toBe('EPISODE_NOT_FOUND');
    expect(byCoordinator.status).toBe(409);
    expect(await codeOf(byCoordinator)).toBe('EPISODE_NOT_OPEN');
  });

  it('is refused for a Person whose Data Disposition has started (BEH-016)', async () => {
    const fullName = 'นางสมมติ กำลังกำจัดข้อมูล';
    const person = await monitored(fullName);
    const episodeId = await confirmed();
    await startDisposition(env.DB, fullName);

    const response = await careMap().followUp(episodeId, UNIT_A, reached(person));

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('DISPOSITION_STARTED');
    expect(await historyOf(person)).toEqual([]);
  });

  it('is refused once the episode is closed', async () => {
    const person = await monitored('นางสมมติ ปิดแล้ว');
    const episodeId = await confirmed();
    await closeEpisodes(env.DB);

    const response = await careMap().followUp(episodeId, UNIT_A, reached(person));

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('EPISODE_NOT_OPEN');
  });
});

describe("only for a Person on the episode's follow-up list (Spec #3 stories 40 and 41)", () => {
  it('is refused for someone monitored who lives outside the area', async () => {
    const person = await monitored('นางสมมติ นอกพื้นที่', { villageCode: `${CLEAR}01` });
    const episodeId = await confirmed([SMOKE]);

    const response = await careMap().followUp(episodeId, UNIT_A, reached(person));

    expect(response.status).toBe(404);
    expect(await codeOf(response)).toBe('PERSON_NOT_ON_LIST');
  });

  it("is refused to a unit for another unit's Person, as if they did not exist", async () => {
    const person = await monitored('นางสมมติ ของหน่วยเอ');
    await monitored('นางสมมติ ของหน่วยบี', { headers: UNIT_B });
    const episodeId = await confirmed();
    const ofB = (await careMap().list(episodeId, UNIT_B)).people[0]?.handle ?? '';

    const response = await careMap().followUp(episodeId, UNIT_B, reached(person));
    const own = await careMap().followUp(episodeId, UNIT_B, reached(ofB));

    expect(response.status).toBe(404);
    expect(await codeOf(response)).toBe('PERSON_NOT_ON_LIST');
    expect(own.status).toBe(201);
  });

  it('lets the District Health Office record for anyone on it, Unassigned included', async () => {
    await monitored('นางสมมติ กของหน่วยเอ');
    await monitored('นางสมมติ ขไม่มีหน่วย', {
      headers: DHO,
      responsibleUnit: { kind: 'unassigned' },
    });
    const episodeId = await confirmed();
    const { people } = await careMap().list(episodeId, DHO);

    const responses = await Promise.all(
      people.map(({ handle }) => careMap().followUp(episodeId, DHO, reached(handle))),
    );

    expect(responses.map(({ status }) => status)).toEqual([201, 201]);
    const after = await careMap().list(episodeId, DHO);
    expect(after.people.map(({ followUp }) => followUp)).toMatchObject([
      {
        state: 'followed_up',
        last: { recorded: { organization: { kind: 'district_health_office' } } },
      },
      {
        state: 'followed_up',
        last: { recorded: { organization: { kind: 'district_health_office' } } },
      },
    ]);
  });
});

describe('Effective Time (Spec #3 story 50)', () => {
  it('defaults to the moment of saving', async () => {
    const person = await monitored('นางสมมติ ตอนนี้');
    const episodeId = await confirmed();

    const response = await careMap().followUp(episodeId, UNIT_A, reached(person));

    expect(await response.json()).toMatchObject({
      followUp: { last: { recorded: { effectiveAt: new Date(now).toISOString() } } },
    });
  });

  it('is never in the future', async () => {
    const person = await monitored('นางสมมติ อนาคต');
    const episodeId = await confirmed();

    const response = await careMap().followUp(
      episodeId,
      UNIT_A,
      reached(person, { effectiveAt: new Date(now + 60_000).toISOString() }),
    );

    expect(response.status).toBe(422);
    expect(await codeOf(response)).toBe('EFFECTIVE_IN_FUTURE');
  });

  it('is never before the episode was confirmed', async () => {
    const person = await monitored('นางสมมติ ก่อนยืนยัน');
    const episodeId = await confirmed();

    const response = await careMap().followUp(
      episodeId,
      UNIT_A,
      reached(person, { effectiveAt: hoursAgo(1) }),
    );
    now += 3_600_000;
    const atConfirmation = await careMap().followUp(
      episodeId,
      UNIT_A,
      reached(person, { effectiveAt: hoursAgo(1) }),
    );

    expect(response.status).toBe(422);
    expect(await codeOf(response)).toBe('EFFECTIVE_BEFORE_EPISODE');
    expect(atConfirmation.status).toBe(201);
  });
});

describe('advice and measures from declared lists (Spec #3 story 46)', () => {
  it('are offered with their words, marked as made up until approved', async () => {
    const response = await careMap().get(`${PM25}/follow-up-options`, UNIT_A);

    expect(response.status).toBe(200);
    const options = await response.json<Record<string, unknown>>();
    expect(options).toMatchObject({
      lists: { version: 'follow-up-lists-synthetic-1', synthetic: true },
      advice: [
        { code: 'stay_indoors', label: 'อยู่ในอาคาร ปิดประตูหน้าต่าง' },
        { code: 'wear_mask', label: 'สวมหน้ากากเมื่อออกนอกอาคาร' },
        { code: 'avoid_exertion', label: 'งดออกแรงกลางแจ้ง' },
        { code: 'device_ready', label: 'เตรียมอุปกรณ์การแพทย์และไฟฟ้าสำรองให้พร้อม' },
        { code: 'contact_unit', label: 'ติดต่อหน่วยบริการเมื่ออาการผิดปกติ' },
      ],
      measures: [
        { code: 'masks', label: 'แจกหน้ากาก' },
        { code: 'clean_air_room', label: 'แนะนำห้องปลอดฝุ่น' },
        { code: 'leaflet', label: 'ให้เอกสารคำแนะนำ' },
      ],
      referralOutcomes: [
        { code: 'attended', label: 'ได้รับบริการแล้ว' },
        { code: 'did_not_attend', label: 'ไม่ได้ไปรับบริการ' },
        { code: 'declined', label: 'ปฏิเสธการส่งต่อ' },
      ],
    });
  });

  it('are refused for anything not on them', async () => {
    const person = await monitored('นางสมมติ คำแนะนำ');
    const episodeId = await confirmed();

    const listed = await careMap().followUp(
      episodeId,
      UNIT_A,
      reached(person, { advice: ['stay_indoors', 'wear_mask'], measures: ['masks'] }),
    );
    const unlisted = await careMap().followUp(
      episodeId,
      UNIT_A,
      reached(person, { advice: ['take_medicine'], measures: [] }),
    );
    const misplaced = await careMap().followUp(
      episodeId,
      UNIT_A,
      reached(person, { advice: [], measures: ['stay_indoors'] }),
    );

    expect(listed.status).toBe(201);
    for (const response of [unlisted, misplaced]) {
      expect(response.status).toBe(422);
      expect(await codeOf(response)).toBe('OPTION_NOT_DECLARED');
    }
  });
});

/** Warning-sign Screening items made up for this test alone: none is declared for use (OI-26). */
const WITH_SCREENING: DeclaredCriteria = {
  ...DECLARED_CRITERIA,
  warning_sign_screening: [
    {
      version: 'screening-test-only-1',
      status: 'approved',
      approverRole: 'product_owner',
      approvedOn: '2026-12-21',
      synthetic: true,
      items: [
        { code: 'item_a', label: 'ข้อทดสอบหนึ่ง' },
        { code: 'item_b', label: 'ข้อทดสอบสอง' },
      ],
    },
  ],
};

describe('Warning-sign Screening (Spec #3 story 47)', () => {
  it('is offered as nothing, and refused, while no items are approved', async () => {
    const person = await monitored('นางสมมติ ไม่มีข้อคัดกรอง');
    const episodeId = await confirmed();

    const options = await (
      await careMap().get(`${PM25}/follow-up-options`, UNIT_A)
    ).json<Record<string, unknown>>();
    const response = await careMap().followUp(
      episodeId,
      UNIT_A,
      reached(person, {
        screening: {
          version: 'screening-test-only-1',
          answers: [{ item: 'item_a', answer: 'no' }],
        },
      }),
    );

    expect(options.screening).toBeNull();
    expect(response.status).toBe(422);
    expect(await codeOf(response)).toBe('SCREENING_NOT_APPROVED');
  });

  it('is recorded keyed to the version in force, every item answered', async () => {
    const person = await monitored('นางสมมติ คัดกรอง');
    const episodeId = await confirmed();
    const scene = careMap({ declared: WITH_SCREENING });
    const screening = (version: string, answers: [string, string][]) =>
      reached(person, {
        screening: { version, answers: answers.map(([item, answer]) => ({ item, answer })) },
      });

    const options = await (
      await scene.get(`${PM25}/follow-up-options`, UNIT_A)
    ).json<Record<string, unknown>>();
    const answered = await scene.followUp(
      episodeId,
      UNIT_A,
      screening('screening-test-only-1', [
        ['item_a', 'no'],
        ['item_b', 'yes'],
      ]),
    );
    const partly = await scene.followUp(
      episodeId,
      UNIT_A,
      screening('screening-test-only-1', [['item_a', 'no']]),
    );
    const otherVersion = await scene.followUp(
      episodeId,
      UNIT_A,
      screening('screening-test-only-0', [
        ['item_a', 'no'],
        ['item_b', 'no'],
      ]),
    );
    const unknownItem = await scene.followUp(
      episodeId,
      UNIT_A,
      screening('screening-test-only-1', [
        ['item_a', 'no'],
        ['item_b', 'no'],
        ['item_c', 'no'],
      ]),
    );

    expect(options.screening).toEqual({
      version: 'screening-test-only-1',
      synthetic: true,
      items: [
        { code: 'item_a', label: 'ข้อทดสอบหนึ่ง' },
        { code: 'item_b', label: 'ข้อทดสอบสอง' },
      ],
    });
    expect(answered.status).toBe(201);
    for (const response of [partly, otherVersion, unknownItem]) {
      expect(response.status).toBe(422);
      expect(await codeOf(response)).toBe('SCREENING_NOT_AS_APPROVED');
    }
  });
});

describe('a referral (Spec #3 story 48)', () => {
  it('goes to a Service Unit or hospital of master data, offered by name', async () => {
    const person = await monitored('นางสมมติ ส่งต่อโรงพยาบาล');
    const episodeId = await confirmed();

    const options = await (
      await careMap().get(`${PM25}/follow-up-options`, UNIT_A)
    ).json<{ destinations: unknown[] }>();
    const response = await careMap().followUp(
      episodeId,
      UNIT_A,
      reached(person, { referral: { kind: 'service_unit', serviceUnitId: HOSPITAL_ID } }),
    );

    expect(options.destinations).toEqual(
      expect.arrayContaining([
        { serviceUnitId: HOSPITAL_ID, name: HOSPITAL_NAME },
        { serviceUnitId: UNIT_B_ID, name: UNIT_B_NAME },
      ]),
    );
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ followUp: { state: 'referral_pending' } });
  });

  it('goes elsewhere when described in words', async () => {
    const person = await monitored('นางสมมติ ส่งต่อที่อื่น');
    const episodeId = await confirmed();

    const response = await careMap().followUp(
      episodeId,
      UNIT_A,
      reached(person, { referral: { kind: 'other', description: 'คลินิกสมมติ' } }),
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ followUp: { state: 'referral_pending' } });
  });

  it('is refused to a unit master data does not hold, or elsewhere without words', async () => {
    const person = await monitored('นางสมมติ ส่งต่อไม่ได้');
    const episodeId = await confirmed();

    const unknown = await careMap().followUp(
      episodeId,
      UNIT_A,
      reached(person, { referral: { kind: 'service_unit', serviceUnitId: 'SU-T47-NONE' } }),
    );
    const wordless = await careMap().followUp(
      episodeId,
      UNIT_A,
      reached(person, { referral: { kind: 'other', description: '  ' } }),
    );

    expect(unknown.status).toBe(422);
    expect(await codeOf(unknown)).toBe('REFERRAL_DESTINATION_NOT_FOUND');
    expect(wordless.status).toBe(400);
    const { people } = await careMap().list(episodeId, UNIT_A);
    expect(people[0]?.followUp).toMatchObject({ state: 'not_followed_up' });
  });
});

/** The follow-up history in the PM2.5 section of the Person's page. */
async function historyOf(person: string, headers: Headers = UNIT_A, scene = careMap()) {
  const response = await scene.get(`${PM25}/people/${person}/monitoring`, headers);
  expect(response.status).toBe(200);
  return (await response.json<{ followUps: Record<string, unknown>[] }>()).followUps;
}

describe('the follow-up history on the person page (Spec #3 stories 51 and 61)', () => {
  it('holds every follow-up, the latest first, with what was done and its dated stamp', async () => {
    const person = await monitored('นางสมมติ ประวัติครบ');
    const episodeId = await confirmed();
    now += 3 * 3_600_000;
    const scene = careMap({ declared: WITH_SCREENING });
    await scene.followUp(episodeId, UNIT_A, {
      person,
      channel: 'phone',
      result: 'unreachable',
      effectiveAt: hoursAgo(2),
    });
    await scene.followUp(
      episodeId,
      UNIT_A,
      reached(person, {
        channel: 'home_visit',
        advice: ['stay_indoors', 'device_ready'],
        measures: ['masks'],
        screening: {
          version: 'screening-test-only-1',
          answers: [
            { item: 'item_a', answer: 'yes' },
            { item: 'item_b', answer: 'no' },
          ],
        },
        referral: { kind: 'service_unit', serviceUnitId: HOSPITAL_ID },
        effectiveAt: hoursAgo(1),
      }),
    );

    const history = await historyOf(person, UNIT_A, scene);

    const stamp = (hours: number) => ({
      effectiveAt: hoursAgo(hours),
      enteredAt: new Date(now).toISOString(),
      by: 'ผู้ใช้สมมติ record-unit-a',
      organization: { kind: 'unit', name: UNIT_A_NAME },
    });
    expect(history).toEqual([
      {
        handle: expect.any(String) as string,
        episode: { episodeId, name: 'ฝุ่นสมมติ', open: true },
        channel: 'home_visit',
        result: 'reached',
        advice: ['stay_indoors', 'device_ready'],
        measures: ['masks'],
        screening: {
          version: 'screening-test-only-1',
          answers: [
            { item: 'item_a', answer: 'yes' },
            { item: 'item_b', answer: 'no' },
          ],
        },
        referral: {
          destination: { kind: 'service_unit', serviceUnitId: HOSPITAL_ID, name: HOSPITAL_NAME },
          outcome: null,
        },
        recorded: stamp(1),
        corrections: [],
      },
      {
        handle: expect.any(String) as string,
        episode: { episodeId, name: 'ฝุ่นสมมติ', open: true },
        channel: 'phone',
        result: 'unreachable',
        advice: [],
        measures: [],
        screening: null,
        referral: null,
        recorded: stamp(2),
        corrections: [],
      },
    ]);
  });
  it('says of each follow-up whether its episode is still open, and so whether it may be corrected here', async () => {
    const person = await monitored('นางสมมติ ปิดแล้ว');
    const episodeId = await confirmed();
    now += 3 * 3_600_000;
    await careMap().followUp(episodeId, UNIT_A, reached(person));
    const [open] = await historyOf(person);
    await closeEpisodes(env.DB);
    const [closed] = await historyOf(person);

    expect(open?.episode).toEqual({ episodeId, name: 'ฝุ่นสมมติ', open: true });
    expect(closed?.episode).toEqual({ episodeId, name: 'ฝุ่นสมมติ', open: false });
  });
});

describe("a referral's outcome (Spec #3 story 49)", () => {
  /** A Person referred to the hospital an hour ago in an open episode, and their follow-up's handle. */
  async function referred(fullName: string) {
    const person = await monitored(fullName);
    const episodeId = await confirmed();
    now += 3 * 3_600_000;
    await careMap().followUp(
      episodeId,
      UNIT_A,
      reached(person, {
        referral: { kind: 'service_unit', serviceUnitId: HOSPITAL_ID },
        effectiveAt: hoursAgo(1),
      }),
    );
    const [entry] = await historyOf(person);
    return { person, episodeId, referral: String(entry?.handle) };
  }

  const outcome = (headers: Headers, body: Record<string, unknown>) =>
    careMap().send(`${PM25}/referral-outcomes`, headers, body);

  it('is recorded later in the same history, and the referral is no longer pending', async () => {
    const { person, episodeId, referral } = await referred('นางสมมติ ได้ผลส่งต่อ');
    now += 3_600_000;

    const response = await outcome(UNIT_A, { referral, outcome: 'attended' });

    expect(response.status).toBe(201);
    const [entry] = await historyOf(person);
    expect(entry?.referral).toMatchObject({
      outcome: {
        outcome: 'attended',
        afterClose: false,
        recorded: {
          effectiveAt: new Date(now).toISOString(),
          organization: { kind: 'unit', name: UNIT_A_NAME },
        },
      },
    });
    const { people } = await careMap().list(episodeId, UNIT_A);
    expect(people[0]?.followUp).toMatchObject({ state: 'followed_up' });
  });

  it('is accepted after the episode closed, and marked as such', async () => {
    const { person, referral } = await referred('นางสมมติ ผลหลังปิด');
    await closeEpisodes(env.DB);
    now += 3_600_000;

    const response = await outcome(UNIT_A, { referral, outcome: 'did_not_attend' });

    expect(response.status).toBe(201);
    const [entry] = await historyOf(person);
    expect(entry?.referral).toMatchObject({
      outcome: { outcome: 'did_not_attend', afterClose: true },
    });
  });

  it('is refused once the Data Disposition of the Person started (BEH-016)', async () => {
    const fullName = 'นางสมมติ กำจัดก่อนได้ผล';
    const { person, referral } = await referred(fullName);
    await startDisposition(env.DB, fullName);

    const response = await outcome(UNIT_A, { referral, outcome: 'attended' });

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('DISPOSITION_STARTED');
    expect((await historyOf(person))[0]?.referral).toMatchObject({ outcome: null });
  });

  it('is recorded once, from the declared list, never in the future', async () => {
    const { referral } = await referred('นางสมมติ ผลครั้งเดียว');

    const unlisted = await outcome(UNIT_A, { referral, outcome: 'recovered' });
    const future = await outcome(UNIT_A, {
      referral,
      outcome: 'attended',
      effectiveAt: new Date(now + 60_000).toISOString(),
    });
    const beforeReferral = await outcome(UNIT_A, {
      referral,
      outcome: 'attended',
      effectiveAt: hoursAgo(2),
    });
    const first = await outcome(UNIT_A, { referral, outcome: 'attended' });
    const second = await outcome(UNIT_A, { referral, outcome: 'declined' });

    expect(unlisted.status).toBe(422);
    expect(await codeOf(unlisted)).toBe('OPTION_NOT_DECLARED');
    expect(future.status).toBe(422);
    expect(await codeOf(future)).toBe('EFFECTIVE_IN_FUTURE');
    expect(beforeReferral.status).toBe(422);
    expect(await codeOf(beforeReferral)).toBe('EFFECTIVE_BEFORE_REFERRAL');
    expect(first.status).toBe(201);
    expect(second.status).toBe(409);
    expect(await codeOf(second)).toBe('OUTCOME_ALREADY_RECORDED');
  });

  it("is refused for a follow-up with no referral, and to another unit's staff", async () => {
    const plainPerson = await monitored('นางสมมติ ไม่ได้ส่งต่อ');
    const { episodeId, referral } = await referred('นางสมมติ ผลของหน่วยเอ');
    await careMap().followUp(episodeId, UNIT_A, reached(plainPerson));
    const [plain] = await historyOf(plainPerson);

    const notReferred = await outcome(UNIT_A, { referral: plain?.handle, outcome: 'attended' });
    const otherUnit = await outcome(UNIT_B, { referral, outcome: 'attended' });

    expect(notReferred.status).toBe(409);
    expect(await codeOf(notReferred)).toBe('NOT_REFERRED');
    expect(otherUnit.status).toBe(404);
    expect(await codeOf(otherUnit)).toBe('FOLLOW_UP_NOT_FOUND');
  });
});

describe('putting a mistaken follow-up right (Spec #3 story 52)', () => {
  const correct = (headers: Headers, body: Record<string, unknown>) =>
    careMap().send(`${PM25}/follow-up-corrections`, headers, {
      correction: crypto.randomUUID(),
      ...body,
    });

  /** A Person recorded as unreachable by phone two hours ago in an open episode. */
  async function mistaken(fullName: string) {
    const person = await monitored(fullName);
    const episodeId = await confirmed();
    now += 3 * 3_600_000;
    await careMap().followUp(episodeId, UNIT_A, {
      person,
      channel: 'phone',
      result: 'unreachable',
      effectiveAt: hoursAgo(2),
    });
    const [entry] = await historyOf(person);
    return { person, episodeId, record: String(entry?.handle) };
  }

  it('adds a correction with a reason, keeping the original, and the state follows it', async () => {
    const { person, episodeId } = await mistaken('นางสมมติ บันทึกผิด');
    const enteredAt = new Date(now).toISOString();
    now += 3_600_000;
    // A handle serves only the session it was given to.
    const { people } = await careMap().list(episodeId, DHO);
    const [{ handle } = {}] = await historyOf(people[0]?.handle ?? '', DHO);

    const response = await correct(DHO, {
      record: handle,
      reason: 'กดผิด ที่จริงคุยได้',
      ...reached(person, {
        advice: ['wear_mask'],
        referral: { kind: 'other', description: 'คลินิกสมมติ' },
      }),
      person: undefined,
    });

    expect(response.status).toBe(201);
    const history = await historyOf(person);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      channel: 'phone',
      result: 'reached',
      advice: ['wear_mask'],
      referral: { destination: { kind: 'other', description: 'คลินิกสมมติ' }, outcome: null },
      // Who recorded it and when stay as they were; it took effect when it was said to.
      recorded: {
        effectiveAt: hoursAgo(3),
        enteredAt,
        organization: { kind: 'unit', name: UNIT_A_NAME },
      },
      corrections: [
        {
          reason: 'กดผิด ที่จริงคุยได้',
          recorded: {
            enteredAt: new Date(now).toISOString(),
            by: 'ผู้ใช้สมมติ record-dho',
            organization: { kind: 'district_health_office' },
          },
          replaced: {
            channel: 'phone',
            result: 'unreachable',
            advice: [],
            measures: [],
            screening: null,
            referral: null,
            effectiveAt: hoursAgo(3),
          },
        },
      ],
    });
    const after = await careMap().list(episodeId, UNIT_A);
    expect(after.people[0]?.followUp).toMatchObject({ state: 'referral_pending' });
  });

  it('is refused once the Data Disposition of the Person started (BEH-016)', async () => {
    const fullName = 'นางสมมติ กำจัดก่อนแก้';
    const { person, record } = await mistaken(fullName);
    await startDisposition(env.DB, fullName);

    const response = await correct(UNIT_A, {
      record,
      reason: 'กดผิด',
      ...reached(person),
      person: undefined,
    });

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('DISPOSITION_STARTED');
    expect(await historyOf(person)).toHaveLength(1);
  });

  it('needs a reason, and corrects only what stands now, within the open episode', async () => {
    const { person, record } = await mistaken('นางสมมติ แก้ไม่ได้');
    const values = { channel: 'home_visit', result: 'unreachable' };

    const reasonless = await correct(UNIT_A, { record, reason: ' ', ...values });
    const otherUnit = await correct(UNIT_B, { record, reason: 'ไม่ใช่ของเรา', ...values });
    const first = await correct(UNIT_A, { record, reason: 'ไปเยี่ยมบ้าน', ...values });
    const again = await correct(UNIT_A, { record, reason: 'ซ้ำ', ...values });
    const [corrected] = await historyOf(person);
    await closeEpisodes(env.DB);
    const afterClose = await correct(UNIT_A, {
      record: corrected?.handle,
      reason: 'หลังปิด',
      ...values,
    });

    expect(reasonless.status).toBe(400);
    expect(otherUnit.status).toBe(404);
    expect(await codeOf(otherUnit)).toBe('FOLLOW_UP_NOT_FOUND');
    expect(first.status).toBe(201);
    expect(again.status).toBe(409);
    expect(await codeOf(again)).toBe('ALREADY_CORRECTED');
    expect(afterClose.status).toBe(409);
    expect(await codeOf(afterClose)).toBe('EPISODE_NOT_OPEN');
  });
});

describe('saving the same follow-up again (Spec #3 story 53)', () => {
  it('records it once, and answers as the first save did', async () => {
    const person = await monitored('นางสมมติ กดซ้ำ');
    const episodeId = await confirmed();
    const body = { ...reached(person), record: crypto.randomUUID() };

    const first = await careMap().send(`${PM25}/episodes/${episodeId}/follow-ups`, UNIT_A, body);
    now += 60_000;
    const again = await careMap().send(`${PM25}/episodes/${episodeId}/follow-ups`, UNIT_A, body);

    expect(first.status).toBe(201);
    expect(again.status).toBe(201);
    expect(await again.json()).toEqual(await first.json());
    expect(await historyOf(person)).toHaveLength(1);
  });

  it('is refused when the same record names another follow-up', async () => {
    const person = await monitored('นางสมมติ ใช้รหัสซ้ำ');
    const episodeId = await confirmed();
    const record = crypto.randomUUID();
    const path = `${PM25}/episodes/${episodeId}/follow-ups`;

    await careMap().send(path, UNIT_A, { ...reached(person), record });
    const other = await careMap().send(path, UNIT_A, {
      ...reached(person, { channel: 'home_visit' }),
      record,
    });

    expect(other.status).toBe(409);
    expect(await codeOf(other)).toBe('RECORD_ID_TAKEN');
  });
});

describe('nothing off the record (Spec #3 stories 54 and 87; BEH-047, BEH-048, BEH-050)', () => {
  it('records, settles and corrects nothing when the Audit Log cannot be written', async () => {
    const person = await monitored('นางสมมติ บันทึกไม่ลง');
    const episodeId = await confirmed();
    await careMap().followUp(
      episodeId,
      UNIT_A,
      reached(person, { referral: { kind: 'other', description: 'คลินิกสมมติ' } }),
    );
    const [entry] = await historyOf(person);
    const broken = careMap({
      extra: {
        auditSink: {
          statementFor: (db) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
        },
      },
    });

    for (const response of [
      await broken.followUp(episodeId, UNIT_A, reached(person)),
      await broken.send(`${PM25}/referral-outcomes`, UNIT_A, {
        referral: entry?.handle,
        outcome: 'attended',
      }),
      await broken.send(`${PM25}/follow-up-corrections`, UNIT_A, {
        correction: crypto.randomUUID(),
        record: entry?.handle,
        reason: 'ทดสอบ',
        channel: 'phone',
        result: 'unreachable',
      }),
    ]) {
      expect(response.status).toBe(503);
      expect(await codeOf(response)).toBe('AUDIT_UNAVAILABLE');
    }
    const history = await historyOf(person);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ referral: { outcome: null }, corrections: [] });
  });

  it('keeps in the Audit Log who and what kind of act, never what was found or said', async () => {
    const person = await monitored('นางสมมติ ไม่ลงบันทึกสุขภาพ');
    const episodeId = await confirmed();
    await careMap().followUp(
      episodeId,
      UNIT_A,
      reached(person, {
        advice: ['stay_indoors'],
        referral: { kind: 'other', description: 'คลินิกลับสมมติ' },
      }),
    );
    const [entry] = await historyOf(person);
    await careMap().send(`${PM25}/referral-outcomes`, UNIT_A, {
      referral: entry?.handle,
      outcome: 'declined',
    });
    await careMap().send(`${PM25}/follow-up-corrections`, UNIT_A, {
      correction: crypto.randomUUID(),
      record: entry?.handle,
      reason: 'เหตุผลลับสมมติ',
      ...reached(person),
      person: undefined,
    });

    const response = await careMap().send('/audit/search', ADMIN, {
      filters: { moduleId: 'pm25' },
    });
    const { entries } = await response.json<{ entries: { action: string }[] }>();
    const ours = entries.filter(({ action }) =>
      ['monitoring.record', 'monitoring.record-outcome', 'monitoring.correct'].includes(action),
    );

    expect(ours.map(({ action }) => action)).toEqual(
      expect.arrayContaining([
        'monitoring.record',
        'monitoring.record-outcome',
        'monitoring.correct',
      ]),
    );
    const logged = JSON.stringify(ours);
    for (const secret of ['คลินิกลับสมมติ', 'เหตุผลลับสมมติ', 'stay_indoors', 'declined']) {
      expect(logged).not.toContain(secret);
    }
  });

  it('refuses a System Administrator (BEH-004)', async () => {
    const person = await monitored('นางสมมติ ผู้ดูแลระบบ');
    const episodeId = await confirmed();

    const responses = [
      await careMap().get(`${PM25}/follow-up-options`, ADMIN),
      await careMap().followUp(episodeId, ADMIN, reached(person)),
      await careMap().send(`${PM25}/referral-outcomes`, ADMIN, {
        referral: 'x',
        outcome: 'attended',
      }),
    ];

    expect(responses.map(({ status }) => status)).toEqual([403, 403, 403]);
  });
});

describe('no diagnosis and no treatment (Spec #3 story 55; ADR-0024)', () => {
  it.each([['diagnosis'], ['treatment'], ['note']])(
    'refuses a follow-up carrying a %s',
    async (field) => {
      const person = await monitored(`นางสมมติ ไม่มี ${field}`);
      const episodeId = await confirmed();

      const response = await careMap().followUp(
        episodeId,
        UNIT_A,
        reached(person, { [field]: 'ข้อความสมมติ' }),
      );

      expect(response.status).toBe(400);
    },
  );
});

describe('a correction of a referral whose outcome is known', () => {
  it('keeps the outcome, and the referral stays settled', async () => {
    const person = await monitored('นางสมมติ แก้หลังได้ผล');
    const episodeId = await confirmed();
    const referral = { kind: 'service_unit', serviceUnitId: HOSPITAL_ID };
    await careMap().followUp(episodeId, UNIT_A, reached(person, { referral }));
    const [entry] = await historyOf(person);
    await careMap().send(`${PM25}/referral-outcomes`, UNIT_A, {
      referral: entry?.handle,
      outcome: 'attended',
    });

    const response = await careMap().send(`${PM25}/follow-up-corrections`, UNIT_A, {
      correction: crypto.randomUUID(),
      record: entry?.handle,
      reason: 'ไปเยี่ยมบ้าน ไม่ใช่โทร',
      ...reached(person, { channel: 'home_visit', referral }),
      person: undefined,
    });

    expect(response.status).toBe(201);
    const [corrected] = await historyOf(person);
    expect(corrected).toMatchObject({
      channel: 'home_visit',
      referral: { outcome: { outcome: 'attended' } },
    });
    const { people } = await careMap().list(episodeId, UNIT_A);
    expect(people[0]?.followUp).toMatchObject({ state: 'followed_up' });
  });
});

describe('the declared lists, made up until real ones are approved', () => {
  it('offer nothing where made-up lists are not in force, as in production', async () => {
    const response = await careMap({ synthetic: false }).get(`${PM25}/follow-up-options`, UNIT_A);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      lists: null,
      advice: [],
      measures: [],
      referralOutcomes: [],
    });
  });
});

describe('saving the same correction again (Spec #3 story 53)', () => {
  it('records it once, and answers as the first save did', async () => {
    const person = await monitored('นางสมมติ แก้ซ้ำ');
    const episodeId = await confirmed();
    await careMap().followUp(episodeId, UNIT_A, reached(person));
    const [entry] = await historyOf(person);
    const body = {
      correction: crypto.randomUUID(),
      record: entry?.handle,
      reason: 'ไปเยี่ยมบ้าน',
      channel: 'home_visit',
      result: 'unreachable',
    };

    const first = await careMap().send(`${PM25}/follow-up-corrections`, UNIT_A, body);
    const again = await careMap().send(`${PM25}/follow-up-corrections`, UNIT_A, body);

    expect(first.status).toBe(201);
    expect(again.status).toBe(201);
    const [corrected] = await historyOf(person);
    expect(corrected?.corrections).toHaveLength(1);
  });
});

describe('a referral whose outcome is known (Spec #3, Referral outcome: linked to its referral)', () => {
  it('is not sent elsewhere or taken away by a correction', async () => {
    const person = await monitored('นางสมมติ ปลายทางมีผลแล้ว');
    const episodeId = await confirmed();
    const referral = { kind: 'service_unit', serviceUnitId: HOSPITAL_ID };
    await careMap().followUp(episodeId, UNIT_A, reached(person, { referral }));
    const [entry] = await historyOf(person);
    await careMap().send(`${PM25}/referral-outcomes`, UNIT_A, {
      referral: entry?.handle,
      outcome: 'attended',
    });
    const correct = (over: Record<string, unknown>) =>
      careMap().send(`${PM25}/follow-up-corrections`, UNIT_A, {
        correction: crypto.randomUUID(),
        record: entry?.handle,
        reason: 'แก้ปลายทาง',
        ...reached(person, over),
        person: undefined,
      });

    const elsewhere = await correct({
      referral: { kind: 'service_unit', serviceUnitId: UNIT_B_ID },
    });
    const removed = await correct({});

    for (const response of [elsewhere, removed]) {
      expect(response.status).toBe(409);
      expect(await codeOf(response)).toBe('REFERRAL_OUTCOME_RECORDED');
    }
  });
});
