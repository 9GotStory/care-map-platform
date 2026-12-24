import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ModuleActivationStatus } from '@shared/schemas/modules';
import { createApp, type AppDependencies } from './app';
import { mockAirQualityProvider } from './modules/pm25/air-quality/mock-provider';
import { DECLARED_CRITERIA, type DeclaredCriteria } from './modules/pm25/criteria/criteria';
import { createPm25Module } from './modules/pm25/manifest';
import { registryModule } from './modules/registry/manifest';
import { createScheduledHandler } from './scheduled';
import { seedAccount } from './test/accounts';
import { clearPm25, closeEpisodes, recordFollowUp, recordMonitoring } from './test/pm25';
import {
  insertPersonWithoutResidence,
  mergeAway,
  named,
  recordedIdOf,
  recordResponsibleUnit,
  recordStatus,
  registeringAnyway,
} from './test/registry';
import { withStatuses } from './test/modules';

/**
 * The episode follow-up list (#45; Spec #3 stories 24, 29–36, 38 and 41–43), through the
 * Worker HTTP API against Local D1. Synthetic Data only (ADR-0018): every name, number and
 * code is made up, in a synthetic district that is not Song (BEH-058).
 */

const BASE = 'https://caremap.test';
const REGISTRY = '/modules/registry';

const DAY = 24 * 3_600_000;
/** 10:00 in Thailand. Each test has a day of its own, so that its smoke is new to the system. */
let now = Date.parse('2026-12-17T03:00:00.000Z');

type Headers = Record<string, string>;
const as = (subject: string, session = 's1') => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': session,
});
const DHO = as('follow-up-dho');
const COORDINATOR = as('follow-up-coordinator');
const UNIT_A = as('follow-up-unit-a');
const UNIT_B = as('follow-up-unit-b');
const ADMIN = as('follow-up-admin');

const UNIT_A_ID = 'SU-T45-A';
const UNIT_B_ID = 'SU-T45-B';
const UNIT_A_NAME = 'รพ.สต.ทดสอบควันเอ';
const UNIT_B_NAME = 'รพ.สต.ทดสอบควันบี';

/** The synthetic subdistricts, each with its villages by number. */
const PLACES = [
  { code: '994501', name: 'ทดสอบควัน', villages: ['บ้านควันหนึ่ง', 'บ้านควันสอง'] },
  { code: '994502', name: 'ทดสอบหมอก', villages: ['บ้านหมอกหนึ่ง'] },
  { code: '994503', name: 'ทดสอบเมฆ', villages: ['บ้านเมฆหนึ่ง'] },
] as const;
const [SMOKE, FOG, CLOUD] = PLACES.map(({ code }) => code) as [string, string, string];
const SMOKE_1 = `${SMOKE}01`;

interface Scene {
  declared?: DeclaredCriteria;
  pm25?: ModuleActivationStatus;
  extra?: AppDependencies;
}

const square = [[[[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1], [0, 0]]]]; // prettier-ignore

/** Care Map as this scene has it, with smoke in every subdistrict. */
function careMap({ declared = DECLARED_CRITERIA, pm25 = 'activated', extra }: Scene = {}) {
  const deployment = {
    ...env,
    GEOGRAPHIC_SCOPE_DISTRICT: '9945',
    SUBDISTRICT_BOUNDARIES: JSON.stringify(
      Object.fromEntries(PLACES.map(({ code }) => [code, square])),
    ),
    SYNTHETIC_CRITERIA: 'on',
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
      ['pm25', pm25],
    ],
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
  const read = (episodeId: string, headers: Headers, query = '') =>
    get(`/modules/pm25/episodes/${episodeId}/people${query}`, headers);
  return {
    get,
    send,
    read,
    tick: () =>
      createScheduledHandler(dependencies)(
        createScheduledController(),
        deployment,
        createExecutionContext(),
      ),
    list: async (episodeId: string, headers: Headers, query = '') => {
      const response = await read(episodeId, headers, query);
      expect(response.status).toBe(200);
      return response.json<FollowUpList>();
    },
  };
}

interface FollowUpList {
  people: ({
    handle: string;
    personKey: string;
    fullName: string;
    residence: { locationState: string } | null;
  } & Record<string, unknown>)[];
  total: number;
  withoutResidence: number;
  progress: unknown[];
  map: {
    places: {
      placeKey: string;
      latitude: number;
      longitude: number;
      people: { personKey: string; state: string; page: number }[];
    }[];
    unplacedDwellings: number;
  };
}

