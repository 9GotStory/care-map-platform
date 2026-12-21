import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ModuleActivationStatus } from '@shared/schemas/modules';
import { createApp, type AppDependencies } from './app';
import { MODULES } from './modules';
import { seedAccount } from './test/accounts';
import { recordEnrollment } from './test/flood';
import { recordMembership, recordStatus, registeringAnyway } from './test/registry';

/**
 * A Flood Event's list (#28; Spec #2), through the Worker HTTP API against Local D1.
 * Synthetic Data only (ADR-0018): every name, number, code and position is made up, in a
 * synthetic district that is not Song (BEH-058).
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const EVENTS = `${BASE}/api/modules/flood/events`;
const NOW = Date.parse('2026-12-15T03:00:00.000Z');

const as = (subject: string) => ({ 'X-Test-Identity': `test|${subject}`, 'X-Test-Session': 's1' });
const COORDINATOR = as('list-coordinator');
const DHO = as('list-dho');
const UNIT_A = as('list-unit-a');
const UNIT_B = as('list-unit-b');
const ADMIN = as('list-admin');

const UNIT_A_ID = 'SU-T28-A';
const UNIT_B_ID = 'SU-T28-B';

const dependencies: AppDependencies = {
  now: () => NOW,
  modules: MODULES,
  moduleStatuses: {
    read: async () =>
      new Map<string, ModuleActivationStatus>([
        ['registry', 'activated'],
        ['flood', 'activated'],
      ]),
  },
};

type Headers = Record<string, string>;

const read = (url: string, headers: Headers, extra: AppDependencies = {}) =>
  createApp({ ...dependencies, ...extra }).request(url, { headers }, env);

function send(url: string, headers: Headers, body: unknown, extra: AppDependencies = {}) {
  return createApp({ ...dependencies, ...extra }).request(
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

/** The synthetic subdistricts, each with its villages by number. */
const PLACES = [
  { code: '990180', name: 'ทดสอบคลอง', villages: ['บ้านคลองหนึ่ง', 'บ้านคลองสอง', 'บ้านคลองสาม'] },
  { code: '990184', name: 'ทดสอบฝาย', villages: ['บ้านฝายหนึ่ง', 'บ้านฝายสอง', 'บ้านฝายสาม'] },
  { code: '990183', name: 'ทดสอบลำธาร', villages: ['บ้านธารหนึ่ง', 'บ้านธารสอง', 'บ้านธารสาม'] },
  { code: '990182', name: 'ทดสอบหนอง', villages: ['บ้านหนองหนึ่ง', 'บ้านหนองสอง'] },
  { code: '990181', name: 'ทดสอบบึง', villages: ['บ้านบึงหนึ่ง', 'บ้านบึงสอง', 'บ้านบึงสาม'] },
  { code: '990186', name: 'ทดสอบวัง', villages: ['บ้านวังหนึ่ง', 'บ้านวังสอง', 'บ้านวังสาม', 'บ้านวังสี่'] },
] as const;
const VILLAGE_1 = '99018001';
/** Where the people of the membership tests live. */
const WHO_VILLAGE = '99018002';
/** A village no test's main event covers. */
const OTHER_VILLAGE = '99018101';
/** Where the list is long enough for two pages. */
const LONG_VILLAGE = '99018102';
/** Where the empty-list tests look. */
const EMPTY_VILLAGE = '99018103';

