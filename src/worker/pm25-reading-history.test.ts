import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { MODULES } from './modules';
import { mockAirQualityProvider } from './modules/pm25/air-quality/mock-provider';
import { createPm25Module } from './modules/pm25/manifest';
import { registryModule } from './modules/registry/manifest';
import { seedAccount } from './test/accounts';
import { airQualityAt, district, forgetReadings } from './test/air-quality';
import { recordedStatuses } from './test/modules';

/**
 * A subdistrict's readings over time (#42; Spec #3 story 8), through the Worker HTTP API and
 * the scheduler against Local D1. Synthetic Data only (ADR-0018): every code and figure is made
 * up, in synthetic districts that are not Song (BEH-058).
 */

const BASE = 'https://caremap.test';
const UNIT_STAFF = { 'X-Test-Identity': 'test|pm25-unit' };
const ADMIN = { 'X-Test-Identity': 'test|pm25-admin' };

interface History {
  history: { averagingPeriod: string; latest: unknown; entries: Record<string, unknown>[] }[];
}

/** The readings and gaps of one averaging period, in the order they are given. */
async function entriesOf(response: Response | Promise<Response>, averagingPeriod = '1h') {
  const answered = await response;
  expect(answered.status).toBe(200);
  const { history } = await answered.json<History>();
  return history.find((each) => each.averagingPeriod === averagingPeriod)?.entries;
}

/** What the Audit Log holds of reading requests refused for this reason. */
async function refusalsOf(reason: string) {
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
  const { entries } = await search.json<{ entries: { outcome: string; reason: string }[] }>();
  return entries.filter((entry) => entry.outcome === 'refused' && entry.reason === reason);
}

beforeAll(async () => {
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000042a1',
    displayName: 'สมชาย อำเภอ ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: 'pm25-district',
    roles: [{ role: 'district_health_office_staff' }],
  });
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000042a2',
    displayName: 'สมศรี หน่วยบริการ ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: 'pm25-unit',
    roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
  });
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000042a3',
    displayName: 'ผู้ดูแลระบบ ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: 'pm25-admin',
    roles: [{ role: 'system_administrator' }],
    permissionSets: ['audit_viewer'],
  });
});

beforeEach(async () => {
  await forgetReadings(env.DB);
});