beforeAll(async () => {
  for (const [index, subject, role, unit, permissionSets] of [
    [1, 'follow-up-dho', 'district_health_office_staff', undefined, []],
    [2, 'follow-up-coordinator', 'district_health_office_staff', undefined, ['event_coordinator']],
    [3, 'follow-up-unit-a', 'service_unit_staff', UNIT_A_ID, []],
    [4, 'follow-up-unit-b', 'service_unit_staff', UNIT_B_ID, []],
    [5, 'follow-up-admin', 'system_administrator', undefined, ['audit_viewer']],
  ] as const) {
    await seedAccount(env.DB, {
      userId: `0b9f6a2e-0000-4000-8000-0000000045a${index}`,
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
  for (const [serviceUnitId, name] of [
    [UNIT_A_ID, UNIT_A_NAME],
    [UNIT_B_ID, UNIT_B_NAME],
  ]) {
    await masterData('/service-units', { serviceUnitId, name, kind: 'health_promoting_hospital' });
  }
});

// Each test starts with nobody monitored and no episode.
beforeEach(async () => {
  now += DAY;
  await clearPm25(env.DB);
});

let houses = 0;
/** Registers a Person who relies on an oxygen cylinder, as this staff member, and gives their handle. */
async function register(
  fullName: string,
  {
    headers = UNIT_A,
    villageCode = SMOKE_1,
    ...over
  }: { headers?: Headers; villageCode?: string } & Record<string, unknown> = {},
): Promise<string> {
  houses += 1;
  const { send } = careMap();
  const response = await registeringAnyway((body) => send(`${REGISTRY}/people`, headers, body), {
    ...named(fullName),
    sex: 'female',
    dateOfBirth: { precision: 'date', date: '1944-12-01' },
    dwelling: { houseNumber: String(houses), villageCode },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 3, carriedOutOn: '2026-12-01' },
    ...over,
  });
  expect(response.status).toBe(201);
  const { handle } = await response.json<{ handle: string }>();
  await record(headers, handle, 'devices', {
    device: 'oxygen_cylinder',
    effectiveDate: '2026-12-01',
  });
  return handle;
}

/** Records one fact of a Person already registered. */
async function record(headers: Headers, handle: string, fact: string, body: unknown) {
  const response = await careMap().send(`${REGISTRY}/people/${handle}/${fact}`, headers, body);
  expect(response.status).toBe(201);
}

/** Registers a Person and puts them under Individual Monitoring. */
async function monitored(fullName: string, over: Parameters<typeof register>[1] = {}) {
  const { headers = UNIT_A } = over;
  const handle = await register(fullName, over);
  const { get, send } = careMap();
  const path = `/modules/pm25/people/${handle}/monitoring`;
  const { eligibility } = await (
    await get(path, headers)
  ).json<{ eligibility: { reasons: { handle: string }[] } }>();
  const enrolled = await send(path, headers, { reason: eligibility.reasons[0]?.handle });
  expect(enrolled.status).toBe(201);
  return handle;
}

/** A Person under Individual Monitoring with no Residence, as a migrated record may arrive. */
async function monitoredWithoutResidence(fullName: string, serviceUnitId: string | null) {
  const personId = crypto.randomUUID();
  await insertPersonWithoutResidence(env.DB, personId, fullName);
  if (serviceUnitId !== null) {
    await recordResponsibleUnit(env.DB, personId, serviceUnitId);
  }
  await recordMonitoring(env.DB, personId);
}

/** The PM2.5 Episode proposed on the smoke now, and its ID. */
async function propose(): Promise<string> {
  const { tick, get } = careMap();
  await tick();
  const { entries } = await (
    await get('/open-events', COORDINATOR)
  ).json<{ entries: { key: string }[] }>();
  const [proposal] = entries;
  if (!proposal) throw new Error('No episode proposed');
  return proposal.key;
}

/** Confirms a PM2.5 Episode over these subdistricts, and gives its ID. */
async function confirmed(subdistrictCodes: string[] = [SMOKE]): Promise<string> {
  const episodeId = await propose();
  const response = await careMap().send(
    `/modules/pm25/episodes/${episodeId}/confirm`,
    COORDINATOR,
    { name: 'ฝุ่นสมมติ', subdistrictCodes },
  );
  expect(response.status).toBe(200);
  return episodeId;
}

/** The moment this many hours before now. */
const hoursAgo = (hours: number) => new Date(now - hours * 3_600_000).toISOString();

/** Records a follow-up of the Person of this name, this many hours ago unless told otherwise. */
const followUp = async (
  episodeId: string,
  fullName: string,
  over: Omit<Parameters<typeof recordFollowUp>[1], 'episodeId' | 'personId'>,
) =>
  recordFollowUp(env.DB, {
    episodeId,
    personId: await recordedIdOf(env.DB, 'person', fullName),
    ...over,
  });

const codeOf = async (response: Response) =>
  (await response.json<{ error: { code: string } }>()).error.code;

/** What the Audit Log holds of reading the list, with this outcome and target. */
async function audited(outcome: 'granted' | 'refused', targetReference: string | null) {
  const response = await careMap().send('/audit/search', ADMIN, {
    filters: { moduleId: 'pm25', action: 'monitoring.view-list', outcome },
  });
  expect(response.status).toBe(200);
  const { entries } = await response.json<{ entries: Record<string, unknown>[] }>();
  return entries.filter((entry) => entry.targetReference === targetReference);
}

const namesOf = ({ people }: FollowUpList) => people.map(({ fullName }) => fullName);

describe("a row of an episode's follow-up list (Spec #3 story 33)", () => {
  it('holds what it takes to judge whom to contact next, and no house number or ID', async () => {
    const handle = await monitored('นางสมมติ ควันครบถ้วน');
    await record(UNIT_A, handle, 'contact-numbers', {
      owner: { kind: 'person' },
      number: '0810000101',
    });
    await record(UNIT_A, handle, 'caregivers', {
      who: { name: 'นายสมมติ ผู้ดูแล' },
      role: 'child',
      primary: true,
    });
    const episodeId = await confirmed();

    const list = await careMap().list(episodeId, UNIT_A);

    expect(list).toMatchObject({
      episode: { episodeId, name: 'ฝุ่นสมมติ', area: 'ต.ทดสอบควัน' },
      page: 1,
      pageSize: 50,
      total: 1,
      loadedAt: new Date(now).toISOString(),
    });
    expect(list.people).toEqual([
      {
        handle: expect.any(String) as string,
        personKey: expect.any(String) as string,
        fullName: 'นางสมมติ ควันครบถ้วน',
        age: { years: 82, basis: 'date' },
        residence: {
          village: { code: SMOKE_1, villageNumber: 1, name: 'บ้านควันหนึ่ง' },
          subdistrictName: 'ทดสอบควัน',
          locationState: 'none',
        },
        responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_A_ID, name: UNIT_A_NAME },
        medicalDeviceDependency: { state: 'recorded', devices: ['oxygen_cylinder'] },
        contactNumbers: ['0810000101'],
        caregiver: { state: 'recorded', primary: { role: 'child', contactNumbers: [] } },
        followUp: { state: 'not_followed_up', last: null },
        dataQualityReviews: [],
      },
    ]);
    // The handle opens the person page.
    const opened = await careMap().get(`${REGISTRY}/people/${list.people[0]?.handle}`, UNIT_A);
    expect(opened.status).toBe(200);
  });
});

describe('whom to call about a Person, and what is not known of it', () => {
  it("gives the Primary Caregiver's numbers, beside the Person having none of their own", async () => {
    const handle = await monitored('นางสมมติ โทรหาผู้ดูแล');
    await record(UNIT_A, handle, 'caregivers', {
      who: { name: 'นายสมมติ ผู้ดูแลมีเบอร์' },
      role: 'child',
      primary: true,
    });
    const { person } = await (
      await careMap().get(`${REGISTRY}/people/${handle}`, UNIT_A)
    ).json<{ person: { caregivers: { handle: string }[] } }>();
    await record(UNIT_A, handle, 'contact-numbers', {
      owner: { kind: 'member', handle: person.caregivers[0]?.handle },
      number: '0810000145',
    });

    const list = await careMap().list(await confirmed(), UNIT_A);

    expect(list.people[0]).toMatchObject({
      contactNumbers: [],
      caregiver: { state: 'recorded', primary: { role: 'child', contactNumbers: ['0810000145'] } },
    });
    expect(JSON.stringify(list)).not.toContain('ผู้ดูแลมีเบอร์');
  });

  it('tells No Caregiver from Caregiver Not Recorded', async () => {
    const handle = await monitored('นางสมมติ กไม่มีผู้ดูแล');
    await record(UNIT_A, handle, 'no-caregiver', {});
    await monitored('นางสมมติ ขไม่ได้บันทึก');

    const { people } = await careMap().list(await confirmed(), UNIT_A);

    expect(people.map(({ caregiver }) => caregiver)).toEqual([
      { state: 'no_caregiver' },
      { state: 'not_recorded' },
    ]);
  });
});

describe("who is on an episode's follow-up list (Spec #3 stories 31, 38 and 39)", () => {
  it.each([
    ['Inactive', { kind: 'registration', status: 'inactive' }],
    ['Moved Out', { kind: 'registration', status: 'moved_out' }],
    ['Registered in Error', { kind: 'registration', status: 'registered_in_error' }],
    ['Deceased', { kind: 'vital', status: 'deceased' }],
  ] as const)(
    'leaves out someone %s, though their enrolment has not been ended',
    async (state, change) => {
      await monitored(`นางสมมติ ยังอยู่ ${state}`);
      await monitored(`นางสมมติ ออกแล้ว ${state}`);
      await recordStatus(env.DB, `นางสมมติ ออกแล้ว ${state}`, change);
      const episodeId = await confirmed();

      const list = await careMap().list(episodeId, DHO);

      expect(namesOf(list)).toEqual([`นางสมมติ ยังอยู่ ${state}`]);
      expect(list.total).toBe(1);
    },
  );
});

describe('people whose Primary Residence is not recorded (Spec #3 story 38)', () => {
  it('come after everyone in the area, marked as such and counted apart', async () => {
    await monitored('นางสมมติ ในพื้นที่');
    await monitoredWithoutResidence('นางสมมติ กไม่มีที่อยู่', UNIT_A_ID);
    await monitoredWithoutResidence('นางสมมติ ขไม่มีที่อยู่', null);
    const episodeId = await confirmed();

    const ofUnit = await careMap().list(episodeId, UNIT_A);
    const ofDistrict = await careMap().list(episodeId, DHO);

    expect(namesOf(ofUnit)).toEqual(['นางสมมติ ในพื้นที่', 'นางสมมติ กไม่มีที่อยู่']);
    expect(ofUnit).toMatchObject({ total: 1, withoutResidence: 1 });
    expect(ofUnit.people[0]?.residence).not.toBeNull();
    expect(ofUnit.people[1]).toMatchObject({
      residence: null,
      responsibleUnit: { kind: 'unit', name: UNIT_A_NAME },
      followUp: { state: 'not_followed_up' },
    });
    expect(namesOf(ofDistrict)).toEqual(['นางสมมติ ในพื้นที่', 'นางสมมติ กไม่มีที่อยู่', 'นางสมมติ ขไม่มีที่อยู่']);
    expect(ofDistrict).toMatchObject({ total: 1, withoutResidence: 2 });
  });
});

describe('the order of the list', () => {
  it('goes by subdistrict, then village, then name, and leaves out other subdistricts', async () => {
    await monitored('นางสมมติ กหมอก', { villageCode: `${FOG}01` });
    await monitored('นางสมมติ กควันสอง', { villageCode: `${SMOKE}02` });
    await monitored('นางสมมติ ขควันหนึ่ง');
    await monitored('นางสมมติ คควันหนึ่ง');
    await monitored('นางสมมติ กเมฆ', { villageCode: `${CLOUD}01` });
    const episodeId = await confirmed([FOG, SMOKE]);

    expect(namesOf(await careMap().list(episodeId, DHO))).toEqual([
      'นางสมมติ ขควันหนึ่ง',
      'นางสมมติ คควันหนึ่ง',
      'นางสมมติ กควันสอง',
      'นางสมมติ กหมอก',
    ]);
  });
});

// Characterization: the list has read the area in force on each request since #45.
describe("when the episode's area is adjusted (#48; Spec #3 stories 26 and 27)", () => {
  const adjust = async (episodeId: string, version: number, subdistrictCodes: string[]) => {
    const response = await careMap().send(`/modules/pm25/episodes/${episodeId}/area`, COORDINATOR, {
      subdistrictCodes,
      reason: 'ควันย้าย (ข้อมูลสมมติ)',
      version,
    });
    expect(response.status).toBe(200);
  };

  it('lists at once the people a wider area brings in, to their own unit and the district', async () => {
    await monitored('นางสมมติ อยู่ก่อนแล้ว');
    await monitored('นางสมมติ เข้ามาใหม่', { villageCode: `${FOG}01` });
    await monitored('นางสมมติ ของหน่วยบี', { headers: UNIT_B, villageCode: `${FOG}01` });
    await monitored('นางสมมติ ยังอยู่นอก', { villageCode: `${CLOUD}01` });
    const episodeId = await confirmed([SMOKE]);
    expect(namesOf(await careMap().list(episodeId, DHO))).toEqual(['นางสมมติ อยู่ก่อนแล้ว']);

    await adjust(episodeId, 2, [SMOKE, FOG]);

    const ofUnit = await careMap().list(episodeId, UNIT_A);
    expect(namesOf(ofUnit)).toEqual(['นางสมมติ อยู่ก่อนแล้ว', 'นางสมมติ เข้ามาใหม่']);
    expect(ofUnit.people[1]?.followUp).toEqual({ state: 'not_followed_up', last: null });
    expect(namesOf(await careMap().list(episodeId, UNIT_B))).toEqual(['นางสมมติ ของหน่วยบี']);
    expect((await careMap().list(episodeId, DHO)).total).toBe(3);
  });

  it('keeps every Monitoring Record of the people a narrower area leaves out', async () => {
    const fullName = 'นางสมมติ ออกจากพื้นที่';
    const handle = await monitored(fullName, { villageCode: `${FOG}01` });
    await monitored('นางสมมติ อยู่ในพื้นที่ต่อ');
    const episodeId = await confirmed([SMOKE, FOG]);
    await followUp(episodeId, fullName, { result: 'reached', effectiveAt: hoursAgo(1) });

    await adjust(episodeId, 2, [SMOKE]);

    expect(namesOf(await careMap().list(episodeId, UNIT_A))).toEqual(['นางสมมติ อยู่ในพื้นที่ต่อ']);
    // Their own page still tells it.
    const own = await careMap().get(`/modules/pm25/people/${handle}/monitoring`, UNIT_A);
    expect(await own.json()).toMatchObject({
      followUps: [{ result: 'reached', recorded: { effectiveAt: hoursAgo(1) } }],
    });

    // And it counts again once the smoke is back.
    await adjust(episodeId, 3, [SMOKE, FOG]);
    const { people } = await careMap().list(episodeId, UNIT_A);
    expect(people.find((person) => person.fullName === fullName)?.followUp).toMatchObject({
      state: 'followed_up',
      last: { recorded: { effectiveAt: hoursAgo(1) } },
    });
  });
});

describe("a Person's follow-up state in the episode (Spec #3 story 34)", () => {
  type Attempt = {
    hours: number;
    result: 'reached' | 'unreachable';
    referral?: 'pending' | 'settled';
  };
  it.each<[string, Attempt[], { state: string; last: number | null }]>([
    ['not yet followed up, with no record', [], { state: 'not_followed_up', last: null }],
    [
      'followed up, when the latest record is reached',
      [
        { hours: 5, result: 'unreachable' },
        { hours: 2, result: 'reached' },
      ],
      { state: 'followed_up', last: 2 },
    ],
    [
      'unreachable, when the latest record is, though an earlier one reached them',
      [
        { hours: 5, result: 'reached' },
        { hours: 2, result: 'unreachable' },
      ],
      { state: 'unreachable', last: 2 },
    ],
    [
      'referred with the outcome pending, whatever was recorded after',
      [
        { hours: 5, result: 'reached', referral: 'pending' },
        { hours: 2, result: 'unreachable' },
      ],
      { state: 'referral_pending', last: 2 },
    ],
    [
      'followed up, once the referral has its outcome',
      [{ hours: 5, result: 'reached', referral: 'settled' }],
      { state: 'followed_up', last: 5 },
    ],
    [
      'referred with the outcome pending, while one of two referrals has none',
      [
        { hours: 5, result: 'reached', referral: 'pending' },
        { hours: 2, result: 'reached', referral: 'settled' },
      ],
      { state: 'referral_pending', last: 2 },
    ],
  ])('is %s', async (_state, attempts, expected) => {
    const fullName = `นางสมมติ สถานะ${String(houses)}`;
    await monitored(fullName);
    const episodeId = await confirmed();
    for (const { hours, ...attempt } of attempts) {
      await followUp(episodeId, fullName, { effectiveAt: hoursAgo(hours), ...attempt });
    }

    const { people } = await careMap().list(episodeId, UNIT_A);

    expect(people[0]?.followUp).toMatchObject({
      state: expected.state,
      last: expected.last === null ? null : { recorded: { effectiveAt: hoursAgo(expected.last) } },
    });
  });

  it('goes by when an attempt was made, not when it was entered, and says who made it and how', async () => {
    const fullName = 'นางสมมติ บันทึกย้อนหลัง';
    await monitored(fullName);
    const episodeId = await confirmed();
    await followUp(episodeId, fullName, {
      result: 'reached',
      channel: 'home_visit',
      effectiveAt: hoursAgo(3),
      enteredBy: '0b9f6a2e-0000-4000-8000-0000000045a3',
      serviceUnitId: UNIT_A_ID,
    });
    await followUp(episodeId, fullName, {
      result: 'unreachable',
      effectiveAt: hoursAgo(8),
      enteredAt: hoursAgo(1),
    });

    const { people } = await careMap().list(episodeId, UNIT_A);

    expect(people[0]?.followUp).toEqual({
      state: 'followed_up',
      last: {
        result: 'reached',
        channel: 'home_visit',
        recorded: {
          effectiveAt: hoursAgo(3),
          enteredAt: hoursAgo(3),
          by: 'ผู้ใช้สมมติ follow-up-unit-a',
          organization: { kind: 'unit', name: UNIT_A_NAME },
        },
      },
    });
  });

  it('goes by which was entered later, of two made at the same time', async () => {
    const fullName = 'นางสมมติ เวลาเดียวกัน';
    await monitored(fullName);
    const episodeId = await confirmed();
    const effectiveAt = hoursAgo(4);
    await followUp(episodeId, fullName, {
      result: 'unreachable',
      effectiveAt,
      enteredAt: hoursAgo(1),
    });
    await followUp(episodeId, fullName, {
      result: 'reached',
      effectiveAt,
      enteredAt: hoursAgo(2),
    });

    const { people, progress } = await careMap().list(episodeId, UNIT_A);

    expect(people[0]?.followUp).toMatchObject({ state: 'unreachable' });
    expect(progress).toMatchObject([{ inArea: { unreachable: 1, followed_up: 0 } }]);
  });

  it('starts again with each episode', async () => {
    const fullName = 'นางสมมติ ช่วงก่อนหน้า';
    await monitored(fullName);
    const earlier = await confirmed();
    await followUp(earlier, fullName, { result: 'reached', effectiveAt: hoursAgo(2) });
    await closeEpisodes(env.DB);
    now += DAY;

    const { people } = await careMap().list(await confirmed(), UNIT_A);

    expect(people[0]?.followUp).toEqual({ state: 'not_followed_up', last: null });
  });
});

describe('whose people a reader sees, and how far each unit has come (Spec #3 stories 29–32 and 41)', () => {
  /** Two units' people and one Unassigned, two of them followed up, all under this first name. */
  async function twoUnits(name: string): Promise<string> {
    await monitored(`${name} หน่วยเอหนึ่ง`);
    await monitored(`${name} หน่วยเอสอง`);
    await monitored(`${name} หน่วยเอสาม`);
    await monitored(`${name} หน่วยบี`, { headers: UNIT_B });
    await monitored(`${name} ไม่มีหน่วย`, {
      headers: DHO,
      responsibleUnit: { kind: 'unassigned' },
    });
    await monitoredWithoutResidence(`${name} หน่วยบีไม่มีที่อยู่`, UNIT_B_ID);
    const episodeId = await confirmed();
    await followUp(episodeId, `${name} หน่วยเอสอง`, {
      result: 'reached',
      effectiveAt: hoursAgo(1),
    });
    await followUp(episodeId, `${name} หน่วยบี`, {
      result: 'reached',
      effectiveAt: hoursAgo(1),
      referral: 'pending',
    });
    return episodeId;
  }
  const none = { not_followed_up: 0, referral_pending: 0, followed_up: 0, unreachable: 0 };
  const PROGRESS_A = {
    unit: { kind: 'unit', serviceUnitId: UNIT_A_ID, name: UNIT_A_NAME },
    inArea: { ...none, not_followed_up: 2, followed_up: 1 },
    withoutResidence: 0,
  };

  it('counts each unit for the district, not yet followed up on its own, and Unassigned last', async () => {
    const list = await careMap().list(await twoUnits('นางหนึ่ง'), DHO);

    expect(list.total).toBe(5);
    expect(list.progress).toEqual([
      {
        unit: { kind: 'unit', serviceUnitId: UNIT_B_ID, name: UNIT_B_NAME },
        inArea: { ...none, referral_pending: 1 },
        // Not in the area as far as anyone knows, so in none of its counts.
        withoutResidence: 1,
      },
      PROGRESS_A,
      {
        unit: { kind: 'unassigned' },
        inArea: { ...none, not_followed_up: 1 },
        withoutResidence: 0,
      },
    ]);
  });

  it("gives a unit its own people and its own progress, and nothing of anyone else's", async () => {
    const episodeId = await twoUnits('นางสอง');

    const list = await careMap().list(episodeId, UNIT_A);
    const asked = await careMap().list(episodeId, UNIT_A, `?unit=${UNIT_B_ID}`);

    expect(namesOf(list)).toEqual(['นางสอง หน่วยเอสอง', 'นางสอง หน่วยเอสาม', 'นางสอง หน่วยเอหนึ่ง']);
    expect(list).toMatchObject({ total: 3, withoutResidence: 0, progress: [PROGRESS_A] });
    // Asking for another unit by its ID finds nobody, and gives no sign of who is kept back.
    expect(asked).toMatchObject({ people: [], total: 0, withoutResidence: 0 });
    expect(asked.progress).toEqual([PROGRESS_A]);
  });

  it('lets the district keep to one unit, or to those Unassigned, while progress stays whole', async () => {
    const episodeId = await twoUnits('นางสาม');

    const ofB = await careMap().list(episodeId, DHO, `?unit=${UNIT_B_ID}`);
    const unassigned = await careMap().list(episodeId, DHO, '?unit=unassigned');

    expect(namesOf(ofB)).toEqual(['นางสาม หน่วยบี', 'นางสาม หน่วยบีไม่มีที่อยู่']);
    expect(ofB).toMatchObject({ total: 1, withoutResidence: 1 });
    expect(ofB.progress).toHaveLength(3);
    expect(namesOf(unassigned)).toEqual(['นางสาม ไม่มีหน่วย']);
    expect(unassigned.people[0]?.responsibleUnit).toEqual({ kind: 'unassigned' });
  });
});

describe('a list longer than a page, and its order by last follow-up', () => {
  it('turns pages of fifty, each Person once, with those of no Residence at the end', async () => {
    const ids = Array.from({ length: 101 }, (_, index) => `${String(now)}-${String(index)}`);
    for (const [index, personId] of ids.entries()) {
      await insertPersonWithoutResidence(env.DB, personId, `นางสมมติ ลำดับ${String(index)}`);
      await recordMonitoring(env.DB, personId);
    }
    await monitored('นางสมมติ ในพื้นที่คนเดียว');
    const episodeId = await confirmed();

    const pages = await Promise.all(
      [1, 2, 3, 4].map((page) => careMap().list(episodeId, DHO, `?page=${String(page)}`)),
    );

    expect(pages.map(({ people }) => people.length)).toEqual([50, 50, 2, 0]);
    expect(new Set(pages.flatMap(namesOf)).size).toBe(102);
    expect(namesOf(pages[0] as FollowUpList)[0]).toBe('นางสมมติ ในพื้นที่คนเดียว');
    expect(pages[2]).toMatchObject({ page: 3, total: 1, withoutResidence: 101 });
  });

  it.each([
    ['longest_ago', ['ยังไม่ติดตาม', 'นานแล้ว', 'เมื่อครู่'], 'never followed up first'],
    ['latest', ['เมื่อครู่', 'นานแล้ว', 'ยังไม่ติดตาม'], 'never followed up last'],
  ])('sorts by last follow-up, %s: %s', async (sort, expected) => {
    const named = (word: string) => `นางสมมติ ${word} ${sort}`;
    for (const word of ['เมื่อครู่', 'นานแล้ว', 'ยังไม่ติดตาม']) await monitored(named(word));
    const episodeId = await confirmed();
    await followUp(episodeId, named('เมื่อครู่'), { result: 'reached', effectiveAt: hoursAgo(1) });
    await followUp(episodeId, named('นานแล้ว'), { result: 'reached', effectiveAt: hoursAgo(9) });

    await monitoredWithoutResidence(named('ไม่มีที่อยู่'), UNIT_A_ID);

    const list = await careMap().list(episodeId, UNIT_A, `?sort=${sort}`);

    expect(namesOf(list)).toEqual([...expected, 'ไม่มีที่อยู่'].map(named));
  });
});

describe('when there is no list to read (BEH-001, BEH-006, BEH-008)', () => {
  it('refuses a System Administrator, and records it', async () => {
    const episodeId = await confirmed();

    const response = await careMap().read(episodeId, ADMIN);

    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe('FORBIDDEN');
    expect(await audited('refused', null)).toContainEqual(
      expect.objectContaining({ reason: 'FORBIDDEN' }),
    );
  });

  it.each(['not_activated', 'suspended'] as const)(
    'refuses everyone while the Module is %s',
    async (pm25) => {
      const episodeId = await confirmed();
      const response = await careMap({ pm25 }).read(episodeId, UNIT_A);
      expect(response.status).toBe(403);
      expect(await codeOf(response)).toBe('MODULE_NOT_ACTIVATED');
    },
  );

  it('says of a proposal to anyone but an Event Coordinator what it says of no episode at all', async () => {
    const episodeId = await propose();

    for (const [headers, asked] of [
      [UNIT_A, episodeId],
      [DHO, episodeId],
      [UNIT_A, 'made-up'],
    ] as const) {
      const response = await careMap().read(asked, headers);
      expect(response.status).toBe(404);
      expect(await codeOf(response)).toBe('EPISODE_NOT_FOUND');
    }
    expect(await audited('refused', episodeId)).toHaveLength(2);
    expect(await audited('refused', 'made-up')).toEqual([]);
  });

  it('has none for an episode still proposed, or closed', async () => {
    const proposal = await propose();
    const ofProposal = await careMap().read(proposal, COORDINATOR);
    expect(ofProposal.status).toBe(409);
    expect(await codeOf(ofProposal)).toBe('EPISODE_NOT_OPEN');

    await closeEpisodes(env.DB);
    const ofClosed = await careMap().read(proposal, UNIT_A);
    expect(ofClosed.status).toBe(409);
    expect(await codeOf(ofClosed)).toBe('EPISODE_NOT_OPEN');
  });

  it('has none for a dismissed proposal, which only the district is told of', async () => {
    const episodeId = await propose();
    const dismissed = await careMap().send(
      `/modules/pm25/episodes/${episodeId}/dismiss`,
      COORDINATOR,
      { reason: 'ทดสอบ' },
    );
    expect(dismissed.status).toBe(200);

    expect(await codeOf(await careMap().read(episodeId, DHO))).toBe('EPISODE_NOT_OPEN');
    expect(await codeOf(await careMap().read(episodeId, UNIT_A))).toBe('EPISODE_NOT_FOUND');
  });

  it.each(['?page=0', '?sort=overdue', '?unit=no%20such%20unit%21', '?person=someone'])(
    'refuses a query it does not know: %s',
    async (query) => {
      const response = await careMap().read(await confirmed(), UNIT_A, query);
      expect(response.status).toBe(400);
      expect(await codeOf(response)).toBe('VALIDATION_ERROR');
    },
  );
});

describe('what reading the list leaves in the Audit Log (ADR-0029, BEH-050)', () => {
  it('is the episode, the filters, how many rows and how many on the map, and never who', async () => {
    await monitored('นางสมมติ ตรวจสอบ', { dwelling: house('46/6', 0.04) });
    await monitored('นางสมมติ ตรวจสอบไม่มีพิกัด');
    const episodeId = await confirmed();

    const response = await careMap().read(episodeId, DHO, `?unit=${UNIT_A_ID}&sort=latest`);

    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await audited('granted', episodeId)).toMatchObject([
      {
        details: {
          list: 'pm25-follow-up',
          filters: { page: 1, sort: 'latest', unit: UNIT_A_ID },
          resultCount: 2,
          mappedCount: 1,
        },
      },
    ]);
  });

  it('shows nothing when it cannot be written', async () => {
    await monitored('นางสมมติ ตรวจสอบไม่ได้');
    const episodeId = await confirmed();
    const response = await careMap({
      extra: {
        auditSink: {
          statementFor: (db) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
        },
      },
    }).read(episodeId, UNIT_A);

    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('นางสมมติ');
  });
});

