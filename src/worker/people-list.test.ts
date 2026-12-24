import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp, type AppDependencies } from './app';
import { seedAccount } from './test/accounts';
import {
  insertPersonWithoutResidence,
  named,
  recordResponsibleUnit,
  recordStatus,
  registeringAnyway,
  withNationalIdEntered,
  withUnknownAssessment,
} from './test/registry';
import { MODULES } from './modules';
import { recordedStatuses } from './test/modules';

/**
 * The people list as the daily working list (#19; #1 stories 14, 64–67 and 69), through the
 * Worker HTTP API against Local D1. Synthetic Data only (ADR-0018): every name, code and
 * position is made up, in a synthetic district that is not Song (BEH-058).
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const NOW = Date.parse('2026-12-17T03:00:00.000Z');

const as = (subject: string) => ({ 'X-Test-Identity': `test|${subject}`, 'X-Test-Session': 's1' });
const DHO = as('people-dho');
const UNIT_A = as('people-unit-a');
const UNIT_B = as('people-unit-b');
const UNIT_C = as('people-unit-c');
const ADMIN = as('people-admin');

/** Unit C's staff member, whose list reads are few enough to find in the Audit Log. */
const UNIT_C_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000019a5';

const UNIT_A_ID = 'SU-T19-A';
const UNIT_B_ID = 'SU-T19-B';
/** Where the people of the completeness tests are, so that unit A's figures stay as they are. */
const UNIT_C_ID = 'SU-T19-C';
/** One with more people than a page holds. */
const UNIT_D_ID = 'SU-T19-D';
/** Those whose people are there for the order of their names. */
const UNIT_E_ID = 'SU-T19-E';
const UNIT_F_ID = 'SU-T19-F';
const UNIT_G_ID = 'SU-T19-G';

/** Two subdistricts with a configured boundary, and the villages people live in. */
const RIVER = '990170';
const HILL = '990171';
const RIVER_1 = '99017001';
const RIVER_2 = '99017002';
const HILL_1 = '99017101';
/** Inside RIVER's boundary, so that nothing about the village is questioned. */
const AT_THE_RIVER = { state: 'verified', latitude: 0.05, longitude: 0.05, accuracyMeters: 8 };

const dependencies: AppDependencies = {
  now: () => NOW,
  moduleStatuses: recordedStatuses(MODULES, [['registry', 'activated']]),
};

type Headers = Record<string, string>;

const read = (url: string, headers: Headers) =>
  createApp(dependencies).request(url, { headers }, env);

