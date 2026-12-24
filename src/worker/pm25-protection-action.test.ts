import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp, type AppDependencies } from './app';
import { mockAirQualityProvider } from './modules/pm25/air-quality/mock-provider';
import { createPm25Module } from './modules/pm25/manifest';
import { registryModule } from './modules/registry/manifest';
import { createScheduledHandler } from './scheduled';
import { seedAccount } from './test/accounts';
import { clearPm25, closeEpisodes } from './test/pm25';
import { named, registeringAnyway } from './test/registry';
import { withStatuses } from './test/modules';

/**
 * Area-based Protection within a PM2.5 Episode (#49; Spec #3 stories 63–70), through the
 * Worker HTTP API against Local D1. Synthetic Data only (ADR-0018): every name, number and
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
const DHO = as('protect-dho');
const COORDINATOR = as('protect-coordinator');
const UNIT_A = as('protect-unit-a');
const UNIT_B = as('protect-unit-b');
const ADMIN = as('protect-admin');
/** Service Unit Staff of unit A and District Health Office Staff at once. */
const BOTH = as('protect-both');

const UNIT_A_ID = 'SU-T49-A';
const UNIT_B_ID = 'SU-T49-B';
const UNIT_A_NAME = 'รพ.สต.ทดสอบป้องกันเอ';
const UNIT_B_NAME = 'รพ.สต.ทดสอบป้องกันบี';

/** The synthetic subdistricts of the Geographic Scope, each with one village. */
const PLACES = [
  { code: '994901', name: 'ทดสอบหมอกควัน', village: 'บ้านหมอกควันหนึ่ง' },
  { code: '994902', name: 'ทดสอบลมแรง', village: 'บ้านลมแรงหนึ่ง' },
  { code: '994903', name: 'ทดสอบห่างไกล', village: 'บ้านห่างไกลหนึ่ง' },
] as const;
const [SMOKE, WIND, FAR] = PLACES.map(({ code }) => code) as [string, string, string];

const square = [[[[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1], [0, 0]]]]; // prettier-ignore

/** Care Map as this scene has it, with smoke in every subdistrict. */
function careMap({
  extra,
  pm25 = 'activated',
}: { extra?: AppDependencies; pm25?: 'activated' | 'not_activated' | 'suspended' } = {}) {
  const deployment = {
    ...env,
    GEOGRAPHIC_SCOPE_DISTRICT: '9949',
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
      modules: [registryModule, createPm25Module(provider)],
      now: () => now,
      ...extra,
    },
    [
      ['registry', 'activated'],
      ['pm25', pm25],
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
    /** Records a Protection Action within this episode. */
    protect: (episodeId: string, headers: Headers, body: Record<string, unknown>) =>
      send(`${PM25}/episodes/${episodeId}/protection-actions`, headers, {
        action: crypto.randomUUID(),
        ...body,
      }),
  };
}