describe("the health officer's guidance (Spec #3 stories 35 and 36)", () => {
  const guidance = {
    version: 'follow-up-guidance-synthetic-test',
    status: 'approved',
    approverRole: 'product_owner',
    approvedOn: '2026-12-16',
    synthetic: true,
    text: 'ข้อความแนะนำสมมติ',
  } as const;

  it('is none until some is approved', async () => {
    const episodeId = await confirmed();
    expect(await careMap().list(episodeId, UNIT_A)).toMatchObject({ guidance: null });

    const draft = { ...guidance, status: 'draft', approvedOn: null } as const;
    const declared = { ...DECLARED_CRITERIA, follow_up_guidance: [draft] };
    expect(await careMap({ declared }).list(episodeId, UNIT_A)).toMatchObject({ guidance: null });
  });

  it('is given in its own words once approved, and makes nobody due', async () => {
    await monitored('นางสมมติ คำแนะนำ');
    const episodeId = await confirmed();
    const declared = { ...DECLARED_CRITERIA, follow_up_guidance: [guidance] };

    const list = await careMap({ declared }).list(episodeId, UNIT_A);

    expect(list).toMatchObject({
      guidance: { version: guidance.version, synthetic: true, text: 'ข้อความแนะนำสมมติ' },
    });
    expect(list.people[0]?.followUp).toEqual({ state: 'not_followed_up', last: null });
  });
});