const send = (url: string, headers: Headers, body: unknown) =>
  createApp(dependencies).request(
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

/** Registers a Person of unit A with everything the form asks for, unless a test says otherwise. */
async function register(
  fullName: string,
  over: { village?: string; location?: object } & Record<string, unknown> = {},
  headers: Headers = UNIT_A,
): Promise<string> {
  const { village = RIVER_1, location, ...rest } = over;
  const response = await registeringAnyway((body) => send(`${REGISTRY}/people`, headers, body), {
    ...named(fullName),
    sex: 'female',
    dateOfBirth: { precision: 'date', date: '1944-12-01' },
    dwelling: { houseNumber: '19/1', villageCode: village, ...(location ? { location } : {}) },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 3, carriedOutOn: '2026-12-13' },
    ...rest,
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

/** Records one fact of a Person already registered. */
async function record(handle: string, fact: string, body: unknown = {}, headers = UNIT_A) {
  expect((await send(`${REGISTRY}/people/${handle}/${fact}`, headers, body)).ok).toBe(true);
}

async function pageOf(handle: string, headers = UNIT_A) {
  const response = await read(`${REGISTRY}/people/${handle}`, headers);
  expect(response.status).toBe(200);
  return (
    (await response.json()) as {
      person: { toComplete: string[]; adlHistory: { handle: string }[] };
    }
  ).person;
}

/** Marks the Person's only ADL Assessment recorded in error, so that they are Not Assessed. */
async function unassess(handle: string, headers = UNIT_A) {
  const [only] = (await pageOf(handle, headers)).adlHistory;
  await record(handle, `adl-assessments/${only?.handle}/error`, { reason: 'ผิดคน' }, headers);
}

interface PeopleList {
  people: ({ handle: string; fullName: string } & Record<string, unknown>)[];
  total: number;
  counts: Record<string, number>;
  leftOut: Record<string, number>;
}

async function listOf(filters: Record<string, string> = {}, headers = UNIT_A): Promise<PeopleList> {
  const response = await read(`${REGISTRY}/people?${new URLSearchParams(filters)}`, headers);
  expect(response.status).toBe(200);
  return (await response.json()) as PeopleList;
}

const namesOf = ({ people }: PeopleList) => people.map(({ fullName }) => fullName);

/** Unit A's people, one for each way of being known or not. */
const COMPLETE = 'กานดา สมมติครบ';
const NONE = 'ขจร สมมติไม่มีใคร';
const BARE = 'คำปัน สมมติไม่ประเมิน';
const ACTIVE = 'จันทร์ สมมติติดสังคม';
const UNKNOWN = 'ฉลอง สมมติไม่ทราบผล';
const EVERYONE = [COMPLETE, NONE, BARE, ACTIVE, UNKNOWN];
/** The District Health Office's: one of unit B, and one of nobody's. */
const OF_B = 'ชูใจ สมมติหน่วยบี';
const OF_NOBODY = 'ซอนกลิ่น สมมติไร้หน่วย';

beforeAll(async () => {
  for (const [index, subject, roles] of [
    [1, 'people-dho', [{ role: 'district_health_office_staff' }]],
    [2, 'people-unit-a', [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }]],
    [3, 'people-unit-b', [{ role: 'service_unit_staff', serviceUnitId: UNIT_B_ID }]],
    [5, 'people-unit-c', [{ role: 'service_unit_staff', serviceUnitId: UNIT_C_ID }]],
    [4, 'people-admin', [{ role: 'system_administrator' }]],
  ] as const) {
    await seedAccount(env.DB, {
      userId: `0b9f6a2e-0000-4000-8000-0000000019a${index}`,
      displayName: `ผู้ใช้สมมติ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [...roles],
      permissionSets: subject === 'people-admin' ? ['audit_viewer'] : [],
    });
  }
  for (const [path, body] of [
    ['/subdistricts', { code: RIVER, name: 'ทดสอบธาร' }],
    ['/subdistricts', { code: HILL, name: 'ทดสอบเนิน' }],
    ['/villages', { subdistrictCode: RIVER, villageNumber: 1, name: 'บ้านธารหนึ่ง' }],
    ['/villages', { subdistrictCode: RIVER, villageNumber: 2, name: 'บ้านธารสอง' }],
    ['/villages', { subdistrictCode: HILL, villageNumber: 1, name: 'บ้านเนินหนึ่ง' }],
    ...[UNIT_A_ID, UNIT_B_ID, UNIT_C_ID, UNIT_D_ID, UNIT_E_ID, UNIT_F_ID, UNIT_G_ID].map(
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
    expect((await send(`${REGISTRY}/master-data${path}`, ADMIN, body)).status).toBe(201);
  }

  const complete = await register(COMPLETE, { location: AT_THE_RIVER });
  await record(complete, 'devices', { device: 'oxygen_concentrator' });
  await record(complete, 'caregivers', { who: { name: 'นายสมมติ ผู้ดูแล' }, role: 'child' });
  await withNationalIdEntered(env.DB, COMPLETE);

  const none = await register(NONE, {
    village: RIVER_2,
    dateOfBirth: { precision: 'year', year: 1950 },
    adl: { totalScore: 8, carriedOutOn: '2026-12-13' },
  });
  await record(none, 'no-device');
  await record(none, 'no-caregiver');

  await unassess(await register(BARE, { dateOfBirth: { precision: 'unknown' } }));

  const active = await register(ACTIVE, {
    village: HILL_1,
    dateOfBirth: { precision: 'unknown' },
    recordedAge: { years: 90, asOf: '2026-12-01', source: 'a_relative' },
  });
  await record(active, 'adl-assessments', {
    totalScore: 15,
    carriedOutOn: '2026-12-14',
    assessor: { kind: 'account' },
    dataSource: 'home_visit',
    criteriaVersion: 'adl-provisional-1',
  });
  await record(active, 'devices', { device: 'suction_machine' });

  await register(UNKNOWN, { dateOfBirth: { precision: 'date', date: '1939-12-25' } });
  await withUnknownAssessment(env.DB, UNKNOWN);

  await register(
    OF_B,
    { responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_B_ID }, village: HILL_1 },
    DHO,
  );
  await register(OF_NOBODY, { responsibleUnit: { kind: 'unassigned' } }, DHO);
});

describe('a row of the people list (#1 story 64)', () => {
  it('shows who, how old, where, the Dependency Level, the devices and that nothing is missing', async () => {
    const { people } = await listOf();

    expect(people.find(({ fullName }) => fullName === COMPLETE)).toEqual({
      handle: expect.any(String) as string,
      fullName: COMPLETE,
      nameParts: { nameTitle: null, givenName: 'กานดา', familyName: 'สมมติครบ' },
      age: { years: 82, basis: 'date' },
      village: { code: RIVER_1, villageNumber: 1, name: 'บ้านธารหนึ่ง' },
      subdistrict: { code: RIVER, name: 'ทดสอบธาร' },
      location: 'verified',
      responsibleUnit: {
        kind: 'unit',
        serviceUnitId: UNIT_A_ID,
        name: `หน่วยทดสอบ ${UNIT_A_ID}`,
      },
      dependencyLevel: { state: 'assessed', level: 'bed_bound', provisional: true },
      medicalDeviceDependency: { state: 'recorded', devices: ['oxygen_concentrator'] },
      incomplete: false,
      reviewDue: false,
      dataQualityReviews: [],
      possibleDuplicate: false,
    });
  });

  it('keeps each gap as what it is, never as a result or a fact', async () => {
    const { people } = await listOf();
    const row = (name: string) => people.find(({ fullName }) => fullName === name);

    expect(row(NONE)).toMatchObject({
      dependencyLevel: { state: 'assessed', level: 'home_bound' },
      medicalDeviceDependency: { state: 'none' },
      location: 'none',
    });
    expect(row(BARE)).toMatchObject({
      age: null,
      dependencyLevel: { state: 'not_assessed' },
      medicalDeviceDependency: { state: 'not_recorded' },
    });
    expect(row(UNKNOWN)).toMatchObject({ dependencyLevel: { state: 'unknown' } });
  });

  it('says that a Person is incomplete for each of the seven reasons, as their page does', async () => {
    const without = {
      date_of_birth: 'ดวงใจ สมมติขาดวันเกิด',
      national_id: 'ตะวัน สมมติขาดเลขบัตร',
      dwelling_location: 'ถนอม สมมติขาดพิกัด',
      caregiver: 'ทองดี สมมติขาดผู้ดูแล',
      adl: 'ธงชัย สมมติขาดเอดีแอล',
      medical_device_dependency: 'นงนุช สมมติขาดอุปกรณ์',
      responsible_unit: 'บุญมี สมมติขาดหน่วย',
    };
    const nothing = 'ปราณี สมมติไม่ขาดอะไร';
    const told = new Map<string, string[]>();
    for (const [gap, fullName] of [...Object.entries(without), ['', nothing] as const]) {
      const headers = gap === 'responsible_unit' ? DHO : UNIT_C;
      const handle = await register(
        fullName,
        {
          ...(gap === 'dwelling_location' ? {} : { location: AT_THE_RIVER }),
          ...(gap === 'date_of_birth' ? { dateOfBirth: { precision: 'unknown' } } : {}),
          ...(gap === 'responsible_unit' ? { responsibleUnit: { kind: 'unassigned' } } : {}),
        },
        headers,
      );
      if (gap !== 'caregiver') await record(handle, 'no-caregiver', {}, headers);
      if (gap !== 'medical_device_dependency') await record(handle, 'no-device', {}, headers);
      if (gap !== 'national_id') await withNationalIdEntered(env.DB, fullName);
      if (gap === 'adl') await unassess(handle, headers);
      told.set(fullName, (await pageOf(handle, headers)).toComplete);
    }
    const rows = [
      ...(await listOf({}, UNIT_C)).people,
      ...(await listOf({ unit: 'unassigned' }, DHO)).people,
    ];
    const flagged = (name: string) => rows.find(({ fullName }) => fullName === name)?.incomplete;

    for (const [gap, fullName] of Object.entries(without)) {
      expect([gap, told.get(fullName), flagged(fullName)]).toEqual([gap, [gap], true]);
    }
    expect([told.get(nothing), flagged(nothing)]).toEqual([[], false]);
  });
});

describe('the figures (#1 story 67; The Unknown Is Counted Rule)', () => {
  it('counts the people, the devices, Not Assessed and incomplete, with nothing unknown folded in', async () => {
    const { total, counts } = await listOf();

    expect(total).toBe(5);
    expect(counts).toEqual({
      people: 5,
      deviceDependent: 2,
      // Assessment Unknown is not Not Assessed, so it is not counted as one.
      adlNotAssessed: 1,
      deviceNotRecorded: 2,
      incomplete: 4,
    });
  });
});

describe('keeping the list to some (#1 stories 14, 65 and 66)', () => {
  it.each<[string, Record<string, string>, string[]]>([
    ['one subdistrict', { subdistrict: RIVER }, [COMPLETE, NONE, BARE, UNKNOWN]],
    ['one village', { village: RIVER_2 }, [NONE]],
    ['Bed-bound', { level: 'bed_bound' }, [COMPLETE]],
    ['Home-bound', { level: 'home_bound' }, [NONE]],
    ['Socially Active', { level: 'socially_active' }, [ACTIVE]],
    ['Not Assessed', { level: 'not_assessed' }, [BARE]],
    ['Assessment Unknown', { level: 'unknown' }, [UNKNOWN]],
    ['those who rely on a medical device', { device: 'dependent' }, [COMPLETE, ACTIVE]],
    ['those with No Caregiver, and not those not recorded', { caregiver: 'none' }, [NONE]],
    ['the incomplete', { incomplete: 'yes' }, [NONE, BARE, ACTIVE, UNKNOWN]],
    ['several at once', { subdistrict: RIVER, device: 'dependent' }, [COMPLETE]],
  ])('keeps to %s, with the figures following', async (_, filters, kept) => {
    const list = await listOf(filters);

    expect(namesOf(list)).toEqual(kept);
    expect([list.total, list.counts.people]).toEqual([kept.length, kept.length]);
  });

  it('says that nobody is due for review, since no interval is set', async () => {
    const response = await read(`${REGISTRY}/people?review=due`, UNIT_A);

    expect(await response.json()).toMatchObject({ people: [], total: 0, reviewScheduled: false });
  });

  it('says how many it leaves out because what it asks about is not known of them', async () => {
    expect((await listOf()).leftOut).toEqual({});
    expect((await listOf({ device: 'dependent' })).leftOut).toEqual({ device: 2 });
    expect((await listOf({ caregiver: 'none' })).leftOut).toEqual({ caregiver: 3 });
    expect((await listOf({ level: 'bed_bound' })).leftOut).toEqual({ level: 2 });
    expect((await listOf({ level: 'not_assessed' })).leftOut).toEqual({});
    // Only of those the other filters keep.
    expect((await listOf({ device: 'dependent', village: RIVER_2 })).leftOut).toEqual({
      device: 0,
      residence: 0,
    });
  });

  it('counts one of whom two things asked about are not known for both, and never loses them', async () => {
    // Neither is recorded of two of them; the third relies on a device, with no caregiver recorded.
    expect((await listOf({ device: 'dependent', caregiver: 'none' })).leftOut).toEqual({
      device: 2,
      caregiver: 3,
    });
  });

  it('shows the district everyone, one unit, or those nobody is responsible for', async () => {
    expect(namesOf(await listOf({}, DHO))).toEqual(
      expect.arrayContaining([...EVERYONE, OF_B, OF_NOBODY]),
    );
    expect(namesOf(await listOf({ unit: UNIT_B_ID }, DHO))).toEqual([OF_B]);
    const unassigned = await listOf({ unit: 'unassigned' }, DHO);
    expect(namesOf(unassigned)).toContain(OF_NOBODY);
    expect(unassigned.people.map(({ responsibleUnit }) => responsibleUnit)).toEqual(
      unassigned.people.map(() => ({ kind: 'unassigned' })),
    );
  });

  it("never shows or counts another unit's people to a unit, whatever it asks for (BEH-002)", async () => {
    for (const unit of [UNIT_A_ID, 'unassigned']) {
      const list = await listOf({ unit }, UNIT_B);

      expect(list).toMatchObject({ people: [], total: 0, counts: { people: 0, incomplete: 0 } });
    }
    expect(namesOf(await listOf({}, UNIT_B))).toEqual([OF_B]);
  });

  it.each([
    ['a level that is none', { level: 'severe' }],
    ['a village code that is none', { village: 'บ้านธารสอง' }],
    ['a name, which is never in an address', { name: 'กานดา' }],
  ])('refuses %s', async (_, filters) => {
    const response = await read(`${REGISTRY}/people?${new URLSearchParams(filters)}`, UNIT_A);

    expect(response.status).toBe(400);
  });
});

describe('the order of the list (#1 story 63)', () => {
  it.each<[string, string, string[]]>([
    ['name', 'asc', [COMPLETE, NONE, BARE, ACTIVE, UNKNOWN]],
    ['name', 'desc', [UNKNOWN, ACTIVE, BARE, NONE, COMPLETE]],
    // 76, 82, 86 (87 on the 25th) and 90 as a relative said; nobody knows how old the last is.
    ['age', 'asc', [NONE, COMPLETE, UNKNOWN, ACTIVE, BARE]],
    ['age', 'desc', [ACTIVE, UNKNOWN, COMPLETE, NONE, BARE]],
    // Those of one village by name, whichever way the villages go.
    ['village', 'asc', [COMPLETE, BARE, UNKNOWN, NONE, ACTIVE]],
    ['village', 'desc', [ACTIVE, NONE, COMPLETE, BARE, UNKNOWN]],
    // The most dependent first. Assessment Unknown and Not Assessed are never among the levels.
    ['level', 'asc', [COMPLETE, NONE, ACTIVE, UNKNOWN, BARE]],
    ['level', 'desc', [ACTIVE, NONE, COMPLETE, UNKNOWN, BARE]],
  ])('goes by %s, %s, with whoever it is not known of last', async (sort, order, names) => {
    expect(namesOf(await listOf({ sort, order }))).toEqual(names);
  });

  it('comes fifty at a time, each person once, with how many there are in all', async () => {
    // Put in place, not registered: fifty-two registrations can outlast the test's time limit.
    for (let index = 1; index <= 52; index += 1) {
      const personId = `page-of-${index}`;
      await insertPersonWithoutResidence(env.DB, personId, `พวงทอง สมมติคนที่${index}`);
      await recordResponsibleUnit(env.DB, personId, UNIT_D_ID);
    }
    // All of unknown age, so that only what breaks the tie keeps the pages apart.
    const inAge = { unit: UNIT_D_ID, sort: 'age' };
    const first = await listOf(inAge, DHO);
    const second = await listOf({ ...inAge, page: '2' }, DHO);
    const beyond = await listOf({ ...inAge, page: '3' }, DHO);

    expect([first, second, beyond].map(({ people }) => people.length)).toEqual([50, 2, 0]);
    expect([first, second, beyond].map(({ total }) => total)).toEqual([52, 52, 52]);
    expect(new Set([...namesOf(first), ...namesOf(second)]).size).toBe(52);
  });
});

describe('the order of Thai names (#110)', () => {
  const of = (serviceUnitId: string) => ({ responsibleUnit: { kind: 'unit', serviceUnitId } });
  const NAMES = [
    { nameTitle: 'nai', givenName: 'สมศรี', familyName: 'ทดสอบ' },
    { givenName: 'ไพร', familyName: 'ทดสอบ' },
    { nameTitle: 'nangsao', givenName: 'ขวัญ', familyName: 'ทดสอบ' },
    { nameTitle: 'nang', givenName: 'แก้ว', familyName: 'สมมติ' },
    { nameTitle: 'nai', givenName: 'แก้ว', familyName: 'เกตุทดลอง' },
    { nameTitle: 'nang', givenName: 'เกศ' },
    { nameTitle: 'dekying', givenName: 'กมล', familyName: 'ทดสอบ' },
  ];

  it('goes by given name and then family name as a dictionary does, whatever the Name Title', async () => {
    for (const name of NAMES) await register(name.givenName, { ...of(UNIT_E_ID), ...name }, DHO);

    expect(namesOf(await listOf({ unit: UNIT_E_ID }, DHO))).toEqual([
      'เด็กหญิง กมล ทดสอบ',
      'นาง เกศ',
      'นาย แก้ว เกตุทดลอง',
      'นาง แก้ว สมมติ',
      'นางสาว ขวัญ ทดสอบ',
      'ไพร ทดสอบ',
      'นาย สมศรี ทดสอบ',
    ]);
  });

  it('gives the parts of each name, and the name alone for one recorded before it had parts', async () => {
    const whole = 'นางขจี สมมติก่อนแยก';
    await insertPersonWithoutResidence(env.DB, 'before-parts', whole);
    await recordResponsibleUnit(env.DB, 'before-parts', UNIT_F_ID);
    await register('มาลี', { ...of(UNIT_F_ID), nameTitle: 'nang' }, DHO);

    expect(
      (await listOf({ unit: UNIT_F_ID }, DHO)).people.map(({ fullName, nameParts }) => [
        fullName,
        nameParts,
      ]),
    ).toEqual([
      // As it was written, title and all: nothing takes the title off it.
      [whole, null],
      ['นาง มาลี', { nameTitle: 'nang', givenName: 'มาลี', familyName: null }],
    ]);
  });

  // Characterization: the Person ID broke ties before the order was a dictionary's (#12).
  it('turns the page between two of the same name with neither lost nor shown twice', async () => {
    const twin = { ...of(UNIT_G_ID), nameTitle: 'nang', familyName: 'สมมติคู่แฝด' };
    for (let index = 1; index <= 49; index += 1) {
      await insertPersonWithoutResidence(env.DB, `before-twins-${index}`, `กลอยใจ คนที่${index}`);
      await recordResponsibleUnit(env.DB, `before-twins-${index}`, UNIT_G_ID);
    }
    for (const year of [1940, 1950]) {
      await register('ขจี', { ...twin, dateOfBirth: { precision: 'year', year } }, DHO);
    }
    const page = async (number: string) =>
      (await listOf({ unit: UNIT_G_ID, page: number }, DHO)).people;
    const [first, second] = [await page('1'), await page('2')];

    expect([first.length, second.length]).toEqual([50, 1]);
    const twins = [...first, ...second].filter((one) => one.fullName === 'นาง ขจี สมมติคู่แฝด');
    expect(twins.map(({ age }) => (age as { years: number }).years).sort()).toEqual([76, 86]);
    expect(new Set([...first, ...second].map(({ fullName }) => fullName)).size).toBe(50);
  });
});

/** The list kept to a name too: it goes in the body, and the rest in the address. */
const searchFor = (name: string, filters: Record<string, string> = {}, headers = UNIT_A) =>
  send(`${REGISTRY}/people/list?${new URLSearchParams(filters)}`, headers, { name });

async function foundFor(...asked: Parameters<typeof searchFor>): Promise<PeopleList> {
  const response = await searchFor(...asked);
  expect(response.status).toBe(200);
  return (await response.json()) as PeopleList;
}

describe('looking for a name in the list (#1 story 65)', () => {
  it('keeps to whom the name answers, by the rules a search before registering goes by', async () => {
    // Part of the family name, its tone mark left out or not; a Name Title typed before the name.
    expect(namesOf(await foundFor('ไมประเมิน'))).toEqual([BARE]);
    expect(namesOf(await foundFor('สมมติครบ'))).toEqual([COMPLETE]);
    expect(namesOf(await foundFor('นางขจร'))).toEqual([NONE]);
    expect(await foundFor('ไม่มีชื่อนี้')).toMatchObject({ people: [], total: 0 });
  });

  it('goes with the filters, the order and the figures', async () => {
    const list = await foundFor('สมมติ', { subdistrict: RIVER, sort: 'age', order: 'desc' });

    expect(namesOf(list)).toEqual([UNKNOWN, COMPLETE, NONE, BARE]);
    expect(list.counts).toMatchObject({ people: 4, deviceDependent: 1, adlNotAssessed: 1 });
  });

  it("finds nobody of another unit's, and counts none (BEH-002)", async () => {
    expect(await foundFor('กานดา', {}, UNIT_B)).toMatchObject({
      people: [],
      counts: { people: 0 },
    });
  });

  it('refuses a search for nothing', async () => {
    expect((await searchFor('  ')).status).toBe(400);
  });
});

describe('a read of the list is recorded (BEH-047, BEH-051)', () => {
  it('holds what the list was kept to, and that a name was looked for but not which', async () => {
    await foundFor('ดวงใจ', { level: 'bed_bound' }, UNIT_C);

    const response = await send(`${BASE}/api/audit/search`, ADMIN, {
      filters: { action: 'person.list', actorId: UNIT_C_STAFF_ID },
    });

    expect(response.status).toBe(200);
    const { entries } = (await response.json()) as { entries: { details: unknown }[] };
    expect(entries.map(({ details }) => details)).toContainEqual({
      list: 'people',
      filters: { page: 1, sort: 'name', order: 'asc', level: 'bed_bound', by: 'name' },
      resultCount: 1,
    });
    expect(JSON.stringify(entries)).not.toContain('ดวงใจ');
  });

  it('is refused to a System Administrator, with a name or without', async () => {
    expect((await read(`${REGISTRY}/people`, ADMIN)).status).toBe(403);
    expect((await searchFor('กานดา', {}, ADMIN)).status).toBe(403);
  });
});

describe('who stays on the list (#1 stories 69 and 118)', () => {
  const PLACE = { unit: 'unassigned' };
  const registered = (fullName: string, over = {}) =>
    register(fullName, { responsibleUnit: { kind: 'unassigned' }, ...over }, DHO);
  const row = async (fullName: string, filters = {}) =>
    (await listOf({ ...PLACE, ...filters }, DHO)).people.find(
      (person) => person.fullName === fullName,
    );

  // Characterization: the flags were on the list before its filters were (#14, #55).
  it('keeps those something waits to be decided about, with their flag, whatever it is kept to', async () => {
    const twice = 'ผกา สมมติอาจซ้ำ';
    await registered(twice, { dateOfBirth: { precision: 'year', year: 1940 } });
    await registered(twice, { dateOfBirth: { precision: 'year', year: 1940 } });
    const questioned = 'ฝนทิพย์ สมมติรอตรวจ';
    await registered(questioned, { location: { ...AT_THE_RIVER, longitude: 0.15 } });

    const { people } = await listOf({ ...PLACE, level: 'bed_bound', incomplete: 'yes' }, DHO);

    expect(
      people.filter(({ fullName }) => fullName === twice).map((one) => one.possibleDuplicate),
    ).toContain(true);
    expect((await row(questioned, { level: 'bed_bound' }))?.dataQualityReviews).toEqual([
      'registry.village_location_mismatch',
    ]);
  });

  // Characterization: the list held only the Active, not Deceased, before its figures did (#12).
  it.each([
    ['moved out', { kind: 'registration', status: 'moved_out', reason: 'ย้ายไปอยู่กับญาติ' }],
    ['inactive', { kind: 'registration', status: 'inactive', reason: 'ไม่มีเหตุให้อยู่' }],
    [
      'registered in error',
      { kind: 'registration', status: 'registered_in_error', reason: 'ผิดคน' },
    ],
    ['deceased', { kind: 'vital', status: 'deceased' }],
  ] as const)('leaves out of the list and every figure one who is %s', async (what, change) => {
    const fullName = `พิกุล สมมติพ้นรายชื่อ ${what}`;
    await registered(fullName);
    const before = (await listOf(PLACE, DHO)).counts;
    expect(await row(fullName)).toBeDefined();

    await recordStatus(env.DB, fullName, change);

    expect(await row(fullName)).toBeUndefined();
    expect((await listOf(PLACE, DHO)).counts).toEqual({
      ...before,
      people: Number(before.people) - 1,
      incomplete: Number(before.incomplete) - 1,
      deviceNotRecorded: Number(before.deviceNotRecorded) - 1,
    });
  });

  it('keeps one with no Residence, last by village, and says a village leaves them out', async () => {
    const fullName = 'กอบแก้ว สมมติไม่มีที่อยู่';
    const handle = await registered(fullName);
    const { seen } = (await (
      await read(`${REGISTRY}/people/${handle}/death-consequences`, DHO)
    ).json()) as { seen: string };
    await record(
      handle,
      'death',
      { diedOn: '2026-12-15', source: 'family_or_health_volunteer', seen },
      DHO,
    );
    await record(handle, 'death-correction', { reason: 'บันทึกผิดคน' }, DHO);

    const order = namesOf(await listOf({ ...PLACE, sort: 'village', order: 'desc' }, DHO));

    expect(order.at(-1)).toBe(fullName);
    expect((await row(fullName))?.village).toBeNull();
    expect((await listOf({ ...PLACE, village: RIVER_1 }, DHO)).leftOut).toEqual({ residence: 1 });
  });
});
