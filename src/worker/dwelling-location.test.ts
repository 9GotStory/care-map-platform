import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp, type AppDependencies } from './app';
import { registryModule } from './modules/registry/manifest';
import { seedAccount } from './test/accounts';
import { activateModule } from './test/modules';
import { named, registeringAnyway } from './test/registry';

/**
 * A Dwelling's location and the village check (#17), through the Worker HTTP API
 * against Local D1. Synthetic Data only (ADR-0018): every name, code and position
 * is made up. The positions fall in the synthetic subdistrict boundaries that
 * vitest.worker.config.ts configures: squares in open sea off 0°N 0°E.
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const NOW = Date.parse('2026-12-14T03:00:00.000Z');

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000017a1';
const UNIT_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000017a2';

const as = (subject: string, session = 'session-1') => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': session,
});
const ADMIN = as('location-admin');
const UNIT = as('location-unit');

const UNIT_ID = 'SU-T17-A';
/** A subdistrict whose configured boundary is the square from 0°E to 0.1°E. */
const WEST_SUBDISTRICT = '990170';
/** A subdistrict whose configured boundary is the square from 0.1°E to 0.2°E. */
const EAST_SUBDISTRICT = '990171';
const WEST_VILLAGE = '99017001';

/** Positions inside each synthetic boundary, and one outside them all. */
const IN_WEST = { latitude: 0.05, longitude: 0.05 };
const IN_EAST = { latitude: 0.05, longitude: 0.15 };
const OUTSIDE = { latitude: 0.5, longitude: 0.5 };

const at = (now: number): AppDependencies => ({ now: () => now });