describe('The reading history of a subdistrict', () => {
  it('gives the readings of each averaging period separately, the earliest first', async () => {
    const { codes, deployment } = district('9920', 2);
    for (const hour of ['07', '08']) {
      await airQualityAt(`2026-12-15T${hour}:02:00.000Z`, { deployment }).tick();
    }

    const response = await airQualityAt('2026-12-15T08:30:00.000Z', { deployment }).history(
      codes[1]!,
    );

    expect(response.status).toBe(200);
    const { history } = await response.json<History>();
    expect(history.map(({ averagingPeriod }) => averagingPeriod)).toEqual(['1h', '24h']);
    // The mock's made-up figures for the second subdistrict of a list.
    for (const [index, value] of [25.7, 24.9].entries()) {
      const stated = { kind: 'reading', value, nature: 'satellite_derived' };
      expect(history[index]?.entries.filter(({ kind }) => kind === 'reading')).toEqual([
        { ...stated, dataTime: '2026-12-15T07:00:00.000Z' },
        { ...stated, dataTime: '2026-12-15T08:00:00.000Z' },
      ]);
    }
  });

  it('marks the rounds in which nothing usable arrived as one gap, never as nought', async () => {
    const { codes, deployment } = district('9921', 1);
    await airQualityAt('2026-12-15T05:02:00.000Z', { deployment }).tick();
    await airQualityAt('2026-12-15T06:02:00.000Z', { deployment, script: 'failure' }).tick();
    await airQualityAt('2026-12-15T07:02:00.000Z', { deployment, script: 'invalid' }).tick();
    // The scheduler never ran at 08:00.
    const later = airQualityAt('2026-12-15T09:02:00.000Z', { deployment });
    await later.tick();

    for (const averagingPeriod of ['1h', '24h']) {
      const entries = await entriesOf(later.history(codes[0]!), averagingPeriod);
      expect(entries?.slice(-3)).toMatchObject([
        { kind: 'reading', dataTime: '2026-12-15T05:00:00.000Z' },
        { kind: 'gap', from: '2026-12-15T06:00:00.000Z', to: '2026-12-15T09:00:00.000Z' },
        { kind: 'reading', dataTime: '2026-12-15T09:00:00.000Z' },
      ]);
      expect(Object.keys(entries!.at(-2)!).sort()).toEqual(['from', 'kind', 'to']);
    }
  });

  it('ends with a gap once the last reading is Stale, and not while it is still Current', async () => {
    const { codes, deployment } = district('9922', 1);
    await airQualityAt('2026-12-15T05:02:00.000Z', { deployment }).tick();
    const lastAt = async (moment: string) =>
      (await entriesOf(airQualityAt(moment, { deployment }).history(codes[0]!)))?.at(-1);

    // Exactly twice the update interval: the next reading is late, and the last still Current.
    expect(await lastAt('2026-12-15T07:00:00.000Z')).toMatchObject({ kind: 'reading' });
    // Stale: 06:00 to 07:00 is over without a reading, and the interval begun at 07:00 is not.
    expect(await lastAt('2026-12-15T07:30:00.000Z')).toEqual({
      kind: 'gap',
      from: '2026-12-15T06:00:00.000Z',
      to: '2026-12-15T07:00:00.000Z',
    });
  });

  it('is one gap from end to end, and no figure, where nothing usable ever arrived', async () => {
    const { codes, deployment } = district('9923', 1);
    const careMap = airQualityAt('2026-12-15T07:02:00.000Z', { deployment, script: 'absent' });
    await careMap.tick();

    const { history } = await (await careMap.history(codes[0]!, '?span=24h')).json<History>();
    expect(history).toHaveLength(2);
    for (const { entries, latest } of history) {
      expect(entries).toEqual([
        { kind: 'gap', from: '2026-12-14T07:00:00.000Z', to: '2026-12-15T07:00:00.000Z' },
      ]);
      expect(latest).toEqual({ state: 'unavailable' });
    }
  });

  it('states the latest reading of each averaging period as the watch view does, however old', async () => {
    const { codes, deployment } = district('9924', 1);
    await airQualityAt('2026-12-01T05:02:00.000Z', { deployment }).tick();
    const later = airQualityAt('2026-12-15T05:02:00.000Z', { deployment });

    const answer = await (await later.history(codes[0]!, '?span=24h')).json<History>();

    expect(answer).toMatchObject({
      history: [
        { averagingPeriod: '1h', latest: { value: 24.7 } },
        { averagingPeriod: '24h', latest: { value: 23.9 } },
      ],
    });
    for (const { latest } of answer.history) {
      expect(latest).toMatchObject({
        state: 'stale',
        dataTime: '2026-12-01T05:00:00.000Z',
        source: { id: 'mock', name: 'ข้อมูลจำลอง (ไม่ใช่ข้อมูลจริง)' },
        nature: 'satellite_derived',
      });
    }
  });

  it('says which subdistrict, time and source it is of, and that no criteria are approved', async () => {
    const { codes, deployment } = district('9925', 2);
    const answer = await airQualityAt('2026-12-15T07:30:00.000Z', { deployment }).history(
      codes[1]!,
      '?span=24h',
    );

    expect(await answer.json()).toMatchObject({
      // The registry holds no name for it, and it is not left out for that.
      subdistrict: { code: '992502', name: null },
      span: '24h',
      from: '2026-12-14T07:00:00.000Z',
      to: '2026-12-15T07:30:00.000Z',
      source: { id: 'mock', name: 'ข้อมูลจำลอง (ไม่ใช่ข้อมูลจริง)' },
      approvedCriteria: { level_bands: null },
    });
  });

  it.each([
    ['', '7d', '2026-12-08T07:00:00.000Z'],
    ['?span=24h', '24h', '2026-12-14T07:00:00.000Z'],
    ['?span=7d', '7d', '2026-12-08T07:00:00.000Z'],
    ['?span=30d', '30d', '2026-11-15T07:00:00.000Z'],
  ])('goes back as far as is asked: "%s"', async (query, span, from) => {
    const { codes, deployment } = district('9926', 1);
    // One reading inside the span at its very start, and one just before it.
    const start = Date.parse(from);
    for (const moment of [start - 58 * 60_000, start + 2 * 60_000]) {
      await airQualityAt(new Date(moment).toISOString(), { deployment }).tick();
    }

    const answer = await airQualityAt('2026-12-15T07:30:00.000Z', { deployment }).history(
      codes[0]!,
      query,
    );

    const { history, ...rest } = await answer.json<History & { span: string; from: string }>();
    expect(rest).toMatchObject({ span, from });
    expect(history[0]?.entries).toMatchObject([
      { kind: 'reading', dataTime: from },
      { kind: 'gap', to: '2026-12-15T07:00:00.000Z' },
    ]);
  });

  it('refuses a span that is not offered, and records the refusal (BEH-006)', async () => {
    const { codes, deployment } = district('9927', 1);
    const careMap = airQualityAt('2026-12-15T07:30:00.000Z', { deployment });
    const refused = await careMap.history(codes[0]!, '?span=365d');
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
    expect(await refusalsOf('VALIDATION_ERROR')).toHaveLength(1);
  });

  it('refuses a subdistrict outside the Geographic Scope, and never repeats what was asked for', async () => {
    const { deployment } = district('9928', 1);
    const careMap = airQualityAt('2026-12-15T07:30:00.000Z', { deployment });
    for (const code of ['990199', 'nonsense']) {
      const refused = await careMap.history(code);
      expect(refused.status).toBe(404);
      expect(await refused.json()).toMatchObject({ error: { code: 'SUBDISTRICT_NOT_FOUND' } });
    }
    const recorded = await refusalsOf('SUBDISTRICT_NOT_FOUND');
    expect(recorded).toHaveLength(2);
    expect(JSON.stringify(recorded)).not.toMatch(/990199|nonsense/);
  });
});

