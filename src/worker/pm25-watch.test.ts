import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, type AppDependencies } from './app';
import { mockAirQualityProvider } from './modules/pm25/air-quality/mock-provider';
import { createPm25Module } from './modules/pm25/manifest';
import { registryModule } from './modules/registry/manifest';
import type { MockScript } from './platform/configuration';
import type { BackendModuleManifest } from './platform/modules/manifest';
import { createScheduledHandler } from './scheduled';
import { seedAccount } from './test/accounts';
import { exampleModule } from './test/example-module';
import { MODULES } from './modules';
import { asDeclaredEarlier, recordedStatuses, withStatuses } from './test/modules';

/**
 * Watching the air with the mock provider (#41; Spec #3), through the Worker HTTP
 * API and the scheduler against Local D1. Synthetic Data only (ADR-0018): every
 * name, code and figure is made up, in a synthetic district that is not Song.
 */

const BASE = 'https://caremap.test';
const WATCH = `${BASE}/api/modules/pm25/watch`;

const DHO_STAFF = { 'X-Test-Identity': 'test|pm25-district' };
const UNIT_STAFF = { 'X-Test-Identity': 'test|pm25-unit' };
const ADMIN = { 'X-Test-Identity': 'test|pm25-admin' };

/** The two subdistricts vitest.worker.config.ts configures. */
const SUBDISTRICTS = [
  { code: '990170', name: 'ตำบลทดสอบลม' },
  { code: '990171', name: 'ตำบลทดสอบฟ้า' },
];

const activated: AppDependencies['moduleStatuses'] = recordedStatuses(MODULES, [
  ['registry', 'activated'],
  ['pm25', 'activated'],
]);

interface Watch {
  subdistricts: { code: string; name: string | null; readings: Record<string, unknown>[] }[];
}

/** Every reading of the watch view, whichever subdistrict it is of. */
async function readingsOf(response: Response | Promise<Response>) {
  const answered = await response;
  expect(answered.status).toBe(200);
  return ((await answered.json()) as Watch).subdistricts.flatMap(({ readings }) => readings);
}

interface Scene {
  /** What the mock provider plays; current readings unless a test says otherwise. */
  script?: MockScript;
  /** The deployment's configuration, when it is not the one every test file shares. */
  deployment?: Cloudflare.Env;
  dependencies?: AppDependencies;
}

/**
 * A synthetic district of its own, with this many subdistricts, so that a test
 * starts with nothing stored and no count of subdistricts is built in (BEH-058).
 */
function district(code: string, subdistricts: number) {
  const codes = Array.from({ length: subdistricts }, (_, index) => `${code}0${index + 1}`);
  const square = [[[[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1], [0, 0]]]]; // prettier-ignore
  return {
    codes,
    deployment: {
      ...env,
      GEOGRAPHIC_SCOPE_DISTRICT: code,
      SUBDISTRICT_BOUNDARIES: JSON.stringify(Object.fromEntries(codes.map((c) => [c, square]))),
    } as Cloudflare.Env,
  };
}

/** Care Map at one moment, with the mock provider playing a script. */
function at(moment: string, { script, deployment = env, dependencies: extra }: Scene = {}) {
  const now = () => Date.parse(moment);
  const dependencies: AppDependencies = {
    modules: [registryModule, createPm25Module(() => mockAirQualityProvider({ now, script }))],
    moduleStatuses: activated,
    now,
    ...extra,
  };
  return {
    tick: () =>
      createScheduledHandler(dependencies)(
        createScheduledController(),
        deployment,
        createExecutionContext(),
      ),
    watch: (headers: Record<string, string> = DHO_STAFF) =>
      createApp(dependencies).request(WATCH, { headers }, deployment),
  };
}

beforeAll(async () => {
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000041a1',
    displayName: 'สมชาย อำเภอ ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: 'pm25-district',
    roles: [{ role: 'district_health_office_staff' }],
  });
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000041a2',
    displayName: 'สมศรี หน่วยบริการ ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: 'pm25-unit',
    roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
  });
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000041a3',
    displayName: 'ผู้ดูแลระบบ ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: 'pm25-admin',
    roles: [{ role: 'system_administrator' }],
    permissionSets: ['audit_viewer'],
  });
});