beforeAll(async () => {
  for (const [index, subject, role, unit, permissionSets] of [
    [1, 'protect-dho', 'district_health_office_staff', undefined, []],
    [2, 'protect-coordinator', 'district_health_office_staff', undefined, ['event_coordinator']],
    [3, 'protect-unit-a', 'service_unit_staff', UNIT_A_ID, []],
    [4, 'protect-unit-b', 'service_unit_staff', UNIT_B_ID, []],
    [5, 'protect-admin', 'system_administrator', undefined, ['audit_viewer']],
  ] as const) {
    await seedAccount(env.DB, {
      userId: `0b9f6a2e-0000-4000-8000-0000000049a${index}`,
      displayName: `ผู้ใช้สมมติ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [{ role, ...(unit === undefined ? {} : { serviceUnitId: unit }) }],
      permissionSets: [...permissionSets],
    });
  }
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000049a6',
    displayName: 'ผู้ใช้สมมติ protect-both',
    status: 'approved',
    issuer: 'test',
    subject: 'protect-both',
    roles: [
      { role: 'service_unit_staff', serviceUnitId: UNIT_A_ID },
      { role: 'district_health_office_staff' },
    ],
    permissionSets: [],
  });
  const masterData = async (path: string, body: unknown) =>
    expect((await careMap().send(`${REGISTRY}/master-data${path}`, ADMIN, body)).status).toBe(201);
  for (const { code, name, village } of PLACES) {
    await masterData('/subdistricts', { code, name });
    await masterData('/villages', { subdistrictCode: code, villageNumber: 1, name: village });
  }
  for (const [serviceUnitId, name] of [
    [UNIT_A_ID, UNIT_A_NAME],
    [UNIT_B_ID, UNIT_B_NAME],
  ]) {
    await masterData('/service-units', { serviceUnitId, name, kind: 'health_promoting_hospital' });
  }
});

// Each test starts with no episode.
beforeEach(async () => {
  now += DAY;
  await clearPm25(env.DB);
});

/** Confirms the PM2.5 Episode proposed on the smoke now over these subdistricts, and gives its ID. */
async function confirmed(
  subdistrictCodes: string[] = [SMOKE],
  extra?: AppDependencies,
): Promise<string> {
  const { tick, get, send } = careMap({ extra });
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

const codeOf = async (response: Response) =>
  (await response.json<{ error: { code: string } }>()).error.code;

/** What an episode's Protection Actions read as. */
interface ProtectionList {
  types: { code: string; label: string; unit: string }[];
  actions: Record<string, unknown>[];
  totals: Record<string, unknown>[];
  subdistricts: Record<string, unknown>[];
  recorder: Record<string, unknown>;
}

const protectionOf = async (episodeId: string, headers: Headers = DHO) => {
  const response = await careMap().get(`${PM25}/episodes/${episodeId}/protection-actions`, headers);
  expect(response.status).toBe(200);
  return response.json<ProtectionList>();
};

describe('recording a Protection Action (Spec #3 stories 63, 65 and 68)', () => {
  it('records masks handed out by a unit, in pieces, with its dated stamp', async () => {
    const episodeId = await confirmed();
    now += 3 * 3_600_000;

    const response = await careMap().protect(episodeId, UNIT_A, {
      subdistrictCode: SMOKE,
      type: 'masks',
      quantity: 200,
      effectiveAt: hoursAgo(2),
    });

    expect(response.status).toBe(201);
    const action = {
      subdistrict: { code: SMOKE, name: 'ทดสอบหมอกควัน' },
      type: 'masks',
      label: 'แจกหน้ากาก',
      quantity: 200,
      unit: 'ชิ้น',
      recorded: {
        effectiveAt: hoursAgo(2),
        enteredAt: new Date(now).toISOString(),
        by: 'ผู้ใช้สมมติ protect-unit-a',
        organization: { kind: 'unit', name: UNIT_A_NAME },
      },
    };
    expect(await response.json()).toEqual({ protectionAction: action });
    expect((await protectionOf(episodeId)).actions).toEqual([action]);
  });
});

describe('who recorded it (Spec #3 stories 63, 65 and 66)', () => {
  it('keeps the District Health Office as the recorder, in a subdistrict outside the episode area', async () => {
    const episodeId = await confirmed([SMOKE]);

    const response = await careMap().protect(episodeId, DHO, {
      subdistrictCode: FAR,
      type: 'loudspeaker',
      quantity: 3,
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      protectionAction: {
        subdistrict: { code: FAR, name: 'ทดสอบห่างไกล' },
        unit: 'ครั้ง',
        recorded: {
          effectiveAt: new Date(now).toISOString(),
          organization: { kind: 'district_health_office' },
        },
      },
    });
  });

  it('keeps the office for an account that is also Service Unit Staff, as its home is the office', async () => {
    const episodeId = await confirmed();

    const response = await careMap().protect(episodeId, BOTH, {
      subdistrictCode: SMOKE,
      type: 'clean_air_room',
      quantity: 1,
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      protectionAction: { recorded: { organization: { kind: 'district_health_office' } } },
    });
  });
});

describe('where it was done (Spec #3 story 63)', () => {
  it('is refused for a subdistrict outside the Geographic Scope, and nothing is recorded', async () => {
    const episodeId = await confirmed();

    const response = await careMap().protect(episodeId, UNIT_A, {
      subdistrictCode: '995001',
      type: 'masks',
      quantity: 10,
    });

    expect(response.status).toBe(422);
    expect(await codeOf(response)).toBe('SUBDISTRICT_OUT_OF_SCOPE');
    expect((await protectionOf(episodeId)).actions).toEqual([]);
  });
});

describe('what was done, and how much (Spec #3 stories 63 and 64)', () => {
  it('is refused for a type outside the declared list', async () => {
    const episodeId = await confirmed();

    const response = await careMap().protect(episodeId, UNIT_A, {
      subdistrictCode: SMOKE,
      type: 'sandbags',
      quantity: 10,
    });

    expect(response.status).toBe(422);
    expect(await codeOf(response)).toBe('TYPE_NOT_DECLARED');
    expect((await protectionOf(episodeId)).actions).toEqual([]);
  });

  it('counts only a whole number of one or more, in the unit of its type', async () => {
    const episodeId = await confirmed();

    for (const quantity of [0, -5, 2.5, '20']) {
      const response = await careMap().protect(episodeId, UNIT_A, {
        subdistrictCode: SMOKE,
        type: 'volunteer_warning',
        quantity,
      });
      expect(response.status).toBe(400);
    }
    const counted = await careMap().protect(episodeId, UNIT_A, {
      subdistrictCode: SMOKE,
      type: 'volunteer_warning',
      quantity: 4,
    });

    expect(counted.status).toBe(201);
    expect((await protectionOf(episodeId)).actions).toEqual([
      expect.objectContaining({ type: 'volunteer_warning', quantity: 4, unit: 'หมู่บ้าน' }),
    ]);
  });
});

describe('no Person (Spec #3 story 67; BEH-043)', () => {
  it('accepts no field naming a Person, and records nothing for one sent', async () => {
    const episodeId = await confirmed();
    const done = { subdistrictCode: SMOKE, type: 'masks', quantity: 5 };

    for (const naming of [{ person: 'นางสมมติ ได้หน้ากาก' }, { personId: crypto.randomUUID() }]) {
      const response = await careMap().protect(episodeId, UNIT_A, { ...done, ...naming });
      expect(response.status).toBe(400);
    }
    expect((await protectionOf(episodeId)).actions).toEqual([]);
    expect((await careMap().protect(episodeId, UNIT_A, done)).status).toBe(201);
  });

  it('adds nobody to the registry, whoever records it', async () => {
    const episodeId = await confirmed();
    const peopleKnown = async () => {
      const response = await careMap().get(`${REGISTRY}/people`, DHO);
      expect(response.status).toBe(200);
      return (await response.json<{ total: number }>()).total;
    };
    const before = await peopleKnown();

    for (const headers of [UNIT_A, DHO]) {
      const done = { subdistrictCode: FAR, type: 'masks', quantity: 500 };
      expect((await careMap().protect(episodeId, headers, done)).status).toBe(201);
    }

    expect(await peopleKnown()).toBe(before);
  });
});

describe('only within a confirmed, open episode (Spec #3, Recording only within an episode)', () => {
  const done = { subdistrictCode: SMOKE, type: 'masks', quantity: 50 };

  it('is refused while the episode is only proposed, and unseen by a unit', async () => {
    const { tick, get } = careMap();
    await tick();
    const { entries } = await (
      await get('/open-events', COORDINATOR)
    ).json<{ entries: { key: string }[] }>();
    const episodeId = entries[0]?.key ?? '';

    const byUnit = await careMap().protect(episodeId, UNIT_A, done);
    const byCoordinator = await careMap().protect(episodeId, COORDINATOR, done);

    expect(byUnit.status).toBe(404);
    expect(await codeOf(byUnit)).toBe('EPISODE_NOT_FOUND');
    expect(byCoordinator.status).toBe(409);
    expect(await codeOf(byCoordinator)).toBe('EPISODE_NOT_OPEN');
  });

  it('is refused once the episode is closed, keeping what was recorded while it was open', async () => {
    const episodeId = await confirmed();
    expect((await careMap().protect(episodeId, UNIT_A, done)).status).toBe(201);
    await closeEpisodes(env.DB);

    const response = await careMap().protect(episodeId, UNIT_A, done);

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('EPISODE_NOT_OPEN');
    expect((await protectionOf(episodeId, UNIT_A)).actions).toHaveLength(1);
  });

  it('is refused for an episode that never was', async () => {
    const response = await careMap().protect(crypto.randomUUID(), UNIT_A, done);

    expect(response.status).toBe(404);
    expect(await codeOf(response)).toBe('EPISODE_NOT_FOUND');
  });
});

describe('when it was done (Spec #3 story 68)', () => {
  const done = { subdistrictCode: SMOKE, type: 'clean_air_room', quantity: 2 };

  it('is refused in the future, or before the episode was confirmed', async () => {
    const episodeId = await confirmed();
    now += 6 * 3_600_000;

    const ahead = await careMap().protect(episodeId, UNIT_A, {
      ...done,
      effectiveAt: new Date(now + 60_000).toISOString(),
    });
    const before = await careMap().protect(episodeId, UNIT_A, {
      ...done,
      effectiveAt: hoursAgo(7),
    });

    expect(ahead.status).toBe(422);
    expect(await codeOf(ahead)).toBe('EFFECTIVE_IN_FUTURE');
    expect(before.status).toBe(422);
    expect(await codeOf(before)).toBe('EFFECTIVE_BEFORE_EPISODE');
    expect((await protectionOf(episodeId)).actions).toEqual([]);
  });

  it('may be any time since the episode was confirmed, up to now', async () => {
    const episodeId = await confirmed();
    now += 6 * 3_600_000;

    for (const effectiveAt of [hoursAgo(6), new Date(now).toISOString()]) {
      expect((await careMap().protect(episodeId, UNIT_A, { ...done, effectiveAt })).status).toBe(
        201,
      );
    }
  });
});

describe('saved twice (Spec #3 story 63)', () => {
  it('records once what is sent again because the answer never came back', async () => {
    const episodeId = await confirmed();
    const done = {
      action: crypto.randomUUID(),
      subdistrictCode: SMOKE,
      type: 'masks',
      quantity: 120,
    };

    const first = await careMap().protect(episodeId, UNIT_A, done);
    const again = await careMap().protect(episodeId, UNIT_A, done);

    expect(first.status).toBe(201);
    expect(again.status).toBe(201);
    expect(await again.json()).toEqual(await first.json());
    expect((await protectionOf(episodeId)).actions).toHaveLength(1);
  });

  it('refuses the same ID for another action', async () => {
    const episodeId = await confirmed();
    const action = crypto.randomUUID();
    const done = { action, subdistrictCode: SMOKE, type: 'masks', quantity: 120 };
    expect((await careMap().protect(episodeId, UNIT_A, done)).status).toBe(201);

    for (const [headers, other] of [
      [UNIT_A, { ...done, quantity: 121 }],
      [UNIT_B, done],
    ] as const) {
      const response = await careMap().protect(episodeId, headers, other);
      expect(response.status).toBe(409);
      expect(await codeOf(response)).toBe('ACTION_ID_TAKEN');
    }
    expect((await protectionOf(episodeId)).actions).toEqual([
      expect.objectContaining({ quantity: 120 }),
    ]);
  });
});

describe('saved twice, across a close or with another time (review of #49)', () => {
  it('answers a save sent again after the episode closed as recorded, once', async () => {
    const episodeId = await confirmed();
    const done = {
      action: crypto.randomUUID(),
      subdistrictCode: SMOKE,
      type: 'masks',
      quantity: 9,
    };
    const first = await careMap().protect(episodeId, UNIT_A, done);
    await closeEpisodes(env.DB);

    const again = await careMap().protect(episodeId, UNIT_A, done);

    expect(again.status).toBe(201);
    expect(await again.json()).toEqual(await first.json());
    expect((await protectionOf(episodeId)).actions).toHaveLength(1);
  });

  it('refuses the same ID sent with another Effective Time', async () => {
    const episodeId = await confirmed();
    now += 3 * 3_600_000;
    const done = {
      action: crypto.randomUUID(),
      subdistrictCode: SMOKE,
      type: 'masks',
      quantity: 9,
    };
    expect(
      (await careMap().protect(episodeId, UNIT_A, { ...done, effectiveAt: hoursAgo(2) })).status,
    ).toBe(201);

    const moved = await careMap().protect(episodeId, UNIT_A, { ...done, effectiveAt: hoursAgo(1) });
    const unstated = await careMap().protect(episodeId, UNIT_A, done);

    expect(moved.status).toBe(409);
    expect(await codeOf(moved)).toBe('ACTION_ID_TAKEN');
    // Left out, it stands for the time first given, as nothing says otherwise.
    expect(unstated.status).toBe(201);
    expect((await protectionOf(episodeId)).actions).toEqual([
      expect.objectContaining({ recorded: expect.objectContaining({ effectiveAt: hoursAgo(2) }) }),
    ]);
  });
});

describe('seeing them by subdistrict, type and unit (Spec #3 stories 64, 69 and 70; BEH-044)', () => {
  it('totals each type within itself, in its own unit, by subdistrict and recorder', async () => {
    const episodeId = await confirmed([SMOKE, WIND]);
    const { protect } = careMap();
    for (const [headers, subdistrictCode, type, quantity] of [
      [UNIT_A, SMOKE, 'masks', 100],
      [UNIT_B, SMOKE, 'masks', 30],
      [UNIT_A, SMOKE, 'loudspeaker', 2],
      [UNIT_A, SMOKE, 'masks', 50],
      [DHO, WIND, 'masks', 20],
      [DHO, SMOKE, 'masks', 10],
    ] as const) {
      const response = await protect(episodeId, headers, { subdistrictCode, type, quantity });
      expect(response.status).toBe(201);
    }

    const read = await protectionOf(episodeId);
    const { types, actions, totals } = read;

    // Nothing else, so no figure that adds measures together or counts people.
    expect(Object.keys(read).sort()).toEqual([
      'actions',
      'recorder',
      'subdistricts',
      'totals',
      'types',
    ]);
    expect(types).toEqual([
      { code: 'volunteer_warning', label: 'แจ้งเตือนผ่าน อสม.', unit: 'หมู่บ้าน' },
      { code: 'masks', label: 'แจกหน้ากาก', unit: 'ชิ้น' },
      { code: 'clean_air_room', label: 'เปิดห้องปลอดฝุ่น', unit: 'ห้อง' },
      { code: 'loudspeaker', label: 'ประกาศเสียงตามสาย', unit: 'ครั้ง' },
    ]);
    expect(actions).toHaveLength(6);
    const smoke = { code: SMOKE, name: 'ทดสอบหมอกควัน' };
    const masks = { type: 'masks', label: 'แจกหน้ากาก', unit: 'ชิ้น' };
    expect(totals).toEqual([
      {
        subdistrict: smoke,
        ...masks,
        quantity: 10,
        organization: { kind: 'district_health_office' },
      },
      {
        subdistrict: smoke,
        ...masks,
        quantity: 150,
        organization: { kind: 'unit', name: UNIT_A_NAME },
      },
      {
        subdistrict: smoke,
        ...masks,
        quantity: 30,
        organization: { kind: 'unit', name: UNIT_B_NAME },
      },
      {
        subdistrict: smoke,
        type: 'loudspeaker',
        label: 'ประกาศเสียงตามสาย',
        unit: 'ครั้ง',
        quantity: 2,
        organization: { kind: 'unit', name: UNIT_A_NAME },
      },
      {
        subdistrict: { code: WIND, name: 'ทดสอบลมแรง' },
        ...masks,
        quantity: 20,
        organization: { kind: 'district_health_office' },
      },
    ]);
  });
});

/** Registers a Person in the smoke who relies on an oxygen cylinder, and puts them under Individual Monitoring. */
async function monitored(fullName: string): Promise<void> {
  const { get, send } = careMap();
  const registered = await registeringAnyway((body) => send(`${REGISTRY}/people`, UNIT_A, body), {
    ...named(fullName),
    sex: 'female',
    dateOfBirth: { precision: 'date', date: '1944-12-01' },
    dwelling: { houseNumber: '49', villageCode: `${SMOKE}01` },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 3, carriedOutOn: '2026-12-01' },
  });
  expect(registered.status).toBe(201);
  const { handle } = await registered.json<{ handle: string }>();
  const device = await send(`${REGISTRY}/people/${handle}/devices`, UNIT_A, {
    device: 'oxygen_cylinder',
    effectiveDate: '2026-12-01',
  });
  expect(device.status).toBe(201);
  const path = `${PM25}/people/${handle}/monitoring`;
  const { eligibility } = await (
    await get(path, UNIT_A)
  ).json<{ eligibility: { reasons: { handle: string }[] } }>();
  expect((await send(path, UNIT_A, { reason: eligibility.reasons[0]?.handle })).status).toBe(201);
}

describe('what recording one offers (Spec #3 stories 63, 65 and 66)', () => {
  it('names every subdistrict of the Geographic Scope, and says which are in the episode area', async () => {
    const episodeId = await confirmed([WIND]);

    expect((await protectionOf(episodeId, UNIT_A)).subdistricts).toEqual([
      { code: SMOKE, name: 'ทดสอบหมอกควัน', inArea: false },
      { code: WIND, name: 'ทดสอบลมแรง', inArea: true },
      { code: FAR, name: 'ทดสอบห่างไกล', inArea: false },
    ]);
  });

  it('says for which organisation this account would record', async () => {
    const episodeId = await confirmed();

    expect((await protectionOf(episodeId, UNIT_A)).recorder).toEqual({
      kind: 'unit',
      name: UNIT_A_NAME,
    });
    expect((await protectionOf(episodeId, DHO)).recorder).toEqual({
      kind: 'district_health_office',
    });
  });
});

/** Every number a response body holds, at any depth. An ID, a handle or a time is text, so none is one. */
function figuresIn(body: unknown): number[] {
  if (typeof body === 'number') return [body];
  if (typeof body !== 'object' || body === null) return [];
  return Object.values(body).flatMap(figuresIn);
}

describe('never one figure with Individual Monitoring (Spec #3 story 70; BEH-044)', () => {
  it('leaves the follow-up list and the episode counting people alone, and counts no people here', async () => {
    await monitored('นางสมมติ ติดตามรายคน');
    // An ID may hold the digits of either figure looked for below, and is no figure itself (#267).
    const newId = () => `${crypto.randomUUID().slice(0, -12)}777000000778`;
    const episodeId = await confirmed([SMOKE], { newId });
    expect(episodeId).toMatch(/777000000778$/);
    const done = { subdistrictCode: SMOKE, type: 'masks', quantity: 777 };
    expect((await careMap().protect(episodeId, UNIT_A, done)).status).toBe(201);

    const list = await careMap().get(`${PM25}/episodes/${episodeId}/people`, DHO);
    const episode = await careMap().get(`${PM25}/episodes/${episodeId}`, DHO);
    const protection = await protectionOf(episodeId);

    expect(list.status).toBe(200);
    const people = await list.json<{ total: number; progress: unknown }>();
    expect(people.total).toBe(1);
    expect(episode.status).toBe(200);
    for (const body of [people, await episode.json()]) {
      const figures = figuresIn(body);
      expect(figures).not.toContain(777);
      expect(figures).not.toContain(778);
      expect(JSON.stringify(body)).not.toMatch(/protection/i);
    }
    expect(protection.totals).toEqual([expect.objectContaining({ quantity: 777 })]);
    expect(JSON.stringify(protection)).not.toMatch(/people|person|followUp|progress|"total"/i);
  });
});

describe('who may, and nothing off the record (Spec #3 story 87; BEH-004, BEH-008, BEH-047, BEH-048)', () => {
  const done = { subdistrictCode: SMOKE, type: 'masks', quantity: 40 };

  it('refuses a System Administrator both recording and seeing', async () => {
    const episodeId = await confirmed();

    const recording = await careMap().protect(episodeId, ADMIN, done);
    const seeing = await careMap().get(`${PM25}/episodes/${episodeId}/protection-actions`, ADMIN);

    for (const response of [recording, seeing]) {
      expect(response.status).toBe(403);
      expect(await codeOf(response)).toBe('FORBIDDEN');
    }
  });

  it("lets a unit see every unit's actions and the office's, as none names a Person", async () => {
    const episodeId = await confirmed();
    expect((await careMap().protect(episodeId, UNIT_A, done)).status).toBe(201);
    expect((await careMap().protect(episodeId, DHO, done)).status).toBe(201);

    expect((await protectionOf(episodeId, UNIT_B)).actions).toHaveLength(2);
  });

  it.each(['not_activated', 'suspended'] as const)(
    'refuses everyone while the Module is %s',
    async (pm25) => {
      const episodeId = await confirmed();
      const recording = await careMap({ pm25 }).protect(episodeId, UNIT_A, done);
      const seeing = await careMap({ pm25 }).get(
        `${PM25}/episodes/${episodeId}/protection-actions`,
        UNIT_A,
      );
      for (const response of [recording, seeing]) {
        expect(response.status).toBe(403);
        expect(await codeOf(response)).toBe('MODULE_NOT_ACTIVATED');
      }
    },
  );

  it('records nothing when the Audit Log cannot be written', async () => {
    const episodeId = await confirmed();
    const broken = careMap({
      extra: {
        auditSink: {
          statementFor: (db) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
        },
      },
    });

    const response = await broken.protect(episodeId, UNIT_A, done);

    expect(response.status).toBe(503);
    expect(await codeOf(response)).toBe('AUDIT_UNAVAILABLE');
    expect((await protectionOf(episodeId)).actions).toEqual([]);
  });

  it('keeps in the Audit Log who recorded one and in which episode', async () => {
    const episodeId = await confirmed();
    expect((await careMap().protect(episodeId, UNIT_A, done)).status).toBe(201);

    const response = await careMap().send('/audit/search', ADMIN, {
      filters: { moduleId: 'pm25' },
    });
    const { entries } = await response.json<{
      entries: { action: string; outcome: string; targetReference: string | null }[];
    }>();

    expect(entries).toContainEqual(
      expect.objectContaining({
        action: 'protection.record',
        outcome: 'granted',
        targetReference: episodeId,
      }),
    );
  });
});