describe('the list as the registry stands now', () => {
  it('follows a Relocation into the area and out of it at once', async () => {
    const mover = await monitored('นางสมมติ ย้ายบ้าน', { villageCode: `${FOG}01` });
    const episodeId = await confirmed([SMOKE]);
    const relocate = async (villageCode: string) => {
      houses += 1;
      const response = await careMap().send(`${REGISTRY}/people/${mover}/relocation`, UNIT_A, {
        dwelling: { houseNumber: String(houses), villageCode },
        effectiveDate: new Date(now).toISOString().slice(0, 10),
      });
      expect(response.status).toBe(200);
      return namesOf(await careMap().list(episodeId, UNIT_A));
    };

    expect(namesOf(await careMap().list(episodeId, UNIT_A))).toEqual([]);
    expect(await relocate(SMOKE_1)).toEqual(['นางสมมติ ย้ายบ้าน']);
    expect(await relocate(`${CLOUD}01`)).toEqual([]);
  });

  it('holds only those monitored: not someone never enrolled, nor whose enrolment ended', async () => {
    await register('นางสมมติ ไม่เคยติดตาม');
    const handle = await monitored('นางสมมติ ยุติแล้ว');
    const path = `/modules/pm25/people/${handle}/monitoring`;
    const { enrollment } = await (
      await careMap().get(path, UNIT_A)
    ).json<{ enrollment: { handle: string } }>();
    const ended = await careMap().send(`${path}/end`, UNIT_A, {
      enrollment: enrollment.handle,
      reason: 'ทดสอบ',
    });
    expect(ended.status).toBe(200);
    const episodeId = await confirmed();

    expect(await careMap().list(episodeId, UNIT_A)).toMatchObject({
      people: [],
      total: 0,
      withoutResidence: 0,
      progress: [],
    });
  });

  it('flags a Person whose data waits for review, and keeps them on the list (Spec #4 story 46)', async () => {
    await monitored('นางสมมติ รอทบทวน', {
      // Outside the village's subdistrict, so the village is questioned.
      dwelling: {
        houseNumber: '45/1',
        villageCode: SMOKE_1,
        location: { state: 'unverified', latitude: 0.05, longitude: 0.15 },
      },
    });
    const { people } = await careMap().list(await confirmed(), UNIT_A);
    expect(people[0]?.dataQualityReviews).toEqual(['registry.village_location_mismatch']);
  });
});