const forgetReadings = () =>
  env.DB.batch(
    ['pm25_air_quality_reading', 'pm25_retrieval_outcome', 'pm25_retrieval'].map((table) =>
      env.DB.prepare(`DELETE FROM ${table}`),
    ),
  );

/** Each test starts with nothing retrieved, whatever the time it is set at. */
beforeEach(async () => {
  await forgetReadings();
});

describe('The watch view', () => {
  it('keeps a reading Current at exactly twice the update interval, and shows it Stale with its time past that', async () => {
    await at('2026-12-16T07:02:00.000Z').tick();

    const atTwice = await readingsOf(at('2026-12-16T09:00:00.000Z').watch());
    expect(atTwice).toHaveLength(4);
    for (const reading of atTwice) expect(reading).toMatchObject({ state: 'current' });

    const past = await readingsOf(at('2026-12-16T09:00:00.001Z').watch());
    expect(past).toHaveLength(4);
    for (const reading of past) {
      expect(reading).toMatchObject({
        state: 'stale',
        dataTime: '2026-12-16T07:00:00.000Z',
        value: expect.any(Number) as number,
      });
    }
  });

  it('shows a subdistrict the provider left out as Unavailable for each averaging period, never as nought', async () => {
    const { codes, deployment } = district('9902', 3);
    const careMap = at('2026-12-15T07:02:00.000Z', { deployment, script: 'partial' });
    await careMap.tick();

    const { subdistricts } = await (await careMap.watch()).json<Watch>();

    expect(subdistricts.map(({ code }) => code)).toEqual(codes);
    expect(subdistricts[0]?.readings).toMatchObject([{ state: 'current' }, { state: 'current' }]);
    expect(subdistricts[2]?.readings).toEqual([
      { averagingPeriod: '1h', state: 'unavailable' },
      { averagingPeriod: '24h', state: 'unavailable' },
    ]);
  });

  it.each([
    ['an absent value', '9903', 'absent'],
    ['a value that is no figure, or below nought', '9904', 'invalid'],
    ['a reading dated in the future', '9905', 'future'],
  ] as const)('stores nothing for %s, and shows it Unavailable', async (_label, code, script) => {
    const { deployment } = district(code, 2);
    const careMap = at('2026-12-15T07:02:00.000Z', { deployment, script });
    await careMap.tick();

    for (const { averagingPeriod, ...rest } of await readingsOf(careMap.watch())) {
      expect(averagingPeriod).toMatch(/^(1h|24h)$/);
      expect(rest).toEqual({ state: 'unavailable' });
    }
  });

  it('keeps the last reading when a later one has no usable value', async () => {
    const { deployment } = district('9906', 2);
    await at('2026-12-15T07:02:00.000Z', { deployment }).tick();
    const later = at('2026-12-15T08:02:00.000Z', { deployment, script: 'invalid' });
    await later.tick();

    for (const reading of await readingsOf(later.watch())) {
      expect(reading).toMatchObject({ state: 'current', dataTime: '2026-12-15T07:00:00.000Z' });
    }
  });

  it('gives a nought the provider explicitly supplied as a reading of nought, not as Unavailable', async () => {
    const { deployment } = district('9907', 2);
    const careMap = at('2026-12-15T07:02:00.000Z', { deployment, script: 'zero' });
    await careMap.tick();

    for (const reading of await readingsOf(careMap.watch())) {
      expect(reading).toMatchObject({ state: 'current', value: 0 });
    }
  });
});

