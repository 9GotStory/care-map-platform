import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ModuleActivationStatus } from '@shared/schemas/modules';
import { createApp, type AppDependencies } from './app';
import { MODULES } from './modules';
import { seedAccount } from './test/accounts';
import { registeringAnyway } from './test/registry';

/**
 * The map beside a Flood Event's list (#32; Spec #2 stories 60–66), through the Worker HTTP
 * API against Local D1. Synthetic Data only (ADR-0018): every name, code and position is made
 * up, the positions in open sea, in a synthetic district that is not Song (BEH-058).
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const EVENTS = `${BASE}/api/modules/flood/events`;
const NOW = Date.parse('2026-12-15T03:00:00.000Z');

type Headers = Record<string, string>;
const as = (subject: string, session = 's1'): Headers => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': session,
});
const COORDINATOR = as('map-coordinator');
const DHO = as('map-dho');
const UNIT_A = as('map-unit-a');
const UNIT_B = as('map-unit-b');
const ADMIN = as('map-admin');

const UNIT_A_ID = 'SU-T32-A';
const UNIT_B_ID = 'SU-T32-B';

const SUBDISTRICT = '990195';
const [SHARED_VILLAGE, UNITS_VILLAGE] = ['99019501', '99019502'];

interface Scene {
  /** Whether synthetic criteria are in force, so that the list has order numbers. */
  synthetic?: 'on' | 'off';
  extra?: AppDependencies;
}

function careMap({ synthetic = 'on', extra }: Scene = {}) {
  const deployment = { ...env, SYNTHETIC_CRITERIA: synthetic } as unknown as Cloudflare.Env;
  const app = createApp({
    now: () => NOW,
    modules: MODULES,
    moduleStatuses: {
      read: async () =>
        new Map<string, ModuleActivationStatus>([
          ['registry', 'activated'],
          ['flood', 'activated'],
        ]),
    },
    ...extra,
  });
  return {
    read: (url: string, headers: Headers) => app.request(url, { headers }, deployment),
    send: (url: string, headers: Headers, body: unknown) =>
      app.request(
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
        deployment,
      ),
  };
}

const { read, send } = careMap();