function send(
  method: 'POST' | 'PUT',
  url: string,
  headers: Record<string, string>,
  body: unknown,
  dependencies: AppDependencies = at(NOW),
) {
  return createApp(dependencies).request(
    url,
    {
      method,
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

function read(url: string, headers: Record<string, string>) {
  return createApp(at(NOW)).request(url, { headers }, env);
}

/** The minimum registration, at a new Dwelling in this village with this location. */
const registration = (fullName: string, villageCode: string, location?: unknown) => ({
  ...named(fullName),
  sex: 'male',
  dateOfBirth: { precision: 'year', year: 1950 },
  dwelling: { houseNumber: '7', villageCode, ...(location === undefined ? {} : { location }) },
  nationalId: { answer: 'reason', reason: 'no_card' },
  adl: { totalScore: 4, carriedOutOn: '2026-12-13' },
});

async function register(registered: object) {
  const response = await registeringAnyway(
    (body) => send('POST', `${REGISTRY}/people`, UNIT, body),
    registered,
  );
  expect(response.status).toBe(201);
  return (await response.json()) as { handle: string };
}

interface Dwelling {
  location: { state: string; accuracyMeters: number | null };
  village: { code: string };
  dataQualityReviews: string[];
}

async function dwellingOf(handle: string): Promise<Dwelling> {
  const response = await read(`${REGISTRY}/people/${handle}`, UNIT);
  expect(response.status).toBe(200);
  return ((await response.json()) as { person: { dwelling: Dwelling } }).person.dwelling;
}

beforeAll(async () => {
  await seedAccount(env.DB, {
    userId: ADMIN_ID,
    displayName: 'ผู้ดูแลระบบ พิกัด',
    status: 'approved',
    issuer: 'test',
    subject: 'location-admin',
    roles: [{ role: 'system_administrator' }],
  });
  await seedAccount(env.DB, {
    userId: UNIT_STAFF_ID,
    displayName: 'เจ้าหน้าที่ พิกัด',
    status: 'approved',
    issuer: 'test',
    subject: 'location-unit',
    roles: [{ role: 'service_unit_staff', serviceUnitId: UNIT_ID }],
  });
  await activateModule(
    env.DB,
    registryModule.moduleId,
    registryModule.processingDeclaration.version,
    ADMIN_ID,
  );
  const masterData = `${REGISTRY}/master-data`;
  for (const [path, body] of [
    ['/subdistricts', { code: WEST_SUBDISTRICT, name: 'ตำบลพิกัดตะวันตก' }],
    ['/subdistricts', { code: EAST_SUBDISTRICT, name: 'ตำบลพิกัดตะวันออก' }],
    ['/villages', { subdistrictCode: WEST_SUBDISTRICT, villageNumber: 1, name: 'บ้านพิกัดหนึ่ง' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_ID, name: 'รพ.สต.พิกัด', kind: 'health_promoting_hospital' },
    ],
  ] as const) {
    expect((await send('POST', `${masterData}${path}`, ADMIN, body)).status).toBe(201);
  }
});

describe('a Dwelling location and how far to trust it (#1 story 83)', () => {
  it('records a location taken from the device at the house as verified, with its accuracy', async () => {
    const { handle } = await register(
      registration('นายสมมติ พิกัดหนึ่ง', WEST_VILLAGE, {
        state: 'verified',
        ...IN_WEST,
        accuracyMeters: 12,
      }),
    );

    expect((await dwellingOf(handle)).location).toEqual({ state: 'verified', accuracyMeters: 12 });
  });
});

describe('characterization', () => {
  it('accepts a verified location exactly 100 metres accurate', async () => {
    const { handle } = await register(
      registration('นายสมมติ พิกัดร้อยเมตร', WEST_VILLAGE, {
        state: 'verified',
        ...IN_WEST,
        accuracyMeters: 100,
      }),
    );

    expect((await dwellingOf(handle)).location).toEqual({ state: 'verified', accuracyMeters: 100 });
  });

  it('records a pin placed on a map as unverified, with no accuracy', async () => {
    const { handle } = await register(
      registration('นายสมมติ พิกัดสอง', WEST_VILLAGE, { state: 'unverified', ...IN_WEST }),
    );

    expect((await dwellingOf(handle)).location).toEqual({
      state: 'unverified',
      accuracyMeters: null,
    });
  });

  it.each([
    ['left out', undefined],
    ['stated as none', { state: 'none' }],
  ])('records no location when it is %s', async (_, location) => {
    const { handle } = await register(registration('นายสมมติ ไม่มีพิกัด', WEST_VILLAGE, location));

    expect((await dwellingOf(handle)).location).toEqual({ state: 'none', accuracyMeters: null });
  });

  it.each([
    ['a verified location with no accuracy', { state: 'verified', ...IN_WEST }],
    [
      'an unverified location with an accuracy',
      { state: 'unverified', ...IN_WEST, accuracyMeters: 5 },
    ],
    ['no location with a position', { state: 'none', ...IN_WEST }],
    ['a latitude past the pole', { state: 'unverified', latitude: 91, longitude: 0.05 }],
    ['a state it does not know', { state: 'guessed', ...IN_WEST }],
    [
      'a verified location coarser than 100 metres',
      { state: 'verified', ...IN_WEST, accuracyMeters: 100.5 },
    ],
  ])('refuses %s', async (_, location) => {
    const response = await send(
      'POST',
      `${REGISTRY}/people`,
      UNIT,
      registration('นายสมมติ พิกัดผิด', WEST_VILLAGE, location),
    );

    expect(response.status).toBe(400);
  });
});

describe('the village is checked against the location, never decided by it (#1 story 82)', () => {
  it('raises a Data Quality Review item when the location falls in another subdistrict, keeping the village', async () => {
    const saved = await register(
      registration('นายสมมติ ต่างตำบล', WEST_VILLAGE, {
        state: 'verified',
        ...IN_EAST,
        accuracyMeters: 8,
      }),
    );
    const dwelling = await dwellingOf(saved.handle);
    expect(dwelling.village.code).toBe(WEST_VILLAGE);
    expect(dwelling.dataQualityReviews).toEqual(['registry.village_location_mismatch']);
  });
});

describe('characterization: the village check', () => {
  it("raises nothing when the location falls in the village's own subdistrict", async () => {
    const saved = await register(
      registration('นายสมมติ ตรงตำบล', WEST_VILLAGE, { state: 'unverified', ...IN_WEST }),
    );
    expect((await dwellingOf(saved.handle)).dataQualityReviews).toEqual([]);
  });

  it('raises an item when the location falls in no configured boundary at all', async () => {
    const saved = await register(
      registration('นายสมมติ นอกเขต', WEST_VILLAGE, {
        state: 'verified',
        ...OUTSIDE,
        accuracyMeters: 30,
      }),
    );
    expect((await dwellingOf(saved.handle)).dataQualityReviews).toEqual([
      'registry.village_location_mismatch',
    ]);
  });

  it('checks nothing when there is no location', async () => {
    const saved = await register(registration('นายสมมติ ยังไม่มีพิกัด', WEST_VILLAGE));
    expect((await dwellingOf(saved.handle)).dataQualityReviews).toEqual([]);
  });
});

describe('the list works without the map (#1 story 70)', () => {
  it('keeps a Dwelling with no location in the list, marked as having none', async () => {
    await register(registration('นายสมมติ รายชื่อไม่มีพิกัด', WEST_VILLAGE));
    await register(
      registration('นายสมมติ รายชื่อมีพิกัด', WEST_VILLAGE, {
        state: 'verified',
        ...IN_WEST,
        accuracyMeters: 10,
      }),
    );

    const response = await read(`${REGISTRY}/people`, UNIT);
    expect(response.status).toBe(200);
    const { people } = (await response.json()) as {
      people: { fullName: string; location: string }[];
    };
    const marked = Object.fromEntries(people.map(({ fullName, location }) => [fullName, location]));
    expect(marked['นายสมมติ รายชื่อไม่มีพิกัด']).toBe('none');
    expect(marked['นายสมมติ รายชื่อมีพิกัด']).toBe('verified');
  });
});