describe('The scheduled retrieval', () => {
  it('stores a reading delivered twice only once', async () => {
    const { deployment } = district('9908', 2);
    await at('2026-12-15T07:02:00.000Z', { deployment }).tick();
    // The provider has nothing newer at 08:05 than its 07:00 reading, so it delivers it again.
    const again = at('2026-12-15T08:05:00.000Z', { deployment, script: 'repeated' });
    await again.tick();

    for (const reading of await readingsOf(again.watch())) {
      expect(reading).toMatchObject({ state: 'current', dataTime: '2026-12-15T07:00:00.000Z' });
    }
  });

  it('takes one moment written in two time zones as one reading, and the later moment as the latest', async () => {
    const { deployment } = district('9915', 1);
    // Retrieved an hour apart; the provider writes the first data time as Thai time.
    const tickWith = (moment: string, dataTime: string, value: number) => {
      const mock = mockAirQualityProvider({ now: () => Date.parse(moment) });
      const provider = {
        ...mock,
        latest: async (codes: readonly string[]) =>
          (await mock.latest(codes)).map((result) =>
            'readings' in result
              ? { ...result, readings: result.readings.map((r) => ({ ...r, dataTime, value })) }
              : result,
          ),
      };
      return at(moment, {
        deployment,
        dependencies: { modules: [registryModule, createPm25Module(() => provider)] },
      }).tick();
    };
    await tickWith('2026-12-15T07:02:00.000Z', '2026-12-15T14:00:00+07:00', 10);
    await tickWith('2026-12-15T08:02:00.000Z', '2026-12-15T07:00:00.000Z', 99);
    const view = at('2026-12-15T08:30:00.000Z', { deployment });
    for (const reading of await readingsOf(view.watch())) {
      expect(reading).toMatchObject({ value: 10, dataTime: '2026-12-15T07:00:00.000Z' });
    }

    await tickWith('2026-12-15T09:02:00.000Z', '2026-12-15T08:00:00.000Z', 20);
    for (const reading of await readingsOf(view.watch())) {
      expect(reading).toMatchObject({ value: 20, dataTime: '2026-12-15T08:00:00.000Z' });
    }
  });

  it('asks the provider for subdistrict codes alone, once in each update interval', async () => {
    const { codes, deployment } = district('9909', 3);
    const asked: unknown[][] = [];
    const tickAt = (moment: string) => {
      const now = () => Date.parse(moment);
      const mock = mockAirQualityProvider({ now });
      const recording = {
        ...mock,
        latest: (...args: Parameters<typeof mock.latest>) => {
          asked.push(args);
          return mock.latest(...args);
        },
      };
      return at(moment, {
        deployment,
        dependencies: { modules: [registryModule, createPm25Module(() => recording)] },
      }).tick();
    };

    await tickAt('2026-12-17T07:02:00.500Z');
    await tickAt('2026-12-17T07:03:00.000Z');
    await tickAt('2026-12-17T08:01:00.000Z');
    expect(asked).toEqual([[codes]]);

    // An hour on, by the minute: a tick a moment early does not slip the round to the next.
    await tickAt('2026-12-17T08:02:00.000Z');
    expect(asked).toEqual([[codes], [codes]]);
  });
});

describe('What each retrieval came to', () => {
  const lastRetrievalOf = async (response: Response | Promise<Response>) =>
    (await (await response).json<{ lastRetrieval: unknown }>()).lastRetrieval;

  it('is said as never, before the first retrieval', async () => {
    const { deployment } = district('9910', 2);
    expect(
      await lastRetrievalOf(at('2026-12-15T07:02:00.000Z', { deployment }).watch()),
    ).toBeNull();
  });

  it.each([
    ['current', []],
    ['partial', [{ code: '991103', reason: 'missing_from_response' }]],
    [
      'absent',
      ['991101', '991102', '991103'].map((code) => ({ code, reason: 'absent_or_invalid' })),
    ],
    [
      'invalid',
      ['991101', '991102', '991103'].map((code) => ({ code, reason: 'absent_or_invalid' })),
    ],
    [
      'failure',
      ['991101', '991102', '991103'].map((code) => ({ code, reason: 'provider_failure' })),
    ],
  ] as const)(
    'names each subdistrict left without a value, and why: %s',
    async (script, withoutValue) => {
      const { deployment } = district('9911', 3);
      const careMap = at('2026-12-15T07:02:00.000Z', { deployment, script });
      await careMap.tick();

      expect(await lastRetrievalOf(careMap.watch())).toEqual({
        at: '2026-12-15T07:02:00.000Z',
        withoutValue,
      });
    },
  );

  it('leaves what was stored before to grow Stale when the provider then fails altogether', async () => {
    const { deployment } = district('9912', 2);
    await at('2026-12-15T07:02:00.000Z', { deployment }).tick();
    const failing = at('2026-12-15T10:02:00.000Z', { deployment, script: 'failure' });
    await failing.tick();

    for (const reading of await readingsOf(failing.watch())) {
      expect(reading).toMatchObject({ state: 'stale', dataTime: '2026-12-15T07:00:00.000Z' });
    }
  });
});