beforeAll(async () => {
  for (const [index, subject, roles, permissionSets] of [
    [1, 'list-coordinator', [{ role: 'district_health_office_staff' }], ['event_coordinator']],
    [2, 'list-dho', [{ role: 'district_health_office_staff' }], []],
    [3, 'list-unit-a', [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }], []],
    [4, 'list-unit-b', [{ role: 'service_unit_staff', serviceUnitId: UNIT_B_ID }], []],
    [5, 'list-admin', [{ role: 'system_administrator' }], ['audit_viewer']],
  ] as const) {
    await seedAccount(env.DB, {
      userId: `0b9f6a2e-0000-4000-8000-0000000028a${index}`,
      displayName: `ผู้ใช้สมมติ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [...roles],
      permissionSets: [...permissionSets],
    });
  }
  const masterData = async (path: string, body: unknown) =>
    expect((await send(`${REGISTRY}/master-data${path}`, ADMIN, body)).status).toBe(201);
  for (const { code, name, villages } of PLACES) {
    await masterData('/subdistricts', { code, name });
    for (const [index, village] of villages.entries()) {
      await masterData('/villages', {
        subdistrictCode: code,
        villageNumber: index + 1,
        name: village,
      });
    }
  }
  for (const serviceUnitId of [UNIT_A_ID, UNIT_B_ID]) {
    await masterData('/service-units', {
      serviceUnitId,
      name: `หน่วยทดสอบ ${serviceUnitId}`,
      kind: 'health_promoting_hospital',
    });
  }
});

/** Registers a Person as this staff member; every other fact is sound unless a test says otherwise. */
async function register(
  headers: Headers,
  fullName: string,
  over: { houseNumber: string; villageCode?: string; location?: unknown } & Record<string, unknown>,
): Promise<string> {
  const { houseNumber, villageCode = VILLAGE_1, location, ...rest } = over;
  const response = await registeringAnyway((body) => send(`${REGISTRY}/people`, headers, body), {
    fullName,
    sex: 'female',
    dateOfBirth: { precision: 'date', date: '1944-12-01' },
    dwelling: { houseNumber, villageCode, ...(location ? { location } : {}) },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 3, carriedOutOn: '2026-12-13' },
    ...rest,
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

/** Records one fact of a Person already registered. */
async function record(headers: Headers, handle: string, fact: string, body: unknown = {}) {
  expect((await send(`${REGISTRY}/people/${handle}/${fact}`, headers, body)).status).toBe(201);
}

/** Closes every open event, as closing will (#37). Test arrangement only: nothing closes one yet. */
const closeAll = () =>
  env.DB.prepare(
    "UPDATE flood_event SET closed_at = '2026-12-15T02:30:00.000Z', closed_by = 'test' WHERE closed_at IS NULL",
  ).run();

/** Declares a Flood Event over these villages, and returns its ID. */
async function declare(villageCodes: string[], name = 'น้ำท่วมสมมติ'): Promise<string> {
  const response = await send(EVENTS, COORDINATOR, {
    name,
    startedAt: '2026-12-14T23:00:00.000Z',
    area: { subdistrictCodes: [], villageCodes },
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { eventId: string }).eventId;
}

interface EventList {
  event: Record<string, unknown>;
  people: ({ handle: string; fullName: string } & Record<string, unknown>)[];
  page: number;
  pageSize: number;
  total: number;
  dwellingsNotAssessed: number;
  statusCounts: Record<string, number>;
  unassigned: number | null;
  unassignedNotListed: number | null;
  overview: { units: unknown[]; villages: unknown[] } | null;
  map: {
    places: { longitude: number; people: { page: number; orderNumber: number | null }[] }[];
    unplaced: { dwellings: number; orderNumbers: number[] };
  };
  loadedAt: string;
}

async function listOf(
  eventId: string,
  headers: Headers,
  page = 1,
  filters: Record<string, string> = {},
): Promise<EventList> {
  const query = new URLSearchParams({ page: String(page), ...filters });
  const response = await read(`${EVENTS}/${eventId}/people?${query}`, headers);
  expect(response.status).toBe(200);
  return (await response.json()) as EventList;
}

async function codeOf(response: Response) {
  return ((await response.json()) as { error: { code: string } }).error.code;
}

beforeEach(async () => {
  await closeAll();
});

describe("a row of a Flood Event's list holds what is needed to act (Spec #2 story 19)", () => {
  it('gives a Person with everything recorded', async () => {
    const handle = await register(UNIT_A, 'นางสมมติ คลองครบถ้วน', {
      houseNumber: '28/1',
      location: { state: 'verified', latitude: 0.05, longitude: 0.0625, accuracyMeters: 8 },
    });
    await record(UNIT_A, handle, 'devices', { device: 'oxygen_concentrator' });
    await record(UNIT_A, handle, 'caregivers', {
      who: { name: 'นายสมมติ ผู้ดูแล' },
      role: 'child',
      primary: true,
    });
    const page = (await (await read(`${REGISTRY}/people/${handle}`, UNIT_A)).json()) as {
      person: { caregivers: { handle: string }[] };
    };
    await record(UNIT_A, handle, 'contact-numbers', {
      owner: { kind: 'member', handle: page.person.caregivers[0]?.handle },
      number: '0810000128',
    });
    const eventId = await declare([VILLAGE_1]);

    const { people, total } = await listOf(eventId, UNIT_A);

    expect(total).toBe(1);
    expect(people).toEqual([
      {
        handle: expect.any(String) as string,
        personKey: expect.any(String) as string,
        fullName: 'นางสมมติ คลองครบถ้วน',
        age: { years: 82, basis: 'date' },
        houseNumber: '28/1',
        village: { code: VILLAGE_1, villageNumber: 1, name: 'บ้านคลองหนึ่ง' },
        subdistrictName: 'ทดสอบคลอง',
        location: { state: 'verified', latitude: 0.05, longitude: 0.0625, accuracyMeters: 8 },
        responsibleUnit: {
          kind: 'unit',
          serviceUnitId: UNIT_A_ID,
          name: `หน่วยทดสอบ ${UNIT_A_ID}`,
        },
        medicalDeviceDependency: { state: 'recorded', devices: ['oxygen_concentrator'] },
        caregiver: {
          state: 'recorded',
          primary: { role: 'child', contactNumbers: ['0810000128'] },
        },
        eligible: true,
        enrollment: 'not_enrolled',
        dwellingAssessment: 'not_assessed',
        // No criteria are in force in this suite, so the list is not ordered by urgency.
        orderNumber: null,
        priority: { state: 'not_calculable', reasons: ['no_criteria'], criteriaVersion: null },
        priorityOverride: null,
        plannedEvacuationLocation: null,
        evacuationStatus: { status: 'not_contacted', version: 0, recorded: null },
        // Its subdistrict has no configured boundary, so a position anywhere is questioned (#17).
        dataQualityReviews: ['registry.village_location_mismatch'],
      },
    ]);
  });

  describe('keeps each gap as what it is', () => {
    const VILLAGE = '99018403';
    const row = async (fullName: string) => {
      const { people } = await listOf(await declare([VILLAGE]), UNIT_A);
      return people.find((person) => person.fullName === fullName);
    };

    it('tells nothing recorded from a fact recorded as none', async () => {
      const bare = 'นางสมมติ ยังไม่บันทึก';
      const told = 'นายสมมติ บันทึกว่าไม่มี';
      await register(UNIT_A, bare, { houseNumber: '1', villageCode: VILLAGE });
      const handle = await register(UNIT_A, told, { houseNumber: '2', villageCode: VILLAGE });
      await record(UNIT_A, handle, 'no-caregiver');
      await record(UNIT_A, handle, 'no-device');

      expect(await row(bare)).toMatchObject({
        location: { state: 'none' },
        medicalDeviceDependency: { state: 'not_recorded' },
        caregiver: { state: 'not_recorded' },
        plannedEvacuationLocation: null,
        evacuationStatus: { status: 'not_contacted', version: 0, recorded: null },
      });
      await closeAll();
      expect(await row(told)).toMatchObject({
        medicalDeviceDependency: { state: 'none' },
        caregiver: { state: 'no_caregiver' },
      });
    });

    it('says when the caregiver recorded is not set as the Primary Caregiver', async () => {
      const fullName = 'นางสมมติ ไม่มีผู้ดูแลหลัก';
      const handle = await register(UNIT_A, fullName, { houseNumber: '3', villageCode: VILLAGE });
      await record(UNIT_A, handle, 'caregivers', {
        who: { name: 'นางสมมติ เพื่อนบ้าน' },
        role: 'neighbour_or_other',
        primary: false,
      });

      expect((await row(fullName))?.caregiver).toEqual({ state: 'recorded', primary: null });
    });

    it('gives the age by Date of Birth, else as recorded, else as unknown', async () => {
      for (const [houseNumber, fullName, over, age] of [
        [
          '4',
          'นางสมมติ อายุตามบันทึก',
          {
            dateOfBirth: { precision: 'unknown' },
            recordedAge: { years: 80, asOf: '2026-12-01', source: 'a_relative' },
          },
          expect.objectContaining({ years: 80 }) as unknown,
        ],
        ['5', 'นายสมมติ ไม่ทราบอายุ', { dateOfBirth: { precision: 'unknown' } }, null],
      ] as const) {
        await register(UNIT_A, fullName, { houseNumber, villageCode: VILLAGE, ...over });
        expect((await row(fullName))?.age).toEqual(age);
        await closeAll();
      }
    });

    it('flags a Person whose data waits for review, and keeps them on the list (Spec #4 story 46)', async () => {
      const fullName = 'นางสมมติ รอทบทวนข้อมูล';
      await register(UNIT_A, fullName, {
        houseNumber: '7',
        villageCode: VILLAGE,
        // Outside the village's subdistrict, so the village is questioned.
        location: { state: 'unverified', latitude: 0.05, longitude: 0.15 },
      });

      expect((await row(fullName))?.dataQualityReviews).toEqual([
        'registry.village_location_mismatch',
      ]);
    });

    it('marks a location nobody verified', async () => {
      const fullName = 'นางสมมติ พิกัดยังไม่ยืนยัน';
      await register(UNIT_A, fullName, {
        houseNumber: '6',
        villageCode: VILLAGE,
        location: { state: 'unverified', latitude: 0.07, longitude: 0.08 },
      });

      expect((await row(fullName))?.location).toEqual({
        state: 'unverified',
        latitude: 0.07,
        longitude: 0.08,
      });
    });
  });
});

describe('who is on the list (Spec #2, Domain model: the event list)', () => {
  let eventId: string;
  beforeEach(async () => {
    eventId = await declare([WHO_VILLAGE]);
  });
  const namesOf = async (headers: Headers = UNIT_A) =>
    (await listOf(eventId, headers)).people.map(({ fullName }) => fullName);
  const rowOf = async (fullName: string) =>
    (await listOf(eventId, UNIT_A)).people.find((row) => row.fullName === fullName);
  /** Takes the Person out of the only Vulnerability Group registration put them in. */
  const endMembership = (fullName: string) =>
    recordMembership(env.DB, fullName, {
      group: 'bed_bound',
      state: 'ended',
      effectiveFrom: '2026-12-14',
    });

  it('holds someone in a Vulnerability Group, and nobody who is in none and relies on no device', async () => {
    await register(UNIT_A, 'นางสมมติ อยู่ในกลุ่ม', { houseNumber: '1', villageCode: WHO_VILLAGE });
    await register(UNIT_A, 'นายสมมติ พ้นกลุ่มแล้ว', { houseNumber: '2', villageCode: WHO_VILLAGE });
    await endMembership('นายสมมติ พ้นกลุ่มแล้ว');

    const names = await namesOf();

    expect(names).toContain('นางสมมติ อยู่ในกลุ่ม');
    expect(names).not.toContain('นายสมมติ พ้นกลุ่มแล้ว');
  });

  it('holds someone who relies on a medical device, in a Vulnerability Group or not', async () => {
    const handle = await register(UNIT_A, 'นางสมมติ ใช้อุปกรณ์อย่างเดียว', {
      houseNumber: '3',
      villageCode: WHO_VILLAGE,
    });
    await endMembership('นางสมมติ ใช้อุปกรณ์อย่างเดียว');
    expect(await namesOf()).not.toContain('นางสมมติ ใช้อุปกรณ์อย่างเดียว');

    await record(UNIT_A, handle, 'devices', { device: 'oxygen_concentrator' });

    expect(await rowOf('นางสมมติ ใช้อุปกรณ์อย่างเดียว')).toMatchObject({
      eligible: true,
      enrollment: 'not_enrolled',
      dwellingAssessment: 'not_assessed',
    });
  });

  it('holds someone under Flood enrollment who is not eligible, until that enrollment ends', async () => {
    const from = '2026-12-01T00:00:00.000Z';
    for (const [houseNumber, fullName, to] of [
      ['4', 'นางสมมติ อยู่ในโมดูล', undefined],
      ['5', 'นายสมมติ ออกจากโมดูล', '2026-12-10T00:00:00.000Z'],
    ] as const) {
      await register(UNIT_A, fullName, { houseNumber, villageCode: WHO_VILLAGE });
      await endMembership(fullName);
      await recordEnrollment(env.DB, fullName, { from, to });
    }

    expect(await rowOf('นางสมมติ อยู่ในโมดูล')).toMatchObject({
      eligible: false,
      enrollment: 'enrolled',
    });
    expect(await namesOf()).not.toContain('นายสมมติ ออกจากโมดูล');
  });

  const from = '2026-12-15T01:00:00.000Z';
  /** Registers a Person, then takes them out of the Active, not Deceased Persons of the registry. */
  async function registerThen(
    fullName: string,
    houseNumber: string,
    change: Parameters<typeof recordStatus>[2],
    villageCode = WHO_VILLAGE,
  ) {
    await register(UNIT_A, fullName, { houseNumber, villageCode });
    await recordStatus(env.DB, fullName, change);
  }

  it.each([
    ['Inactive', 'inactive', '6'],
    ['Moved Out', 'moved_out', '7'],
  ] as const)(
    'leaves out someone %s, unless they hold an Emergency Enrollment in this event',
    async (_label, status, houseNumber) => {
      const fullName = `นางสมมติ ฉุกเฉิน ${status}`;
      await registerThen(fullName, houseNumber, { kind: 'registration', status });
      expect(await namesOf()).not.toContain(fullName);

      await recordEnrollment(env.DB, fullName, { from, eventId });

      expect(await rowOf(fullName)).toMatchObject({
        enrollment: 'emergency',
        dwellingAssessment: 'not_assessed',
        priority: { state: 'not_calculable' },
      });
    },
  );

  // Product Owner, 2026-12-15 (#28): neither is anyone left to evacuate.
  it.each([
    ['Deceased', { kind: 'vital', status: 'deceased' }, '8'],
    ['Registered in Error', { kind: 'registration', status: 'registered_in_error' }, '9'],
  ] as const)(
    'leaves out someone %s, Emergency Enrollment or not',
    async (_label, change, houseNumber) => {
      const fullName = `นายสมมติ ฉุกเฉิน ${change.status}`;
      await registerThen(fullName, houseNumber, change);
      await recordEnrollment(env.DB, fullName, { from, eventId });

      expect(await namesOf()).not.toContain(fullName);
    },
  );

  it('keeps an Emergency Enrollment to its own event and to the area', async () => {
    const otherEvent = await declare([OTHER_VILLAGE], 'น้ำท่วมอีกแห่ง');
    const inactive = { kind: 'registration', status: 'inactive' } as const;
    await registerThen('นางสมมติ ฉุกเฉินเหตุการณ์อื่น', '10', inactive);
    await recordEnrollment(env.DB, 'นางสมมติ ฉุกเฉินเหตุการณ์อื่น', { from, eventId: otherEvent });
    await registerThen('นายสมมติ ฉุกเฉินนอกพื้นที่', '11', inactive, OTHER_VILLAGE);
    await recordEnrollment(env.DB, 'นายสมมติ ฉุกเฉินนอกพื้นที่', { from, eventId });

    const names = await namesOf();

    expect(names).not.toContain('นางสมมติ ฉุกเฉินเหตุการณ์อื่น');
    expect(names).not.toContain('นายสมมติ ฉุกเฉินนอกพื้นที่');
  });

  it('marks an Active Person found during the event as an Emergency Enrollment, once', async () => {
    await register(UNIT_A, 'นางสมมติ พบระหว่างเหตุการณ์', {
      houseNumber: '12',
      villageCode: WHO_VILLAGE,
    });
    await recordEnrollment(env.DB, 'นางสมมติ พบระหว่างเหตุการณ์', { from, eventId });

    expect(await rowOf('นางสมมติ พบระหว่างเหตุการณ์')).toMatchObject({ enrollment: 'emergency' });
    expect((await namesOf()).filter((name) => name === 'นางสมมติ พบระหว่างเหตุการณ์')).toHaveLength(1);
  });
});

describe('the list as it is read (Spec #2 stories 28 and 31)', () => {
  const houseNumbersOf = ({ people }: EventList) =>
    people.map(({ village, houseNumber }) => [
      (village as { villageNumber: number }).villageNumber,
      houseNumber,
    ]);

  // Product Owner, 2026-12-15 (#28): no order of urgency until its criteria exist (OI-25, #31).
  it('goes by village, then by house number as a number', async () => {
    const villages = ['99018201', '99018202'];
    for (const [houseNumber, village] of [
      ['10', 0],
      ['9/2', 1],
      ['2', 0],
      ['9/10', 1],
      ['1/1', 1],
    ] as const) {
      await register(UNIT_A, `นางสมมติ เรียง ${houseNumber}`, {
        houseNumber,
        villageCode: villages[village],
      });
    }

    const list = await listOf(await declare(villages), UNIT_A);

    expect(houseNumbersOf(list)).toEqual([
      [1, '2'],
      [1, '10'],
      [2, '1/1'],
      [2, '9/2'],
      [2, '9/10'],
    ]);
  });

  it('comes fifty at a time with how many there are in all, each person once', async () => {
    for (let house = 1; house <= 101; house += 1) {
      await register(UNIT_A, `นายสมมติ ยาว ${house}`, {
        houseNumber: String(house),
        villageCode: LONG_VILLAGE,
        // Born in different years, so none is stopped as a possible duplicate of the rest.
        dateOfBirth: { precision: 'year', year: 1900 + house },
        ...(house === 1 || house === 101
          ? { location: { state: 'unverified', latitude: 0.05, longitude: house / 1000 } }
          : {}),
      });
    }
    const eventId = await declare([LONG_VILLAGE]);

    const pages = [
      await listOf(eventId, UNIT_A, 1),
      await listOf(eventId, UNIT_A, 2),
      await listOf(eventId, UNIT_A, 3),
    ];

    expect(pages.map(({ page, pageSize, total }) => [page, pageSize, total])).toEqual([
      [1, 50, 101],
      [2, 50, 101],
      [3, 50, 101],
    ]);
    expect(pages.flatMap(houseNumbersOf).map(([, houseNumber]) => houseNumber)).toEqual(
      Array.from({ length: 101 }, (_, index) => String(index + 1)),
    );
    // The map covers everyone on every page, and says which page each is on (#32, story 60).
    for (const { map } of pages) {
      expect(map.unplaced).toEqual({ dwellings: 99, orderNumbers: [] });
      expect(
        map.places.map(({ longitude, people }) => [
          longitude,
          people.map(({ page, orderNumber }) => [page, orderNumber]),
        ]),
      ).toEqual([
        [0.001, [[1, null]]],
        [0.101, [[3, null]]],
      ]);
    }
  });

  it('names the event and says when it was read', async () => {
    const eventId = await declare([EMPTY_VILLAGE], 'น้ำท่วมมีชื่อ');

    expect(await listOf(eventId, UNIT_A)).toMatchObject({
      event: {
        eventId,
        name: 'น้ำท่วมมีชื่อ',
        area: 'ต.ทดสอบบึง ม.3 บ้านบึงสาม',
        startedAt: expect.any(String) as unknown,
      },
      loadedAt: '2026-12-15T03:00:00.000Z',
    });
  });

  it('says how many Dwellings are Not Assessed, even when nobody there is on the list', async () => {
    const eventId = await declare([EMPTY_VILLAGE]);
    expect(await listOf(eventId, UNIT_A)).toMatchObject({
      people: [],
      total: 0,
      dwellingsNotAssessed: 0,
    });

    for (const [houseNumber, fullName] of [
      ['1', 'นางสมมติ ไม่เข้าเกณฑ์หนึ่ง'],
      ['2', 'นายสมมติ ไม่เข้าเกณฑ์สอง'],
    ] as const) {
      await register(UNIT_A, fullName, { houseNumber, villageCode: EMPTY_VILLAGE });
      await recordMembership(env.DB, fullName, {
        group: 'bed_bound',
        state: 'ended',
        effectiveFrom: '2026-12-14',
      });
    }

    expect(await listOf(eventId, UNIT_A)).toMatchObject({
      people: [],
      total: 0,
      dwellingsNotAssessed: 2,
    });
  });

  it('counts a Dwelling several people live at once', async () => {
    const eventId = await declare([WHO_VILLAGE]);
    const before = (await listOf(eventId, UNIT_A)).dwellingsNotAssessed;
    await register(UNIT_A, 'นางสมมติ บ้านเดียวกันหนึ่ง', { houseNumber: '20', villageCode: WHO_VILLAGE });
    const options = await read(`${REGISTRY}/dwellings?village=${WHO_VILLAGE}`, UNIT_A);
    const { dwellings } = (await options.json()) as {
      dwellings: { handle: string; houseNumber: string }[];
    };
    const shared = dwellings.find(({ houseNumber }) => houseNumber === '20');
    await register(UNIT_A, 'นายสมมติ บ้านเดียวกันสอง', {
      houseNumber: '20',
      dwelling: { handle: shared?.handle },
    });

    expect((await listOf(eventId, UNIT_A)).dwellingsNotAssessed).toBe(before + 1);
  });

  it.each(['0', 'x', '1.5'])('refuses page %s', async (page) => {
    const eventId = await declare([EMPTY_VILLAGE]);

    const response = await read(`${EVENTS}/${eventId}/people?page=${page}`, UNIT_A);

    expect(response.status).toBe(400);
    expect(await codeOf(response)).toBe('VALIDATION_ERROR');
  });
});

describe('whose people a list shows (BEH-002; Spec #2 stories 14, 15 and 17)', () => {
  const VILLAGES = ['99018301', '99018302'];
  beforeAll(async () => {
    await register(UNIT_A, 'นางสมมติ ของหน่วยเอ', { houseNumber: '1', villageCode: VILLAGES[0] });
    await register(UNIT_B, 'นายสมมติ ของหน่วยบี', { houseNumber: '2', villageCode: VILLAGES[0] });
    await register(DHO, 'นางสมมติ ไม่มีหน่วย', {
      houseNumber: '3',
      villageCode: VILLAGES[0],
      responsibleUnit: { kind: 'unassigned' },
    });
  });
  const seenBy = async (headers: Headers, villages = VILLAGES) => {
    const { people, total, dwellingsNotAssessed } = await listOf(await declare(villages), headers);
    return { names: people.map(({ fullName }) => fullName), total, dwellingsNotAssessed };
  };

  it.each([
    ['unit A', UNIT_A, 'นางสมมติ ของหน่วยเอ'],
    ['unit B', UNIT_B, 'นายสมมติ ของหน่วยบี'],
  ])('shows %s its own people only, with nobody else in any count', async (_who, headers, name) => {
    expect(await seenBy(headers)).toEqual({ names: [name], total: 1, dwellingsNotAssessed: 1 });
  });

  it('shows District Health Office Staff everyone, Unassigned included', async () => {
    const { people, total, dwellingsNotAssessed } = await listOf(await declare(VILLAGES), DHO);

    expect({ total, dwellingsNotAssessed }).toEqual({ total: 3, dwellingsNotAssessed: 3 });
    expect(people.map(({ responsibleUnit }) => responsibleUnit)).toEqual([
      { kind: 'unit', serviceUnitId: UNIT_A_ID, name: `หน่วยทดสอบ ${UNIT_A_ID}` },
      { kind: 'unit', serviceUnitId: UNIT_B_ID, name: `หน่วยทดสอบ ${UNIT_B_ID}` },
      { kind: 'unassigned' },
    ]);
  });

  it("keeps another unit's Emergency Enrollment off the list", async () => {
    const fullName = 'นายสมมติ ฉุกเฉินของหน่วยบี';
    await register(UNIT_B, fullName, { houseNumber: '4', villageCode: VILLAGES[1] });
    await recordStatus(env.DB, fullName, { kind: 'registration', status: 'inactive' });
    const eventId = await declare([VILLAGES[1]!]);
    await recordEnrollment(env.DB, fullName, { from: '2026-12-15T01:00:00.000Z', eventId });

    expect(await listOf(eventId, UNIT_B)).toMatchObject({ total: 1 });
    expect(await listOf(eventId, UNIT_A)).toMatchObject({ total: 0, dwellingsNotAssessed: 0 });
  });

  // The village named in the address decides, never where the location falls (BEH-058 places).
  it("goes by the village in the address, not by where the Dwelling's location falls", async () => {
    await register(UNIT_A, 'นางสมมติ พิกัดอยู่ที่อื่น', {
      houseNumber: '5',
      villageCode: '99018303',
      location: { state: 'unverified', latitude: 0.05, longitude: 0.05 },
    });

    expect((await seenBy(UNIT_A, ['99018303'])).names).toEqual(['นางสมมติ พิกัดอยู่ที่อื่น']);
    await closeAll();
    expect((await seenBy(UNIT_A)).names).not.toContain('นางสมมติ พิกัดอยู่ที่อื่น');
  });

  it('opens the person page from a handle, and carries no Person ID or Dwelling ID (BEH-051)', async () => {
    const eventId = await declare(VILLAGES);
    const response = await read(`${EVENTS}/${eventId}/people`, UNIT_A);
    const text = await response.text();
    const { people } = JSON.parse(text) as EventList;

    const page = await read(`${REGISTRY}/people/${people[0]?.handle}`, UNIT_A);

    expect(await page.json()).toMatchObject({ person: { fullName: 'นางสมมติ ของหน่วยเอ' } });
    const ids = await env.DB.prepare(
      `SELECT r.person_id AS personId, r.dwelling_id AS dwellingId
         FROM registry_residence_version r
         JOIN registry_person_identity_version i ON i.person_id = r.person_id
        WHERE i.full_name = 'นางสมมติ ของหน่วยเอ'`,
    ).first<{ personId: string; dwellingId: string }>();
    expect(ids).not.toBeNull();
    expect(text).not.toContain(ids?.personId);
    expect(text).not.toContain(ids?.dwellingId);
  });
});

describe('a list that is refused, and one that is read (BEH-006, BEH-047)', () => {
  interface AuditEntry {
    outcome: string;
    reason?: string;
    targetReference?: string;
    details?: unknown;
  }
  async function audited(outcome: string): Promise<AuditEntry[]> {
    const response = await send(`${BASE}/api/audit/search`, ADMIN, {
      filters: { moduleId: 'flood', action: 'event.view-list', outcome },
    });
    expect(response.status).toBe(200);
    return ((await response.json()) as { entries: AuditEntry[] }).entries;
  }
  const people = (eventId: string, headers = UNIT_A, extra: AppDependencies = {}) =>
    read(`${EVENTS}/${eventId}/people`, headers, extra);

  it('is refused to a System Administrator, whose work is not with people', async () => {
    const response = await people(await declare([EMPTY_VILLAGE]), ADMIN);

    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe('FORBIDDEN');
  });

  it('answers an event that does not exist as not found, keeping what was typed out of the Audit Log', async () => {
    const response = await people('no-such-event');

    expect(response.status).toBe(404);
    expect(await codeOf(response)).toBe('EVENT_NOT_FOUND');
    const refused = await audited('refused');
    expect(refused.filter(({ reason }) => reason === 'EVENT_NOT_FOUND')).toHaveLength(1);
    expect(JSON.stringify(refused)).not.toContain('no-such-event');
  });

  it('is refused once the event is closed', async () => {
    const eventId = await declare([EMPTY_VILLAGE]);
    await closeAll();

    const response = await people(eventId);

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('EVENT_CLOSED');
    expect(await audited('refused')).toContainEqual(
      expect.objectContaining({ reason: 'EVENT_CLOSED', targetReference: eventId }),
    );
  });

  it('is recorded as the event, the page and how many were shown, naming nobody', async () => {
    const eventId = await declare(['99018301']);
    await listOf(eventId, UNIT_A);

    const entries = await audited('granted');

    expect(entries.filter(({ targetReference }) => targetReference === eventId)).toMatchObject([
      { details: { list: 'flood-event', filters: { page: 1 }, resultCount: 1, mappedCount: 0 } },
    ]);
  });

  it('shows nothing when the read cannot be recorded', async () => {
    const eventId = await declare(['99018301']);

    const response = await people(eventId, UNIT_A, {
      auditSink: {
        statementFor: () => {
          throw new Error('unavailable');
        },
      },
    });

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: expect.objectContaining({ code: 'AUDIT_UNAVAILABLE' }) as unknown,
    });
  });

  it.each(['not_activated', 'suspended'] as const)(
    'is refused while the Flood Module is %s (BEH-008)',
    async (status) => {
      const eventId = await declare(['99018301']);

      const response = await people(eventId, UNIT_A, {
        moduleStatuses: {
          read: async () =>
            new Map<string, ModuleActivationStatus>([
              ['registry', 'activated'],
              ['flood', status],
            ]),
        },
      });

      expect(response.status).toBe(403);
      expect(await codeOf(response)).toBe('MODULE_NOT_ACTIVATED');
    },
  );
});

describe("when an open event becomes a unit's home (Spec #2 story 13, information architecture §2)", () => {
  const VILLAGES = ['99018401', '99018402'] as const;
  beforeAll(async () => {
    await register(UNIT_A, 'นางสมมติ หน้าแรกหน่วยเอ', {
      houseNumber: '1',
      villageCode: VILLAGES[0],
    });
    await register(UNIT_B, 'นายสมมติ หน้าแรกฉุกเฉิน', {
      houseNumber: '2',
      villageCode: VILLAGES[1],
    });
    await recordStatus(env.DB, 'นายสมมติ หน้าแรกฉุกเฉิน', {
      kind: 'registration',
      status: 'inactive',
    });
  });
  async function homesFor(headers: Headers) {
    const response = await read(`${BASE}/api/open-events`, headers);
    expect(response.status).toBe(200);
    const { entries, incomplete } = (await response.json()) as {
      entries: { key: string; becomesHome: boolean }[];
      incomplete: boolean;
    };
    expect(incomplete).toBe(false);
    return Object.fromEntries(entries.map(({ key, becomesHome }) => [key, becomesHome]));
  }

  it("is the home of the unit whose people live in its area, and of no one else's", async () => {
    const holds = await declare([VILLAGES[0]]);
    const holdsNobody = await declare([VILLAGES[1]], 'น้ำท่วมอีกแห่ง');

    expect(await homesFor(UNIT_A)).toEqual({ [holds]: true, [holdsNobody]: false });
    expect(await homesFor(UNIT_B)).toEqual({ [holds]: false, [holdsNobody]: false });
    expect(await homesFor(DHO)).toEqual({ [holds]: false, [holdsNobody]: false });
  });

  it('is the home of a unit it holds only through an Emergency Enrollment', async () => {
    const eventId = await declare([VILLAGES[1]]);
    expect(await homesFor(UNIT_B)).toEqual({ [eventId]: false });

    await recordEnrollment(env.DB, 'นายสมมติ หน้าแรกฉุกเฉิน', {
      from: '2026-12-15T01:00:00.000Z',
      eventId,
    });

    expect(await homesFor(UNIT_B)).toEqual({ [eventId]: true });
    expect(await homesFor(UNIT_A)).toEqual({ [eventId]: false });
  });

  it('stays in the strip when whose people it holds cannot be read, and says so', async () => {
    const eventId = await declare([VILLAGES[0]]);
    const DB = new Proxy(env.DB, {
      get(db, name) {
        if (name !== 'prepare') return Reflect.get(db, name, db) as unknown;
        return (sql: string) => {
          if (sql.includes('registry_person')) throw new Error('unavailable');
          return db.prepare(sql);
        };
      },
    });

    const response = await createApp(dependencies).request(
      `${BASE}/api/open-events`,
      { headers: UNIT_A },
      { ...env, DB },
    );

    expect(await response.json()).toMatchObject({
      entries: [{ key: eventId, name: 'น้ำท่วมสมมติ', becomesHome: false }],
      incomplete: true,
    });
  });

  it("is nobody's home once it is closed", async () => {
    await declare([VILLAGES[0]]);
    await closeAll();

    expect(await homesFor(UNIT_A)).toEqual({});
  });
});

describe('counts, filters and the district overview (#30; Spec #2 stories 26 and 33–38)', () => {
  const VILLAGES = ['99018601', '99018602', '99018603'] as const;
  const A = (name: string) => `นางสมมติ วังเอ ${name}`;
  const B = (name: string) => `นางสมมติ วังบี ${name}`;
  const NOBODYS = 'นางสมมติ วังไม่มีหน่วย';
  /** Everyone on the list by status, once the statuses below are saved. */
  const EVERYONE = {
    not_contacted: 2,
    awaiting: 1,
    evacuated: 2,
    staying_in_place: 1,
    unreachable: 1,
  };
  const handles = new Map<string, string>();

  beforeAll(async () => {
    const people = [
      [UNIT_A, A('รอ'), VILLAGES[0]],
      [UNIT_A, A('ออกแล้วหนึ่ง'), VILLAGES[0]],
      [UNIT_A, A('ออกแล้วสอง'), VILLAGES[0]],
      [UNIT_B, B('ติดต่อไม่ได้'), VILLAGES[0]],
      [UNIT_A, A('ไม่มีบันทึก'), VILLAGES[1]],
      [UNIT_B, B('อยู่ที่เดิม'), VILLAGES[1]],
      [DHO, NOBODYS, VILLAGES[1]],
    ] as const;
    for (const [index, [headers, fullName, villageCode]] of people.entries()) {
      handles.set(
        fullName,
        await register(headers, fullName, {
          houseNumber: String(index + 1),
          villageCode,
          ...(headers === DHO ? { responsibleUnit: { kind: 'unassigned' } } : {}),
        }),
      );
    }
    await record(UNIT_A, handles.get(A('รอ'))!, 'devices', { device: 'oxygen_concentrator' });
    await record(UNIT_A, handles.get(A('ออกแล้วหนึ่ง'))!, 'no-device');
  });

  let eventId: string;
  /** Records a status, entered at this time, for someone on the list. */
  async function save(
    headers: Headers,
    fullName: string,
    status: Record<string, unknown>,
    at = NOW,
  ) {
    const person = (await listOf(eventId, headers)).people.find((row) => row.fullName === fullName);
    const { version } = person?.evacuationStatus as { version: number };
    const response = await send(
      `${EVENTS}/${eventId}/evacuation-status`,
      headers,
      { person: person?.handle, seenVersion: version, ...status },
      { now: () => at },
    );
    expect(response.status).toBe(201);
  }
  const at = (time: string) => Date.parse(`2026-12-15T${time}:00.000Z`);
  const EVACUATED = { status: 'evacuated', destination: { kind: 'elsewhere', note: 'บ้านญาติ' } };

  beforeEach(async () => {
    eventId = await declare([...VILLAGES]);
    await save(UNIT_A, A('รอ'), { status: 'awaiting' }, at('02:50'));
    await save(UNIT_A, A('ออกแล้วหนึ่ง'), EVACUATED, at('02:50'));
    await save(UNIT_A, A('ออกแล้วสอง'), EVACUATED, at('02:50'));
    await save(UNIT_B, B('ติดต่อไม่ได้'), { status: 'unreachable' }, at('02:40'));
    const staying = { status: 'staying_in_place', reason: 'judged_safe' };
    await save(UNIT_B, B('อยู่ที่เดิม'), staying, at('02:40'));
  });

  it('counts everyone by status, and those with no record as not yet contacted, never as awaiting', async () => {
    expect((await listOf(eventId, DHO)).statusCounts).toEqual(EVERYONE);
  });

  const namesIn = ({ people }: EventList) => people.map(({ fullName }) => fullName);

  it('keeps to one unit, or to those nobody is responsible for, with the counts following', async () => {
    const unitB = await listOf(eventId, DHO, 1, { unit: UNIT_B_ID });
    expect(namesIn(unitB)).toEqual([B('ติดต่อไม่ได้'), B('อยู่ที่เดิม')]);
    expect(unitB).toMatchObject({
      total: 2,
      statusCounts: {
        not_contacted: 0,
        awaiting: 0,
        evacuated: 0,
        staying_in_place: 1,
        unreachable: 1,
      },
    });

    const nobodys = await listOf(eventId, DHO, 1, { unit: 'unassigned' });
    expect(namesIn(nobodys)).toEqual([NOBODYS]);
    expect(nobodys).toMatchObject({ total: 1, statusCounts: { not_contacted: 1, evacuated: 0 } });
  });

  it.each([
    ['evacuated', [A('ออกแล้วหนึ่ง'), A('ออกแล้วสอง')]],
    ['not_contacted', [A('ไม่มีบันทึก'), NOBODYS]],
  ])('keeps to those %s, without changing the counts', async (status, names) => {
    const list = await listOf(eventId, DHO, 1, { status });

    expect(namesIn(list)).toEqual(names);
    expect(list).toMatchObject({ total: names.length, statusCounts: EVERYONE });
  });

  it('keeps to those who rely on a medical device, and says of how many that is not recorded', async () => {
    const list = await listOf(eventId, DHO, 1, { device: 'dependent' });

    expect(namesIn(list)).toEqual([A('รอ')]);
    expect(list).toMatchObject({ total: 1, devicesNotRecorded: 5, statusCounts: EVERYONE });
    // Only of those the other filters keep.
    expect(
      await listOf(eventId, DHO, 1, { device: 'dependent', status: 'evacuated' }),
    ).toMatchObject({ total: 0, devicesNotRecorded: 1, statusCounts: EVERYONE });
  });

  it('keeps to one village, without changing the counts', async () => {
    const list = await listOf(eventId, DHO, 1, { village: VILLAGES[1] });

    expect(namesIn(list)).toEqual([A('ไม่มีบันทึก'), B('อยู่ที่เดิม'), NOBODYS]);
    expect(list).toMatchObject({ total: 3, statusCounts: EVERYONE });
  });

  it('counts what is not known in figures of its own, following the unit and nothing else', async () => {
    const fullName = A('ไม่อยู่ในรายชื่อ');
    await register(UNIT_A, fullName, { houseNumber: '40', villageCode: VILLAGES[2] });
    await recordMembership(env.DB, fullName, {
      group: 'bed_bound',
      state: 'ended',
      effectiveFrom: '2026-12-14',
    });

    // A Dwelling nobody listed lives in is still Not Assessed.
    const everyone = { peopleNotAssessed: 7, dwellingsNotAssessed: 8, unassigned: 1 };
    expect(await listOf(eventId, DHO)).toMatchObject(everyone);
    expect(
      await listOf(eventId, DHO, 1, {
        status: 'evacuated',
        device: 'dependent',
        village: VILLAGES[0],
      }),
    ).toMatchObject(everyone);
    expect(await listOf(eventId, DHO, 1, { unit: UNIT_B_ID })).toMatchObject({
      peopleNotAssessed: 2,
      dwellingsNotAssessed: 2,
    });
  });

  it("gives no figure for Unassigned where it could only be nought: in a unit's list, or with a unit chosen", async () => {
    expect((await listOf(eventId, UNIT_A)).unassigned).toBeNull();
    expect((await listOf(eventId, DHO, 1, { unit: UNIT_B_ID })).unassigned).toBeNull();
    expect((await listOf(eventId, DHO, 1, { unit: 'unassigned' })).unassigned).toBe(1);
  });

  it('shows the district each status by unit, with when each unit last saved one', async () => {
    // Entered last, for an earlier time: the unit has been at work, whatever it recorded.
    const late = { status: 'unreachable', effectiveAt: '2026-12-15T00:30:00.000Z' };
    await save(UNIT_A, A('รอ'), late, at('02:58'));
    // The District Health Office's own record is no sign of work at the unit.
    await save(DHO, B('อยู่ที่เดิม'), { status: 'awaiting' });

    const { overview } = await listOf(eventId, DHO);

    const nobody = { not_contacted: 0, awaiting: 0, evacuated: 0, staying_in_place: 0 };
    expect(overview?.units).toEqual([
      {
        unit: { kind: 'unit', serviceUnitId: UNIT_A_ID, name: `หน่วยทดสอบ ${UNIT_A_ID}` },
        statusCounts: { ...nobody, not_contacted: 1, awaiting: 1, evacuated: 2, unreachable: 0 },
        lastSavedAt: '2026-12-15T02:58:00.000Z',
      },
      {
        unit: { kind: 'unit', serviceUnitId: UNIT_B_ID, name: `หน่วยทดสอบ ${UNIT_B_ID}` },
        statusCounts: { ...nobody, awaiting: 1, unreachable: 1 },
        lastSavedAt: '2026-12-15T02:40:00.000Z',
      },
      {
        unit: { kind: 'unassigned' },
        statusCounts: { ...nobody, not_contacted: 1, unreachable: 0 },
        lastSavedAt: null,
      },
    ]);
  });

  it('shows the district each status by village, a village with nobody listed among them', async () => {
    const { overview } = await listOf(eventId, DHO);

    const none = {
      not_contacted: 0,
      awaiting: 0,
      evacuated: 0,
      staying_in_place: 0,
      unreachable: 0,
    };
    const village = (index: number, name: string) => ({
      village: { code: VILLAGES[index], villageNumber: index + 1, name },
      subdistrictName: 'ทดสอบวัง',
    });
    expect(overview?.villages).toEqual([
      {
        ...village(0, 'บ้านวังหนึ่ง'),
        statusCounts: { ...none, awaiting: 1, evacuated: 2, unreachable: 1 },
      },
      {
        ...village(1, 'บ้านวังสอง'),
        statusCounts: { ...none, not_contacted: 2, staying_in_place: 1 },
      },
      { ...village(2, 'บ้านวังสาม'), statusCounts: none },
    ]);
  });

  it('keeps the overview to the whole area whatever the list is kept to', async () => {
    const { overview } = await listOf(eventId, DHO);

    const kept = await listOf(eventId, DHO, 1, {
      unit: UNIT_B_ID,
      village: VILLAGES[0],
      status: 'unreachable',
      device: 'dependent',
    });

    expect(kept.overview).toEqual(overview);
  });

  it("gives a unit the counts of its own people, no overview, and no sign of another unit's (BEH-002)", async () => {
    const own = {
      not_contacted: 0,
      awaiting: 0,
      evacuated: 0,
      staying_in_place: 1,
      unreachable: 1,
    };
    expect(await listOf(eventId, UNIT_B)).toMatchObject({
      total: 2,
      statusCounts: own,
      peopleNotAssessed: 2,
      dwellingsNotAssessed: 2,
      overview: null,
    });

    for (const unit of [UNIT_A_ID, 'unassigned']) {
      expect(await listOf(eventId, UNIT_B, 1, { unit })).toMatchObject({
        people: [],
        total: 0,
        statusCounts: { ...own, staying_in_place: 0, unreachable: 0 },
        peopleNotAssessed: 0,
        dwellingsNotAssessed: 0,
        devicesNotRecorded: 0,
        unassigned: null,
        overview: null,
      });
    }
  });

  it('pages those kept, and records what the list was kept to (BEH-047)', async () => {
    const filters = { unit: UNIT_A_ID, village: VILLAGES[0], status: 'evacuated' };
    expect(await listOf(eventId, DHO, 2, filters)).toMatchObject({ people: [], page: 2, total: 2 });

    const response = await send(`${BASE}/api/audit/search`, ADMIN, {
      filters: { action: 'event.view-list', outcome: 'granted', targetReference: eventId },
    });
    const { entries } = (await response.json()) as { entries: { details: unknown }[] };
    expect(entries.map(({ details }) => details)).toContainEqual({
      list: 'flood-event',
      filters: { page: 2, ...filters },
      resultCount: 0,
      mappedCount: 0,
    });
  });

  it.each([
    ['status', 'safe'],
    ['device', 'none'],
    ['village', 'บ้านวัง'],
    ['name', 'วังเอ'],
  ])('refuses to keep to %s %s', async (filter, value) => {
    const query = new URLSearchParams({ [filter]: value });

    const response = await read(`${EVENTS}/${eventId}/people?${query}`, DHO);

    expect(response.status).toBe(400);
    expect(await codeOf(response)).toBe('VALIDATION_ERROR');
  });

  describe('in a village with people nobody would otherwise see', () => {
    const QUIET = '99018604';
    beforeAll(async () => {
      for (const [houseNumber, headers, fullName, over] of [
        ['1', DHO, 'นางสมมติ วังสี่นอกรายชื่อ', { responsibleUnit: { kind: 'unassigned' } }],
        ['2', UNIT_A, A('วังสี่นอกรายชื่อ'), {}],
      ] as const) {
        await register(headers, fullName, { houseNumber, villageCode: QUIET, ...over });
        await recordMembership(env.DB, fullName, {
          group: 'bed_bound',
          state: 'ended',
          effectiveFrom: '2026-12-14',
        });
      }
      await register(UNIT_B, B('วังสี่ยังไม่ติดต่อ'), { houseNumber: '3', villageCode: QUIET });
    });
    beforeEach(async () => {
      await closeAll();
      eventId = await declare([QUIET]);
    });

    it('says how many Unassigned people there are not on the list', async () => {
      expect(await listOf(eventId, DHO)).toMatchObject({
        total: 1,
        unassigned: 0,
        unassignedNotListed: 1,
      });
      expect((await listOf(eventId, DHO, 1, { unit: UNIT_B_ID })).unassignedNotListed).toBeNull();
      expect((await listOf(eventId, UNIT_A)).unassignedNotListed).toBeNull();
    });

    it('shows the district a unit with nobody listed, and one that never saved a status', async () => {
      const none = {
        not_contacted: 0,
        awaiting: 0,
        evacuated: 0,
        staying_in_place: 0,
        unreachable: 0,
      };

      expect((await listOf(eventId, DHO)).overview?.units).toEqual([
        {
          unit: { kind: 'unit', serviceUnitId: UNIT_A_ID, name: `หน่วยทดสอบ ${UNIT_A_ID}` },
          statusCounts: none,
          lastSavedAt: null,
        },
        {
          unit: { kind: 'unit', serviceUnitId: UNIT_B_ID, name: `หน่วยทดสอบ ${UNIT_B_ID}` },
          statusCounts: { ...none, not_contacted: 1 },
          lastSavedAt: null,
        },
        { unit: { kind: 'unassigned' }, statusCounts: none, lastSavedAt: null },
      ]);
    });
  });
});