// Characterization from here on: each passed on its first run.
describe('What a gap is not', () => {
  it('spares the other averaging period, which had its value', async () => {
    const { codes, deployment } = district('9929', 1);
    const moment = '2026-12-15T06:02:00.000Z';
    const mock = mockAirQualityProvider({ now: () => Date.parse(moment) });
    const withoutDay = {
      ...mock,
      latest: async (asked: readonly string[]) =>
        (await mock.latest(asked)).map((result) =>
          'readings' in result
            ? {
                ...result,
                readings: result.readings.map((reading) =>
                  reading.averagingPeriod === '24h' ? { ...reading, value: Number.NaN } : reading,
                ),
              }
            : result,
        ),
    };
    await airQualityAt('2026-12-15T05:02:00.000Z', { deployment }).tick();
    await airQualityAt(moment, {
      deployment,
      dependencies: { modules: [registryModule, createPm25Module(() => withoutDay)] },
    }).tick();
    const later = airQualityAt('2026-12-15T07:02:00.000Z', { deployment });
    await later.tick();

    const kindsOf = async (averagingPeriod: string) =>
      (await entriesOf(later.history(codes[0]!), averagingPeriod))
        ?.slice(-3)
        .map(({ kind }) => kind);
    expect(await kindsOf('1h')).toEqual(['reading', 'reading', 'reading']);
    expect(await kindsOf('24h')).toEqual(['reading', 'gap', 'reading']);
  });

  it('a nought the provider explicitly supplied, which is a reading', async () => {
    const { codes, deployment } = district('9930', 1);
    const careMap = airQualityAt('2026-12-15T07:02:00.000Z', { deployment, script: 'zero' });
    await careMap.tick();
    expect((await entriesOf(careMap.history(codes[0]!)))?.at(-1)).toMatchObject({
      kind: 'reading',
      value: 0,
    });
  });
});

describe('Who reads the history, and when', () => {
  it('is Service Unit Staff too, who see what the District Health Office sees', async () => {
    const { codes, deployment } = district('9931', 1);
    const careMap = airQualityAt('2026-12-15T07:02:00.000Z', { deployment });
    await careMap.tick();
    const unitView = await careMap.history(codes[0]!, '', UNIT_STAFF);
    expect(unitView.status).toBe(200);
    expect(await unitView.json()).toEqual(await (await careMap.history(codes[0]!)).json());
  });

  it('is not a System Administrator, whose refusal is recorded (BEH-004, BEH-006)', async () => {
    const { codes, deployment } = district('9932', 1);
    const careMap = airQualityAt('2026-12-15T07:02:00.000Z', { deployment });
    const before = await refusalsOf('FORBIDDEN');
    expect((await careMap.history(codes[0]!, '', ADMIN)).status).toBe(403);
    expect(await refusalsOf('FORBIDDEN')).toHaveLength(before.length + 1);
  });

  it('is nobody while the Module is not Activated (BEH-008)', async () => {
    const { codes, deployment } = district('9933', 1);
    const refused = await airQualityAt('2026-12-15T07:02:00.000Z', {
      deployment,
      dependencies: { moduleStatuses: recordedStatuses(MODULES, [['registry', 'activated']]) },
    }).history(codes[0]!);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ error: { code: 'MODULE_NOT_ACTIVATED' } });
  });
});