describe('While the Module is not Activated', () => {
  const statuses = {
    'Not Activated': recordedStatuses(MODULES, [['registry', 'activated']]),
    Suspended: recordedStatuses(MODULES, [['pm25', 'suspended']]),
    // Characterization (ADR-0040): the scheduler and the gate read the same standing.
    'Awaiting Re-approval': recordedStatuses(MODULES.map(asDeclaredEarlier), [
      ['registry', 'activated'],
      ['pm25', 'activated'],
    ]),
    undeterminable: { read: async () => Promise.reject(new Error('The status cannot be read')) },
  };

  it.each(Object.entries(statuses))(
    'the retrieval job never reaches the provider: %s (BEH-008, BEH-009)',
    async (_label, moduleStatuses) => {
      const { deployment } = district('9913', 2);
      const moment = '2026-12-15T07:02:00.000Z';
      await at(moment, { deployment, dependencies: { moduleStatuses } }).tick();

      const { lastRetrieval, subdistricts } = await (
        await at(moment, { deployment }).watch()
      ).json<Watch & { lastRetrieval: unknown }>();
      expect(lastRetrieval).toBeNull();
      expect(subdistricts[0]?.readings).toMatchObject([
        { state: 'unavailable' },
        { state: 'unavailable' },
      ]);
    },
  );

  it.each([
    ['Not Activated', 'MODULE_NOT_ACTIVATED'],
    ['Suspended', 'MODULE_NOT_ACTIVATED'],
    ['Awaiting Re-approval', 'MODULE_AWAITING_REAPPROVAL'],
    ['undeterminable', 'MODULE_STATUS_UNKNOWN'],
  ] as const)('the watch view is refused: %s (BEH-008)', async (status, code) => {
    const response = await at('2026-12-15T07:02:00.000Z', {
      dependencies: { moduleStatuses: statuses[status] },
    }).watch();
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code } });
  });
});

describe('Who watches the air', () => {
  it('is Service Unit Staff too, who see the same view as the District Health Office (story 2)', async () => {
    const careMap = at('2026-12-15T07:02:00.000Z');
    await careMap.tick();
    const unitView = await careMap.watch(UNIT_STAFF);
    expect(unitView.status).toBe(200);
    expect(await unitView.json()).toEqual(await (await careMap.watch()).json());
  });

  it('is not a System Administrator, whose refusal is recorded (BEH-004, BEH-006)', async () => {
    const careMap = at('2026-12-15T07:02:00.000Z');
    expect((await careMap.watch(ADMIN)).status).toBe(403);

    const search = await createApp().request(
      `${BASE}/api/audit/search`,
      {
        method: 'POST',
        headers: {
          ...ADMIN,
          Origin: BASE,
          'X-Care-Map-Request': '1',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ filters: { moduleId: 'pm25', action: 'reading.view' } }),
      },
      env,
    );
    expect(await search.json()).toMatchObject({
      entries: [{ action: 'reading.view', outcome: 'refused', reason: 'FORBIDDEN' }],
    });
  });
});

describe('What the watch view never does', () => {
  it('gives no reading a level, and says no criteria are approved (story 6)', async () => {
    const careMap = at('2026-12-15T07:02:00.000Z');
    await careMap.tick();
    expect(await (await careMap.watch()).json()).toMatchObject({
      approvedCriteria: { level_bands: null, episode_rules: null },
    });
    for (const reading of await readingsOf(careMap.watch())) {
      expect(Object.keys(reading).sort()).toEqual(
        ['averagingPeriod', 'dataTime', 'nature', 'source', 'state', 'value'].sort(),
      );
    }
  });

  it('says so when the registry has no name for a subdistrict, rather than leaving it out', async () => {
    const { deployment } = district('9914', 1);
    const view = await at('2026-12-15T07:02:00.000Z', { deployment }).watch();
    expect(await view.json()).toMatchObject({ subdistricts: [{ code: '991401', name: null }] });
  });
});