describe('a Person whose other record was merged into theirs (BEH-018, #113)', () => {
  it('is one Person on the list, with the follow-ups recorded under either ID', async () => {
    await monitored('นางสมมติ เลขเดิม');
    await monitored('นางสมมติ เลขที่ใช้', { dwelling: house('46/10', 0.016) });
    const episodeId = await confirmed();
    await followUp(episodeId, 'นางสมมติ เลขเดิม', { result: 'reached', effectiveAt: hoursAgo(2) });
    await mergeAway(env.DB, 'person', 'นางสมมติ เลขเดิม', 'นางสมมติ เลขที่ใช้');

    const list = await careMap().list(episodeId, UNIT_A);

    expect(namesOf(list)).toEqual(['นางสมมติ เลขที่ใช้']);
    expect(list.total).toBe(1);
    expect(list.people[0]?.followUp).toMatchObject({ state: 'followed_up' });
    expect(list.progress).toMatchObject([{ inArea: { not_followed_up: 0, followed_up: 1 } }]);
    // And one on the map, as they stand on the list (#46).
    expect(list.map.places.map(({ people }) => people)).toEqual([
      [{ personKey: list.people[0]?.personKey, state: 'followed_up', page: 1 }],
    ]);
  });

  it('opens the record that stands, when only the other one was enrolled', async () => {
    await monitored('นางสมมติ เดิมติดตาม');
    await register('นางสมมติ ใช้ไม่ติดตาม');
    await mergeAway(env.DB, 'person', 'นางสมมติ เดิมติดตาม', 'นางสมมติ ใช้ไม่ติดตาม');

    const { people } = await careMap().list(await confirmed(), UNIT_A);

    const opened = await careMap().get(`${REGISTRY}/people/${people[0]?.handle}`, UNIT_A);
    expect(await opened.json()).toMatchObject({ person: { fullName: 'นางสมมติ ใช้ไม่ติดตาม' } });
  });
});