beforeAll(async () => {
  for (const [index, subject, roles, permissionSets] of [
    [1, 'map-coordinator', [{ role: 'district_health_office_staff' }], ['event_coordinator']],
    [2, 'map-dho', [{ role: 'district_health_office_staff' }], []],
    [3, 'map-unit-a', [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }], []],
    [4, 'map-unit-b', [{ role: 'service_unit_staff', serviceUnitId: UNIT_B_ID }], []],
    [5, 'map-admin', [{ role: 'system_administrator' }], ['audit_viewer']],
  ] as const) {
    await seedAccount(env.DB, {
      userId: `0b9f6a2e-0000-4000-8000-0000000032a${index}`,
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
  await masterData('/subdistricts', { code: SUBDISTRICT, name: 'ทดสอบแผนที่' });
  for (const [index, name] of ['บ้านแผนที่หนึ่ง', 'บ้านแผนที่สอง', 'บ้านแผนที่สาม'].entries()) {
    await masterData('/villages', { subdistrictCode: SUBDISTRICT, villageNumber: index + 1, name });
  }
  for (const serviceUnitId of [UNIT_A_ID, UNIT_B_ID]) {
    await masterData('/service-units', {
      serviceUnitId,
      name: `หน่วยทดสอบ ${serviceUnitId}`,
      kind: 'health_promoting_hospital',
    });
  }
});

beforeEach(async () => {
  await env.DB.prepare(
    "UPDATE flood_event SET closed_at = '2026-12-15T02:30:00.000Z', closed_by = 'test' WHERE closed_at IS NULL",
  ).run();
});

const at = (latitude: number, longitude: number) => ({
  state: 'verified',
  latitude,
  longitude,
  accuracyMeters: 8,
});

async function register(headers: Headers, fullName: string, dwelling: unknown): Promise<void> {
  const response = await registeringAnyway((body) => send(`${REGISTRY}/people`, headers, body), {
    fullName,
    sex: 'female',
    dateOfBirth: { precision: 'date', date: '1944-12-01' },
    dwelling,
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 3, carriedOutOn: '2026-12-13' },
  });
  expect(response.status).toBe(201);
}

/** The handle of the Dwelling with this house number, to register another resident at. */
async function dwellingAt(villageCode: string, houseNumber: string) {
  const options = await read(`${REGISTRY}/dwellings?village=${villageCode}`, UNIT_A);
  const { dwellings } = (await options.json()) as {
    dwellings: { handle: string; houseNumber: string }[];
  };
  return { handle: dwellings.find((dwelling) => dwelling.houseNumber === houseNumber)?.handle };
}

async function declare(villageCodes: string[]): Promise<string> {
  const response = await send(EVENTS, COORDINATOR, {
    name: 'น้ำท่วมสมมติ',
    startedAt: '2026-12-14T23:00:00.000Z',
    area: { subdistrictCodes: [], villageCodes },
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { eventId: string }).eventId;
}

/** A house two people share, one with one resident, and one nobody has placed. */
beforeAll(async () => {
  await register(UNIT_A, 'นางสมมติ บ้านร่วมหนึ่ง', {
    houseNumber: '1',
    villageCode: SHARED_VILLAGE,
    location: at(0.05, 0.0625),
  });
  await register(UNIT_A, 'นายสมมติ บ้านร่วมสอง', await dwellingAt(SHARED_VILLAGE, '1'));
  await register(UNIT_A, 'นางสมมติ อยู่ลำพัง', {
    houseNumber: '2',
    villageCode: SHARED_VILLAGE,
    location: at(0.07, 0.08),
  });
  await register(UNIT_A, 'นายสมมติ ไร้พิกัด', { houseNumber: '3', villageCode: SHARED_VILLAGE });
});

interface MappedList {
  people: { handle: string; fullName: string; mapKey: string; orderNumber: number | null }[];
  map: {
    places: {
      place: string;
      latitude: number;
      longitude: number;
      people: { person: string; orderNumber: number | null; status: string; page: number }[];
    }[];
    unplaced: { dwellings: number; orderNumbers: number[] };
  };
}

async function listOf(eventId: string, headers: Headers, query = '', scene?: Scene) {
  const response = await careMap(scene).read(`${EVENTS}/${eventId}/people?${query}`, headers);
  expect(response.status).toBe(200);
  return (await response.json()) as MappedList;
}

describe('the places on the map (Spec #2 stories 60, 62 and 63)', () => {
  it('is one place for a Dwelling, carrying the order number and status of each who lives there', async () => {
    const { map } = await listOf(await declare([SHARED_VILLAGE]), UNIT_A);

    expect(
      map.places.map(({ latitude, longitude, people }) => ({
        latitude,
        longitude,
        people: people.map(({ orderNumber, status }) => [orderNumber, status]),
      })),
    ).toEqual([
      {
        latitude: 0.05,
        longitude: 0.0625,
        people: [
          [1, 'not_contacted'],
          [2, 'not_contacted'],
        ],
      },
      { latitude: 0.07, longitude: 0.08, people: [[3, 'not_contacted']] },
    ]);
  });

  it('counts the Dwellings it cannot place, and says who still on the list lives there', async () => {
    const { map } = await listOf(await declare([SHARED_VILLAGE]), UNIT_A);

    expect(map.unplaced).toEqual({ dwellings: 1, orderNumbers: [4] });
  });
});

describe('what ties the map to the list, and what the map never says (story 66, BEH-035, BEH-051)', () => {
  const placeOf = ({ people, map }: MappedList, fullName: string) => {
    const key = people.find((row) => row.fullName === fullName)?.mapKey;
    return map.places.find((place) => place.people.some(({ person }) => person === key));
  };

  it('finds the place of a row by its key, the same each time the list is read in a session', async () => {
    const eventId = await declare([SHARED_VILLAGE]);
    const [first, again] = [await listOf(eventId, UNIT_A), await listOf(eventId, UNIT_A)];

    const alone = placeOf(first, 'นางสมมติ อยู่ลำพัง');
    expect(alone).toMatchObject({ latitude: 0.07, longitude: 0.08 });
    expect(placeOf(again, 'นางสมมติ อยู่ลำพัง')).toEqual(alone);
    expect(placeOf(first, 'นางสมมติ บ้านร่วมหนึ่ง')).toBe(placeOf(first, 'นายสมมติ บ้านร่วมสอง'));
    // Every key is its own, so that no two people or places are ever taken for one.
    const keys = first.map.places.flatMap(({ place, people }) => [
      place,
      ...people.map(({ person }) => person),
    ]);
    expect(new Set(keys).size).toBe(5);
  });

  it('gives other keys in another session', async () => {
    const eventId = await declare([SHARED_VILLAGE]);
    const mine = await listOf(eventId, UNIT_A);
    const later = await listOf(eventId, as('map-unit-a', 's2'));

    const keysOf = ({ people, map }: MappedList) => [
      ...people.map(({ mapKey }) => mapKey),
      ...map.places.map(({ place }) => place),
    ];
    expect(keysOf(later).filter((key) => keysOf(mine).includes(key))).toEqual([]);
  });

  it('holds no name, Person ID, Dwelling ID or handle', async () => {
    const list = await listOf(await declare([SHARED_VILLAGE]), UNIT_A);
    const map = JSON.stringify(list.map);

    const { results } = await env.DB.prepare(
      `SELECT r.person_id AS personId, r.dwelling_id AS dwellingId, i.full_name AS fullName
         FROM registry_residence_version r
         JOIN registry_person_identity_version i ON i.person_id = r.person_id`,
    ).all<{ personId: string; dwellingId: string; fullName: string }>();
    expect(results.length).toBeGreaterThanOrEqual(4);
    for (const { personId, dwellingId, fullName } of results) {
      expect(map).not.toContain(personId);
      expect(map).not.toContain(dwellingId);
      expect(map).not.toContain(fullName);
    }
    for (const { handle } of list.people) expect(map).not.toContain(handle);
    expect(Object.keys(list.map.places[0] ?? {}).sort()).toEqual([
      'latitude',
      'longitude',
      'people',
      'place',
    ]);
  });
});

describe('whose places the map shows (BEH-002; Spec #2 story 60)', () => {
  beforeAll(async () => {
    for (const [headers, fullName, houseNumber, longitude] of [
      [UNIT_A, 'นางสมมติ แผนที่หน่วยเอ', '1', 0.01],
      [UNIT_B, 'นางสมมติ แผนที่หน่วยบี', '2', 0.02],
    ] as const) {
      await register(headers, fullName, {
        houseNumber,
        villageCode: UNITS_VILLAGE,
        location: at(0.05, longitude),
      });
    }
  });
  const longitudesOf = ({ map }: MappedList) => map.places.map(({ longitude }) => longitude);

  it("shows a unit its own people's places and no sign of another unit's, and the district everyone's", async () => {
    const eventId = await declare([UNITS_VILLAGE]);

    expect(longitudesOf(await listOf(eventId, UNIT_A))).toEqual([0.01]);
    expect(longitudesOf(await listOf(eventId, UNIT_B))).toEqual([0.02]);
    expect(longitudesOf(await listOf(eventId, DHO))).toEqual([0.01, 0.02]);
  });

  it('is kept to the same people as the list by every filter', async () => {
    const eventId = await declare([UNITS_VILLAGE]);

    expect(longitudesOf(await listOf(eventId, DHO, `unit=${UNIT_B_ID}`))).toEqual([0.02]);
    const none = await listOf(eventId, DHO, 'status=evacuated');
    expect(none.map).toEqual({ places: [], unplaced: { dwellings: 0, orderNumbers: [] } });
  });
});