describe('The scheduler', () => {
  it("records a Module's failed job and still runs the others", async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { deployment } = district('9915', 1);
    const moment = '2026-12-15T07:02:00.000Z';
    const now = () => Date.parse(moment);
    const failing: BackendModuleManifest = {
      ...exampleModule,
      scheduledJobs: [
        { jobId: 'fails', run: async () => Promise.reject(new Error('detail that is not logged')) },
      ],
    };
    const careMap = at(moment, {
      deployment,
      dependencies: withStatuses(
        {
          modules: [
            registryModule,
            failing,
            createPm25Module(() => mockAirQualityProvider({ now })),
          ],
          newId: () => 'correlation-0041',
        },
        ['registry', 'example', 'pm25'].map((id) => [id, 'activated']),
      ),
    });

    await careMap.tick();

    expect(errorLog.mock.calls).toEqual([
      [
        {
          level: 'error',
          code: 'SCHEDULED_JOB_FAILED',
          message: 'example/fails',
          correlationId: 'correlation-0041',
        },
      ],
    ]);
    errorLog.mockRestore();
    expect(await readingsOf(careMap.watch())).toMatchObject([
      { state: 'current' },
      { state: 'current' },
    ]);
  });
});

describe('The mock provider', () => {
  it('plays old data, and a rising and a falling series, without a network request', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch');
    const valuesOver = async (code: string, script: MockScript) => {
      const { deployment } = district(code, 1);
      const values: number[] = [];
      for (const hour of ['07', '08', '09']) {
        const careMap = at(`2026-12-15T${hour}:02:00.000Z`, { deployment, script });
        await careMap.tick();
        const [oneHour] = await readingsOf(careMap.watch());
        values.push(oneHour?.value as number);
      }
      return values;
    };

    const rising = await valuesOver('9916', 'rising');
    expect(rising[0]).toBeLessThan(rising[1]!);
    expect(rising[1]).toBeLessThan(rising[2]!);
    await forgetReadings();
    const falling = await valuesOver('9917', 'falling');
    expect(falling[0]).toBeGreaterThan(falling[1]!);
    expect(falling[1]).toBeGreaterThan(falling[2]!);

    const { deployment } = district('9918', 1);
    const old = at('2026-12-16T07:02:00.000Z', { deployment, script: 'old' });
    await old.tick();
    for (const reading of await readingsOf(old.watch())) {
      expect(reading).toMatchObject({ state: 'stale' });
    }
    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
  });
});

describe('A scheduler tick on a configuration that is wrong', () => {
  it('runs no job, and says so in the Operational Log (ADR-0039)', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = { ...env, SUBDISTRICT_BOUNDARIES: '' } as unknown as Cloudflare.Env;
    const careMap = at('2026-12-15T07:02:00.000Z', {
      deployment: broken,
      dependencies: { newId: () => 'correlation-0042' },
    });

    await careMap.tick();

    expect(errorLog.mock.calls).toEqual([
      [
        {
          level: 'error',
          code: 'CONFIGURATION_ERROR',
          message: 'SUBDISTRICT_BOUNDARIES must be set',
          correlationId: 'correlation-0042',
        },
      ],
    ]);
    errorLog.mockRestore();
  });
});

// Last, because master data is append-only: once it holds subdistricts of 9901, a deployment of
// any other synthetic district is misconfigured (ADR-0043).
describe('The watch view of subdistricts the registry names', () => {
  beforeAll(async () => {
    await env.DB.batch(
      SUBDISTRICTS.flatMap(({ code, name }) => [
        env.DB.prepare('INSERT INTO registry_subdistrict (code) VALUES (?)').bind(code),
        env.DB.prepare(
          `INSERT INTO registry_subdistrict_version (code, version, name, effective_from, recorded_at, recorded_by)
           VALUES (?, 1, ?, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', 'test')`,
        ).bind(code, name),
      ]),
    );
  });

  it('gives each subdistrict its latest readings, each with its source, nature, averaging period and time', async () => {
    const careMap = at('2026-12-15T07:02:00.000Z');
    await careMap.tick();
    const response = await careMap.watch();
    expect(response.status).toBe(200);
    const stated = {
      state: 'current',
      dataTime: '2026-12-15T07:00:00.000Z',
      source: { id: 'mock', name: 'ข้อมูลจำลอง (ไม่ใช่ข้อมูลจริง)' },
      nature: 'satellite_derived',
      value: expect.any(Number) as number,
    };
    expect(await response.json()).toMatchObject({
      subdistricts: SUBDISTRICTS.map((subdistrict) => ({
        ...subdistrict,
        readings: [
          { averagingPeriod: '1h', ...stated },
          { averagingPeriod: '24h', ...stated },
        ],
      })),
    });
  });
});