describe("a unit's home during an episode (Spec #3 story 24)", () => {
  it('stays its own list of people, even when the area holds people it monitors', async () => {
    await monitored('นางสมมติ หน้าหลักเดิม');
    await confirmed();

    const response = await careMap().get('/open-events', UNIT_A);

    expect((await response.json<{ entries: unknown[] }>()).entries).toMatchObject([
      { name: 'ฝุ่นสมมติ', becomesHome: false },
    ]);
  });
});

/** A new house in this village, there if a place is given and with no coordinates if not. */
const house = (houseNumber: string, longitude?: number, villageCode = SMOKE_1) => ({
  houseNumber,
  villageCode,
  ...(longitude === undefined
    ? {}
    : { location: { state: 'verified', latitude: 0.05, longitude, accuracyMeters: 8 } }),
});

/** The house of this number, for someone else who lives there. */
async function sameHouse(houseNumber: string, villageCode = SMOKE_1) {
  const response = await careMap().get(`${REGISTRY}/dwellings?village=${villageCode}`, UNIT_A);
  const { dwellings } = await response.json<{
    dwellings: { handle: string; houseNumber: string }[];
  }>();
  return { handle: dwellings.find((each) => each.houseNumber === houseNumber)?.handle };
}

describe('the map beside the list (#46; Spec #3 story 37)', () => {
  it('is one place for a Dwelling, with the follow-up state of each who lives there', async () => {
    await monitored('นางสมมติ กแผนที่ร่วม', { dwelling: house('46/1', 0.02) });
    await monitored('นายสมมติ ขแผนที่ร่วม', { dwelling: await sameHouse('46/1') });
    await monitored('นางสมมติ คแผนที่ลำพัง', { dwelling: house('46/2', 0.03) });
    const episodeId = await confirmed();
    await followUp(episodeId, 'นายสมมติ ขแผนที่ร่วม', {
      result: 'unreachable',
      effectiveAt: hoursAgo(1),
    });

    const { map } = await careMap().list(episodeId, UNIT_A);

    expect(
      map.places.map(({ latitude, longitude, people }) => ({
        latitude,
        longitude,
        states: people.map(({ state }) => state),
      })),
    ).toEqual([
      { latitude: 0.05, longitude: 0.02, states: ['not_followed_up', 'unreachable'] },
      { latitude: 0.05, longitude: 0.03, states: ['not_followed_up'] },
    ]);
    expect(map.unplacedDwellings).toBe(0);
  });

  it('ties a row to its place by a key, and says in the row how far to trust the place, not where it is', async () => {
    await monitored('นางสมมติ กยืนยันแล้ว', { dwelling: house('46/3', 0.0421) });
    await monitored('นางสมมติ ขยังไม่ยืนยัน', {
      dwelling: {
        houseNumber: '46/4',
        villageCode: SMOKE_1,
        location: { state: 'unverified', latitude: 0.0513, longitude: 0.0422 },
      },
    });
    await monitored('นางสมมติ คไม่มีพิกัด', { dwelling: house('46/5') });

    const { people, map } = await careMap().list(await confirmed(), UNIT_A);

    const longitudeOf = (key: string) =>
      map.places.find((place) => place.people.some(({ personKey }) => personKey === key))
        ?.longitude;
    expect(
      people.map(({ personKey, residence }) => [residence?.locationState, longitudeOf(personKey)]),
    ).toEqual([
      ['verified', 0.0421],
      ['unverified', 0.0422],
      ['none', undefined],
    ]);
    expect(JSON.stringify(people)).not.toMatch(/0\.042|0\.0513/);
    expect(map.unplacedDwellings).toBe(1);
  });

  // The rest is what the list and the shared map already do, pinned for PM2.5.
  const longitudesOf = ({ map }: FollowUpList) => map.places.map(({ longitude }) => longitude);

  it("shows a unit its own people's places and no sign of another unit's, and the district everyone's", async () => {
    await monitored('นางสมมติ แผนที่หน่วยเอ', { dwelling: house('46/7', 0.011) });
    await monitored('นางสมมติ แผนที่หน่วยบี', {
      headers: UNIT_B,
      dwelling: house('46/8', 0.012),
    });
    await monitored('นางสมมติ แผนที่ไม่มีหน่วย', {
      headers: DHO,
      responsibleUnit: { kind: 'unassigned' },
      dwelling: house('46/11', 0.017),
    });
    const episodeId = await confirmed();

    expect(longitudesOf(await careMap().list(episodeId, UNIT_A))).toEqual([0.011]);
    expect(longitudesOf(await careMap().list(episodeId, UNIT_B))).toEqual([0.012]);
    expect(longitudesOf(await careMap().list(episodeId, DHO)).toSorted()).toEqual([
      0.011, 0.012, 0.017,
    ]);
    expect(longitudesOf(await careMap().list(episodeId, DHO, '?unit=unassigned'))).toEqual([0.017]);
    // Kept to the same people as the list by its filter, and by asking for another unit to nobody.
    expect(longitudesOf(await careMap().list(episodeId, DHO, `?unit=${UNIT_B_ID}`))).toEqual([
      0.012,
    ]);
    expect((await careMap().list(episodeId, UNIT_A, `?unit=${UNIT_B_ID}`)).map).toEqual({
      places: [],
      unplacedDwellings: 0,
    });
  });

  it('leaves out who lives outside the area, and has nowhere for someone with no Residence', async () => {
    await monitored('นางสมมติ แผนที่ในพื้นที่', { dwelling: house('46/9', 0.013) });
    await monitored('นางสมมติ แผนที่นอกพื้นที่', { dwelling: house('46/9', 0.014, `${CLOUD}01`) });
    await monitoredWithoutResidence('นางสมมติ แผนที่ไม่มีที่อยู่', UNIT_A_ID);

    const list = await careMap().list(await confirmed(), UNIT_A);

    expect(longitudesOf(list)).toEqual([0.013]);
    // Theirs is no Dwelling the map failed to place: the list counts them apart.
    expect(list.map.unplacedDwellings).toBe(0);
    expect(list.withoutResidence).toBe(1);
    expect(list.people[1]?.residence).toBeNull();
  });

  it('holds everyone on every page, and says which page each is on in the order asked for', async () => {
    for (let index = 0; index < 51; index += 1) {
      await monitored(`นางสมมติ หน้า${String(index).padStart(2, '0')}`, {
        dwelling: house(`46/1${String(index).padStart(2, '0')}`, (300 + index) / 10_000),
      });
    }
    const episodeId = await confirmed();
    await followUp(episodeId, 'นางสมมติ หน้า00', { result: 'reached', effectiveAt: hoursAgo(1) });

    const pageOf = ({ map }: FollowUpList, longitude: number) =>
      map.places.find((place) => place.longitude === longitude)?.people[0]?.page;
    const byPlace = await careMap().list(episodeId, UNIT_A, '?page=2');
    const longestAgo = await careMap().list(episodeId, UNIT_A, '?sort=longest_ago');

    expect(byPlace.people).toHaveLength(1);
    expect(byPlace.map.places).toHaveLength(51);
    expect([pageOf(byPlace, 0.03), pageOf(byPlace, 0.035)]).toEqual([1, 2]);
    // Followed up, they come after everyone who is not.
    expect(pageOf(longestAgo, 0.03)).toBe(2);
  });

  it('holds no name, Person ID, Dwelling ID or handle, by keys of this session only (BEH-051)', async () => {
    await monitored('นางสมมติ แผนที่ไร้ชื่อ', { dwelling: house('46/90', 0.015) });
    const episodeId = await confirmed();

    const list = await careMap().list(episodeId, UNIT_A);
    const map = JSON.stringify(list.map);

    const recorded = await env.DB.prepare(
      `SELECT r.person_id AS personId, r.dwelling_id AS dwellingId
         FROM registry_residence_version r
         JOIN registry_person_identity_version i ON i.person_id = r.person_id
        WHERE i.full_name = ?`,
    )
      .bind('นางสมมติ แผนที่ไร้ชื่อ')
      .first<{ personId: string; dwellingId: string }>();
    expect(recorded).not.toBeNull();
    for (const secret of [
      recorded?.personId,
      recorded?.dwellingId,
      list.people[0]?.handle,
      'แผนที่ไร้ชื่อ',
      '46/90',
    ]) {
      expect(map).not.toContain(secret);
    }
    expect(list.map.places).toEqual([
      {
        placeKey: expect.any(String) as string,
        latitude: 0.05,
        longitude: 0.015,
        people: [{ personKey: list.people[0]?.personKey, state: 'not_followed_up', page: 1 }],
      },
    ]);
    const again = await careMap().list(episodeId, UNIT_A);
    expect(again.map).toEqual(list.map);
    const later = await careMap().list(episodeId, as('follow-up-unit-a', 's2'));
    expect(later.map.places[0]?.placeKey).not.toBe(list.map.places[0]?.placeKey);
    expect(later.people[0]?.personKey).not.toBe(list.people[0]?.personKey);
  });
});
