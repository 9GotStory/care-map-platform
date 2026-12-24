import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, type AppDependencies } from './app';
import { MODULES } from './modules';
import { mockAirQualityProvider } from './modules/pm25/air-quality/mock-provider';
import type { AirQualityProvider } from './modules/pm25/air-quality/provider';
import { DECLARED_CRITERIA, type DeclaredCriteria } from './modules/pm25/criteria/criteria';
import { SYNTHETIC_EPISODE_RULES_1 } from './modules/pm25/criteria/synthetic-episode-rules';
import { createPm25Module } from './modules/pm25/manifest';
import { registryModule } from './modules/registry/manifest';
import type { RecordedEvent } from './platform/outbox/outbox';
import { createScheduledHandler } from './scheduled';
import { seedAccount } from './test/accounts';
import { exampleModule } from './test/example-module';
import { recordedStatuses, withStatuses } from './test/modules';
import { holdSubdistricts } from './test/registry';

/**
 * Detecting, confirming and dismissing a PM2.5 Episode (#43; Spec #3 stories 14–23 and
 * 28), through the Worker HTTP API and the scheduler against Local D1. Synthetic Data
 * only (ADR-0018): every name, code and figure is made up, in a synthetic district that
 * is not Song (BEH-058), under the synthetic episode rules, whose level is 33.3.
 */

const BASE = 'https://caremap.test';

const as = (subject: string) => ({ 'X-Test-Identity': `test|${subject}`, 'X-Test-Session': 's1' });
const COORDINATOR = as('episode-coordinator');
const OTHER_COORDINATOR = as('episode-coordinator-2');
const DHO = as('episode-dho');
const UNIT = as('episode-unit');
const ADMIN = as('episode-admin');

const SUBDISTRICTS = [
  { code: '994301', name: 'ทดสอบลม' },
  { code: '994302', name: 'ทดสอบฟ้า' },
  { code: '994303', name: 'ทดสอบดอย' },
];
const [WIND, SKY, HILL] = SUBDISTRICTS.map(({ code }) => code) as [string, string, string];

const square = [[[[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1], [0, 0]]]]; // prettier-ignore
const deploymentWith = (criteria: 'on' | 'off') =>
  ({
    ...env,
    GEOGRAPHIC_SCOPE_DISTRICT: '9943',
    SUBDISTRICT_BOUNDARIES: JSON.stringify(
      Object.fromEntries(SUBDISTRICTS.map(({ code }) => [code, square])),
    ),
    SYNTHETIC_CRITERIA: criteria,
  }) as unknown as Cloudflare.Env;

/** Clean air everywhere but in the subdistricts named, whose 1-hour figure is given. */
type Air = Record<string, number>;

/** The mock provider with this air: 10 wherever nothing else is said, and for every 24 hours. */
function providerOf(air: Air, now: () => number): AirQualityProvider {
  const mock = mockAirQualityProvider({ now });
  return {
    ...mock,
    latest: async (codes) =>
      (await mock.latest(codes)).map((result) =>
        'readings' in result
          ? {
              ...result,
              readings: result.readings.map((reading) => ({
                ...reading,
                value: reading.averagingPeriod === '1h' ? (air[result.subdistrictCode] ?? 10) : 10,
              })),
            }
          : result,
      ),
  };
}

interface Scene {
  air?: Air;
  provider?: (now: () => number) => AirQualityProvider;
  criteria?: 'on' | 'off';
  /** The criteria versions declared, when they are not the ones the Module is deployed with. */
  declared?: DeclaredCriteria;
  extra?: AppDependencies;
}

/** Each test starts two days on, clear of what an earlier one decided. */
let today = Date.parse('2027-01-01T00:00:00.000Z');

/** The Domain Events about episodes the outbox has delivered, to the example Module listening for them. */
let received: RecordedEvent[] = [];
const listener = {
  ...exampleModule,
  eventSubscriptions: [
    'pm25.episode-proposed',
    'pm25.episode-confirmed',
    'pm25.episode-dismissed',
    'pm25.episode-area-adjusted',
  ].map((eventType) => ({
    eventType,
    handle: async (event: RecordedEvent) => {
      received.push(event);
      return [];
    },
  })),
};

/** Care Map at this many hours into the test's own day, with this air. */
function at(hour: number, { air = {}, provider, criteria = 'on', declared, extra }: Scene = {}) {
  const now = () => today + hour * 3_600_000;
  const deployment = deploymentWith(criteria);
  const modules = [
    registryModule,
    createPm25Module(() => (provider ? provider(now) : providerOf(air, now)), declared),
    listener,
  ];
  const dependencies: AppDependencies = {
    modules,
    // The statuses of these Modules; a scene with other Modules brings its own.
    moduleStatuses: recordedStatuses(modules, [
      ['registry', 'activated'],
      ['pm25', 'activated'],
      ['example', 'activated'],
    ]),
    now,
    ...extra,
  };
  const get = (path: string, headers: Record<string, string>) =>
    createApp(dependencies).request(`${BASE}/api${path}`, { headers }, deployment);
  const send = (path: string, headers: Record<string, string>, body: unknown) =>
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
  const tick = () =>
    createScheduledHandler(dependencies)(
      createScheduledController(),
      deployment,
      createExecutionContext(),
    );
  return {
    tick,
    /** The Domain Events written since the last look, delivered by a tick with no new reading. */
    delivered: async () => {
      received = [];
      await tick();
      return received;
    },
    /** What the Audit Log holds of an episode action on this target, or on none. */
    audited: async (action: string, targetReference: string | null) => {
      const response = await send('/audit/search', ADMIN, {
        filters: { moduleId: 'pm25', action },
      });
      expect(response.status).toBe(200);
      const { entries } = await response.json<{ entries: Record<string, unknown>[] }>();
      return entries.filter((entry) => entry.targetReference === targetReference);
    },
    me: async (headers: Record<string, string>) => (await get('/me', headers)).json(),
    watch: async (headers: Record<string, string>) => {
      const response = await get('/modules/pm25/watch', headers);
      expect(response.status).toBe(200);
      return response.json<{
        approvedCriteria: Record<string, string | null>;
        episodeRules: unknown;
        episode: Record<string, unknown> | null;
        subdistricts: { code: string; meetsStartRule: boolean | null }[];
      }>();
    },
    episode: (headers: Record<string, string>, episodeId: string) =>
      get(`/modules/pm25/episodes/${episodeId}`, headers),
    confirm: (headers: Record<string, string>, episodeId: string, body: unknown) =>
      send(`/modules/pm25/episodes/${episodeId}/confirm`, headers, body),
    dismiss: (headers: Record<string, string>, episodeId: string, body: unknown) =>
      send(`/modules/pm25/episodes/${episodeId}/dismiss`, headers, body),
    adjust: (headers: Record<string, string>, episodeId: string, body: unknown) =>
      send(`/modules/pm25/episodes/${episodeId}/area`, headers, body),
    strip: async (headers: Record<string, string>) => {
      const response = await get('/open-events', headers);
      expect(response.status).toBe(200);
      return (await response.json<{ entries: Record<string, unknown>[] }>()).entries;
    },
  };
}

/** Care Map at 07:00 with an episode just proposed, over these subdistricts. */
async function proposed(air: Air = { [WIND]: 40, [HILL]: 51.5 }, extra?: AppDependencies) {
  await at(7, { air }).tick();
  const careMap = at(7.5, { air, extra });
  const [proposal] = await careMap.strip(COORDINATOR);
  return { ...careMap, episodeId: proposal?.key as string };
}

const codeOf = async (response: Response) =>
  (await response.json<{ error: { code: string } }>()).error.code;

beforeAll(async () => {
  for (const [index, subject, role, permissionSets] of [
    [1, 'episode-coordinator', 'district_health_office_staff', ['event_coordinator']],
    [2, 'episode-coordinator-2', 'district_health_office_staff', ['event_coordinator']],
    [3, 'episode-dho', 'district_health_office_staff', []],
    [4, 'episode-unit', 'service_unit_staff', []],
    [5, 'episode-admin', 'system_administrator', ['audit_viewer']],
  ] as const) {
    await seedAccount(env.DB, {
      userId: `0b9f6a2e-0000-4000-8000-0000000043a${index}`,
      displayName: `ผู้ใช้สมมติ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [{ role, ...(role === 'service_unit_staff' ? { serviceUnitId: 'SU-T43-A' } : {}) }],
      permissionSets: [...permissionSets],
    });
  }
  await holdSubdistricts(env.DB, SUBDISTRICTS);
});

/** Puts away the episode an earlier test left, as a decision long ago would have. */
const settleCurrentEpisode = () =>
  env.DB.batch([
    env.DB.prepare(
      `UPDATE pm25_episode SET status = 'dismissed', version = version + 1, decided_by = 'test',
         decided_at = '2026-12-01T00:00:00.000Z', dismissal_reason = 'test'
        WHERE status = 'proposed'`,
    ),
    env.DB.prepare(
      `UPDATE pm25_episode SET status = 'closed', version = version + 1, closed_by = 'test',
         closed_at = '2026-12-01T00:00:00.000Z' WHERE status = 'confirmed'`,
    ),
  ]);

beforeEach(async () => {
  today += 48 * 3_600_000;
  await settleCurrentEpisode();
});

describe('detecting an episode', () => {
  it('proposes one where the readings meet the approved rules, shown in the strip to Event Coordinators only', async () => {
    const careMap = at(7, { air: { [WIND]: 33.3, [HILL]: 50, [SKY]: 33.2 } });

    await careMap.tick();

    const [proposal, ...others] = await careMap.strip(COORDINATOR);
    expect(others).toEqual([]);
    expect(proposal).toMatchObject({
      moduleId: 'pm25',
      state: 'proposed',
      name: 'ฝุ่น PM2.5',
      area: 'ต.ทดสอบลม, ต.ทดสอบดอย',
      becomesHome: false,
      link: `/pm25/episodes/${proposal?.key as string}`,
    });
    for (const reader of [DHO, UNIT, ADMIN]) expect(await careMap.strip(reader)).toEqual([]);
  });

  it.each<[string, Scene]>([
    ['the readings stay below the level', { air: { [WIND]: 33.2 } }],
    ['no episode rules are in force', { air: { [WIND]: 90 }, criteria: 'off' }],
    [
      'the only episode rules are not approved',
      {
        air: { [WIND]: 90 },
        declared: {
          ...DECLARED_CRITERIA,
          episode_rules: [{ ...SYNTHETIC_EPISODE_RULES_1, status: 'draft', approvedOn: null }],
        },
      },
    ],
    [
      'the reading that meets them is Stale, however far back the rules look',
      {
        provider: (now) => {
          const old = () => now() - 5 * 3_600_000;
          return providerOf({ [WIND]: 90 }, old);
        },
        declared: {
          ...DECLARED_CRITERIA,
          episode_rules: [
            {
              ...SYNTHETIC_EPISODE_RULES_1,
              start: { ...SYNTHETIC_EPISODE_RULES_1.start, windowHours: 24 },
            },
          ],
        },
      },
    ],
  ])('proposes nothing when %s', async (_when, scene) => {
    const careMap = at(7, scene);
    await careMap.tick();
    expect(await careMap.strip(COORDINATOR)).toEqual([]);
  });

  it('never proposes a second one while one waits or stands', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const first = at(7, { air: { [WIND]: 40 } });
    await first.tick();
    const [proposal] = await first.strip(COORDINATOR);

    const later = at(8, { air: { [WIND]: 40, [HILL]: 60 } });
    await later.tick();

    expect(await later.strip(COORDINATOR)).toEqual([proposal]);
    expect(errorLog).not.toHaveBeenCalled();
    errorLog.mockRestore();
  });

  it('writes one Domain Event with its status and subdistricts, and one audit entry as the system', async () => {
    const careMap = at(7, { air: { [WIND]: 40, [HILL]: 40 } });
    await careMap.tick();
    const [proposal] = await careMap.strip(COORDINATOR);
    const episodeId = proposal?.key as string;

    const events = await careMap.delivered();
    expect(events).toMatchObject([
      {
        eventType: 'pm25.episode-proposed',
        aggregateId: episodeId,
        aggregateVersion: 1,
        occurredAt: new Date(today + 7 * 3_600_000).toISOString(),
      },
    ]);
    expect(events[0]?.payload).toEqual({ status: 'proposed', subdistrictCodes: [WIND, HILL] });
    expect(await careMap.audited('episode.propose', episodeId)).toMatchObject([
      { outcome: 'granted', actorType: 'system', actorId: 'pm25/retrieve-readings' },
    ]);
  });

  it('proposes nothing when the Audit Log cannot be written (BEH-047)', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const careMap = at(7, {
      air: { [WIND]: 40 },
      extra: {
        auditSink: {
          statementFor: (db) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
        },
      },
    });

    await careMap.tick();

    expect(await careMap.strip(COORDINATOR)).toEqual([]);
    expect(await at(7).delivered()).toEqual([]);
    errorLog.mockRestore();
  });

  it('proposes one when two retrievals run at once, and neither fails', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const careMap = at(7, { air: { [WIND]: 40 } });

    await Promise.all([careMap.tick(), careMap.tick(), careMap.tick()]);

    expect(await careMap.strip(COORDINATOR)).toHaveLength(1);
    expect(await careMap.delivered()).toHaveLength(1);
    expect(errorLog).not.toHaveBeenCalled();
    errorLog.mockRestore();
  });
});

describe("an episode's page", () => {
  it('gives an Event Coordinator what a decision rests on: the readings, the rules and the area', async () => {
    const { episode, episodeId } = await proposed();

    const response = await episode(COORDINATOR, episodeId);

    expect(response.status).toBe(200);
    const reading = {
      averagingPeriod: '1h',
      dataTime: new Date(today + 7 * 3_600_000).toISOString(),
      source: { id: 'mock', name: 'ข้อมูลจำลอง (ไม่ใช่ข้อมูลจริง)' },
      nature: 'satellite_derived',
    };
    expect(await response.json()).toEqual({
      episodeId,
      status: 'proposed',
      name: null,
      area: 'ต.ทดสอบลม, ต.ทดสอบดอย',
      subdistrictCodes: [WIND, HILL],
      proposedAt: new Date(today + 7 * 3_600_000).toISOString(),
      decidedAt: null,
      decidedBy: null,
      dismissalReason: null,
      triggers: [
        { ...reading, subdistrict: SUBDISTRICTS[0], value: 40 },
        { ...reading, subdistrict: SUBDISTRICTS[2], value: 51.5 },
      ],
      rules: {
        version: 'episode-rules-synthetic-1',
        synthetic: true,
        startStatement: 'ค่าเฉลี่ย 1 ชั่วโมงล่าสุดถึง 33.3 มคก./ลบ.ม.',
        endStatement: 'ค่าเฉลี่ย 1 ชั่วโมงล่าสุดต่ำกว่า 33.3 มคก./ลบ.ม. ทุกตำบลในพื้นที่',
      },
      decision: { subdistricts: SUBDISTRICTS },
      areaHistory: [],
      adjustment: null,
    });
  });

  it.each([
    ['District Health Office Staff who are no Event Coordinator', DHO, 404, 'EPISODE_NOT_FOUND'],
    ['Service Unit Staff', UNIT, 404, 'EPISODE_NOT_FOUND'],
    ['a System Administrator', ADMIN, 403, 'FORBIDDEN'],
  ])('says nothing of a proposal to %s', async (_who, headers, status, code) => {
    const { episode, episodeId } = await proposed();
    const response = await episode(headers, episodeId);
    expect(response.status).toBe(status);
    expect(await codeOf(response)).toBe(code);
  });

  it('records which proposal was asked for by someone who may not see it, and answers as if there were none', async () => {
    const { episode, audited, episodeId } = await proposed();

    const [hidden, unknown] = [
      await episode(UNIT, episodeId),
      await episode(UNIT, 'no-such-episode'),
    ];

    expect(await hidden.json()).toEqual(await unknown.json());
    expect(await audited('episode.view', episodeId)).toMatchObject([
      { outcome: 'refused', reason: 'EPISODE_NOT_FOUND' },
    ]);
  });

  it('is not found for an episode that never was', async () => {
    const response = await at(7).episode(COORDINATOR, 'no-such-episode');
    expect(response.status).toBe(404);
    expect(await codeOf(response)).toBe('EPISODE_NOT_FOUND');
  });
});

const NAMED = { name: 'ฝุ่นสมมติต้นปี', subdistrictCodes: [WIND, SKY] };

describe('confirming a proposal', () => {
  it('opens the episode under its name over the subdistricts chosen, for everyone to see', async () => {
    const { confirm, delivered, audited, strip, episode, episodeId } = await proposed();
    await delivered();

    // One added to the proposed set, and one taken out.
    const response = await confirm(COORDINATOR, episodeId, NAMED);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ episodeId, status: 'confirmed' });
    const confirmedAt = new Date(today + 7.5 * 3_600_000).toISOString();
    for (const reader of [COORDINATOR, DHO, UNIT]) {
      expect(await strip(reader)).toEqual([
        {
          moduleId: 'pm25',
          key: episodeId,
          state: 'open',
          name: 'ฝุ่นสมมติต้นปี',
          area: 'ต.ทดสอบลม, ต.ทดสอบฟ้า',
          declaredAt: confirmedAt,
          link: `/pm25/episodes/${episodeId}`,
          becomesHome: false,
        },
      ]);
    }
    expect(await strip(ADMIN)).toMatchObject([{ key: episodeId, link: null }]);

    const page = await episode(UNIT, episodeId);
    expect(page.status).toBe(200);
    expect(await page.json()).toMatchObject({
      status: 'confirmed',
      name: 'ฝุ่นสมมติต้นปี',
      area: 'ต.ทดสอบลม, ต.ทดสอบฟ้า',
      subdistrictCodes: [WIND, SKY],
      decidedAt: confirmedAt,
      decidedBy: 'ผู้ใช้สมมติ episode-coordinator',
      // What it was proposed on stays as it was.
      triggers: [{ value: 40 }, { value: 51.5 }],
      decision: null,
    });

    const events = await delivered();
    expect(events).toMatchObject([
      {
        eventType: 'pm25.episode-confirmed',
        aggregateId: episodeId,
        aggregateVersion: 2,
        occurredAt: confirmedAt,
      },
    ]);
    expect(events[0]?.payload).toEqual({ status: 'confirmed', subdistrictCodes: [WIND, SKY] });
    expect(await audited('episode.confirm', episodeId)).toMatchObject([{ outcome: 'granted' }]);
  });

  it.each([
    ['no name', { ...NAMED, name: ' ' }, 400, 'VALIDATION_ERROR'],
    ['no subdistrict', { ...NAMED, subdistrictCodes: [] }, 400, 'VALIDATION_ERROR'],
    [
      'a subdistrict outside the Geographic Scope',
      { ...NAMED, subdistrictCodes: [WIND, '990170'] },
      422,
      'SUBDISTRICT_OUT_OF_SCOPE',
    ],
  ])('is refused with %s, and the proposal still waits', async (_what, body, status, code) => {
    const { confirm, strip, episodeId } = await proposed();

    const response = await confirm(COORDINATOR, episodeId, body);

    expect(response.status).toBe(status);
    expect(await codeOf(response)).toBe(code);
    expect(await strip(COORDINATOR)).toMatchObject([{ key: episodeId, state: 'proposed' }]);
  });

  it.each([
    ['District Health Office Staff who are no Event Coordinator', DHO],
    ['Service Unit Staff', UNIT],
    ['a System Administrator', ADMIN],
  ])('is refused to %s, and recorded', async (_who, headers) => {
    const { confirm, audited, strip, episodeId } = await proposed();

    const response = await confirm(headers, episodeId, NAMED);

    expect(response.status).toBe(403);
    const [latest] = await audited('episode.confirm', null);
    expect(latest).toMatchObject({
      outcome: 'refused',
      reason: 'FORBIDDEN',
      occurredAt: new Date(today + 7.5 * 3_600_000).toISOString(),
    });
    expect(await strip(COORDINATOR)).toMatchObject([{ key: episodeId, state: 'proposed' }]);
  });
});

const DISMISSED = { reason: 'ค่าสูงช่วงสั้น ๆ (ข้อมูลสมมติ)' };

describe('dismissing a proposal', () => {
  it('keeps the decision and its reason, for the District Health Office alone', async () => {
    const { dismiss, delivered, audited, strip, episode, episodeId } = await proposed();
    await delivered();

    const response = await dismiss(COORDINATOR, episodeId, DISMISSED);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ episodeId, status: 'dismissed' });
    for (const reader of [COORDINATOR, UNIT]) expect(await strip(reader)).toEqual([]);
    const page = await episode(DHO, episodeId);
    expect(page.status).toBe(200);
    expect(await page.json()).toMatchObject({
      status: 'dismissed',
      name: null,
      subdistrictCodes: [WIND, HILL],
      decidedAt: new Date(today + 7.5 * 3_600_000).toISOString(),
      decidedBy: 'ผู้ใช้สมมติ episode-coordinator',
      dismissalReason: DISMISSED.reason,
      decision: null,
    });
    expect((await episode(UNIT, episodeId)).status).toBe(404);

    const events = await delivered();
    expect(events).toMatchObject([
      { eventType: 'pm25.episode-dismissed', aggregateId: episodeId, aggregateVersion: 2 },
    ]);
    // The reason stays in the Module: the event carries references only (BEH-063).
    expect(events[0]?.payload).toEqual({ status: 'dismissed', subdistrictCodes: [WIND, HILL] });
    expect(await audited('episode.dismiss', episodeId)).toMatchObject([
      { outcome: 'granted', reason: null },
    ]);
  });

  it('is refused without a reason, and the proposal still waits', async () => {
    const { dismiss, strip, episodeId } = await proposed();

    const response = await dismiss(COORDINATOR, episodeId, { reason: '  ' });

    expect(response.status).toBe(400);
    expect(await strip(COORDINATOR)).toMatchObject([{ key: episodeId, state: 'proposed' }]);
  });

  it.each([DHO, UNIT, ADMIN])('is refused to whoever is no Event Coordinator', async (headers) => {
    const { dismiss, strip, episodeId } = await proposed();

    expect((await dismiss(headers, episodeId, DISMISSED)).status).toBe(403);
    expect(await strip(COORDINATOR)).toMatchObject([{ key: episodeId, state: 'proposed' }]);
  });

  it('is followed by no new proposal for as long as the rules say, and then by one', async () => {
    const air = { [WIND]: 40 };
    const { dismiss, episodeId } = await proposed(air);
    expect((await dismiss(COORDINATOR, episodeId, DISMISSED)).status).toBe(200);

    // Dismissed at 07:30; the synthetic rules wait 24 hours.
    const dayAfter = at(31.4, { air });
    await dayAfter.tick();
    expect(await dayAfter.strip(COORDINATOR)).toEqual([]);

    const later = at(32.5, { air });
    await later.tick();
    expect(await later.strip(COORDINATOR)).toMatchObject([{ state: 'proposed' }]);
  });
});

/** An episode confirmed at 07:30 over the first two subdistricts, then met at this hour. */
async function confirmed(hour = 9, extra?: AppDependencies) {
  const { confirm, episodeId } = await proposed();
  expect((await confirm(COORDINATOR, episodeId, NAMED)).status).toBe(200);
  await at(7.5).delivered();
  return { ...at(hour, { extra }), episodeId };
}

interface EpisodePage {
  area: string;
  subdistrictCodes: string[];
  areaHistory: Record<string, unknown>[];
  adjustment: { version: number; subdistricts: unknown[] } | null;
}
const pageOf = async (
  careMap: Pick<ReturnType<typeof at>, 'episode'>,
  headers: Record<string, string>,
  episodeId: string,
) => {
  const response = await careMap.episode(headers, episodeId);
  expect(response.status).toBe(200);
  return response.json<EpisodePage>();
};

/** One subdistrict taken out of the confirmed area, and one brought in. */
const MOVED = { subdistrictCodes: [HILL, WIND], reason: 'ควันย้ายขึ้นดอย (ข้อมูลสมมติ)', version: 2 };

describe("adjusting an episode's area (#48)", () => {
  it('puts the new area in force everywhere the episode is shown', async () => {
    const { adjust, strip, watch, episodeId, ...careMap } = await confirmed();

    const response = await adjust(COORDINATOR, episodeId, MOVED);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      episodeId,
      status: 'confirmed',
      changedAt: new Date(today + 9 * 3_600_000).toISOString(),
    });
    const now = { area: 'ต.ทดสอบลม, ต.ทดสอบดอย', subdistrictCodes: [WIND, HILL] };
    for (const reader of [COORDINATOR, DHO, UNIT]) {
      expect(await pageOf(careMap, reader, episodeId)).toMatchObject({
        ...now,
        status: 'confirmed',
        name: NAMED.name,
      });
      expect(await strip(reader)).toMatchObject([
        { key: episodeId, state: 'open', area: now.area },
      ]);
      expect((await watch(reader)).episode).toMatchObject(now);
    }
  });

  it('keeps every area in its history, the latest first, with who, when and why, for every reader', async () => {
    const { adjust, episodeId, ...careMap } = await confirmed();
    expect((await adjust(OTHER_COORDINATOR, episodeId, MOVED)).status).toBe(200);

    for (const reader of [COORDINATOR, DHO, UNIT]) {
      expect((await pageOf(careMap, reader, episodeId)).areaHistory).toEqual([
        {
          area: 'ต.ทดสอบลม, ต.ทดสอบดอย',
          reason: MOVED.reason,
          changedAt: new Date(today + 9 * 3_600_000).toISOString(),
          changedBy: 'ผู้ใช้สมมติ episode-coordinator-2',
        },
        {
          area: 'ต.ทดสอบลม, ต.ทดสอบฟ้า',
          // The area chosen at confirmation.
          reason: null,
          changedAt: new Date(today + 7.5 * 3_600_000).toISOString(),
          changedBy: 'ผู้ใช้สมมติ episode-coordinator',
        },
      ]);
    }
  });

  it('is offered to an Event Coordinator only, with every subdistrict there is to choose from', async () => {
    const { episodeId, ...careMap } = await confirmed();

    expect((await pageOf(careMap, COORDINATOR, episodeId)).adjustment).toEqual({
      version: 2,
      subdistricts: SUBDISTRICTS,
    });
    for (const reader of [DHO, UNIT]) {
      expect((await pageOf(careMap, reader, episodeId)).adjustment).toBeNull();
    }
  });

  it('writes one Domain Event with the area now in force and no reason, and one audit entry', async () => {
    const { adjust, delivered, audited, episodeId } = await confirmed();
    expect((await adjust(COORDINATOR, episodeId, MOVED)).status).toBe(200);

    const events = await delivered();

    expect(events).toMatchObject([
      {
        eventType: 'pm25.episode-area-adjusted',
        aggregateId: episodeId,
        aggregateVersion: 3,
        occurredAt: new Date(today + 9 * 3_600_000).toISOString(),
      },
    ]);
    // The reason stays in the Module: the event carries references only (BEH-063).
    expect(events[0]?.payload).toEqual({ status: 'confirmed', subdistrictCodes: [WIND, HILL] });
    expect(await audited('episode.adjust-area', episodeId)).toMatchObject([
      { outcome: 'granted', reason: null },
    ]);
  });

  it.each([
    ['no reason', { ...MOVED, reason: '  ' }, 400, 'VALIDATION_ERROR'],
    ['no subdistrict left', { ...MOVED, subdistrictCodes: [] }, 400, 'VALIDATION_ERROR'],
    [
      'a subdistrict outside the Geographic Scope',
      { ...MOVED, subdistrictCodes: [WIND, '990170'] },
      422,
      'SUBDISTRICT_OUT_OF_SCOPE',
    ],
    [
      'the area already in force',
      { ...MOVED, subdistrictCodes: [SKY, WIND, WIND] },
      422,
      'NOTHING_CHANGED',
    ],
  ])('is refused with %s, and the area stays', async (_what, body, status, code) => {
    const { adjust, delivered, episodeId, ...careMap } = await confirmed();

    const response = await adjust(COORDINATOR, episodeId, body);

    expect(response.status).toBe(status);
    expect(await codeOf(response)).toBe(code);
    const page = await pageOf(careMap, COORDINATOR, episodeId);
    expect(page.subdistrictCodes).toEqual([WIND, SKY]);
    expect(page.areaHistory).toHaveLength(1);
    expect(await delivered()).toEqual([]);
  });

  it('is refused when it was decided on an area that has changed since', async () => {
    const { adjust, delivered, audited, episodeId, ...careMap } = await confirmed();
    expect((await adjust(COORDINATOR, episodeId, MOVED)).status).toBe(200);
    await delivered();

    const response = await adjust(OTHER_COORDINATOR, episodeId, {
      subdistrictCodes: [SKY],
      reason: 'ตัดสินจากพื้นที่เดิม (ข้อมูลสมมติ)',
      version: 2,
    });

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('AREA_CHANGED');
    expect((await pageOf(careMap, UNIT, episodeId)).subdistrictCodes).toEqual([WIND, HILL]);
    expect(await delivered()).toEqual([]);
    expect((await audited('episode.adjust-area', episodeId)).map(({ reason }) => reason)).toContain(
      'AREA_CHANGED',
    );
  });

  it('when two are made at once: one stands, the other is a conflict, and one event is written', async () => {
    const { adjust, delivered, episodeId, ...careMap } = await confirmed();

    const answers = await Promise.all([
      adjust(COORDINATOR, episodeId, MOVED),
      adjust(OTHER_COORDINATOR, episodeId, { ...MOVED, subdistrictCodes: [WIND, SKY, HILL] }),
    ]);

    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await codeOf(answers.find(({ status }) => status === 409)!)).toBe('AREA_CHANGED');
    const page = await pageOf(careMap, COORDINATOR, episodeId);
    expect(page.areaHistory).toHaveLength(2);
    expect(page.adjustment?.version).toBe(3);
    expect(await delivered()).toMatchObject([
      { aggregateVersion: 3, payload: { subdistrictCodes: page.subdistrictCodes } },
    ]);
  });

  it('is refused for a proposal, a dismissed one and a closed one', async () => {
    const { adjust, dismiss, strip, episodeId } = await proposed();
    const ofProposal = await adjust(COORDINATOR, episodeId, { ...MOVED, version: 1 });
    expect(ofProposal.status).toBe(409);
    expect(await codeOf(ofProposal)).toBe('EPISODE_NOT_OPEN');
    expect(await strip(COORDINATOR)).toMatchObject([{ key: episodeId, state: 'proposed' }]);

    expect((await dismiss(COORDINATOR, episodeId, DISMISSED)).status).toBe(200);
    expect(await codeOf(await adjust(COORDINATOR, episodeId, MOVED))).toBe('EPISODE_NOT_OPEN');

    today += 48 * 3_600_000;
    const closing = await confirmed();
    await settleCurrentEpisode();
    const ofClosed = await closing.adjust(COORDINATOR, closing.episodeId, { ...MOVED, version: 3 });
    expect(ofClosed.status).toBe(409);
    expect(await codeOf(ofClosed)).toBe('EPISODE_NOT_OPEN');
  });

  it.each([
    ['District Health Office Staff who are no Event Coordinator', DHO],
    ['Service Unit Staff', UNIT],
    ['a System Administrator', ADMIN],
  ])('is refused to %s, and recorded', async (_who, headers) => {
    const { adjust, audited, episodeId, ...careMap } = await confirmed();

    const response = await adjust(headers, episodeId, MOVED);

    expect(response.status).toBe(403);
    const [latest] = await audited('episode.adjust-area', null);
    expect(latest).toMatchObject({
      outcome: 'refused',
      reason: 'FORBIDDEN',
      occurredAt: new Date(today + 9 * 3_600_000).toISOString(),
    });
    expect((await pageOf(careMap, UNIT, episodeId)).subdistrictCodes).toEqual([WIND, SKY]);
  });

  it('changes nothing when the Audit Log cannot be written (BEH-047)', async () => {
    const { adjust, episodeId } = await confirmed(9, {
      auditSink: { statementFor: (db) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)') },
    });

    const response = await adjust(COORDINATOR, episodeId, MOVED);

    expect(response.status).toBe(503);
    expect(await codeOf(response)).toBe('AUDIT_UNAVAILABLE');
    const after = at(9);
    const page = await pageOf(after, COORDINATOR, episodeId);
    expect(page.subdistrictCodes).toEqual([WIND, SKY]);
    expect(page.areaHistory).toHaveLength(1);
    expect(await after.delivered()).toEqual([]);
  });
});

describe('one proposal has one decision', () => {
  const confirmIt = (careMap: Awaited<ReturnType<typeof proposed>>) =>
    careMap.confirm(COORDINATOR, careMap.episodeId, NAMED);
  const dismissIt = (careMap: Awaited<ReturnType<typeof proposed>>) =>
    careMap.dismiss(OTHER_COORDINATOR, careMap.episodeId, DISMISSED);
  const confirmItToo = (careMap: Awaited<ReturnType<typeof proposed>>) =>
    careMap.confirm(OTHER_COORDINATOR, careMap.episodeId, { ...NAMED, name: 'อีกชื่อหนึ่ง' });

  it.each([
    ['a confirmation and a dismissal', confirmIt, dismissIt],
    ['two confirmations', confirmIt, confirmItToo],
  ])('when %s are made at once: one stands, the other is a conflict', async (_w, one, other) => {
    const careMap = await proposed();
    await careMap.delivered();

    const answers = await Promise.all([one(careMap), other(careMap)]);

    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    const won = answers.find(({ status }) => status === 200)!;
    const lost = answers.find(({ status }) => status === 409)!;
    expect(await codeOf(lost)).toBe('EPISODE_ALREADY_DECIDED');
    const { status } = await won.json<{ status: string }>();
    const page = await careMap.episode(COORDINATOR, careMap.episodeId);
    expect(await page.json()).toMatchObject({ status });
    expect(await careMap.delivered()).toMatchObject([{ aggregateVersion: 2, payload: { status } }]);
  });

  it('when a decided one is decided again later, each way', async () => {
    const careMap = await proposed();
    expect((await confirmIt(careMap)).status).toBe(200);

    for (const again of [confirmItToo, dismissIt]) {
      const response = await again(careMap);
      expect(response.status).toBe(409);
      expect(await codeOf(response)).toBe('EPISODE_ALREADY_DECIDED');
    }
    expect(await careMap.strip(UNIT)).toMatchObject([{ name: NAMED.name }]);
  });

  it.each([
    ['confirmed', confirmIt],
    ['dismissed', dismissIt],
  ])('and none is %s when the Audit Log cannot be written', async (_decision, decide) => {
    const careMap = await proposed(undefined, {
      auditSink: { statementFor: (db) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)') },
    });
    await at(7.5).delivered();

    const response = await decide(careMap);

    expect(response.status).toBe(503);
    expect(await codeOf(response)).toBe('AUDIT_UNAVAILABLE');
    expect(await careMap.strip(COORDINATOR)).toMatchObject([{ state: 'proposed' }]);
    expect(await at(7.5).delivered()).toEqual([]);
  });
});

describe('the watch view', () => {
  const NONE = {
    enrollment: null,
    episode_rules: null,
    level_bands: null,
    warning_sign_screening: null,
    follow_up_guidance: null,
    hazard_risk_assessment: null,
  };
  type CareMap = ReturnType<typeof at>;
  /** The subdistricts said to meet the start rule, or null when nothing is said of any. */
  const meeting = async (careMap: Pick<CareMap, 'watch'>, headers: Record<string, string>) => {
    const { subdistricts } = await careMap.watch(headers);
    return subdistricts.every(({ meetsStartRule }) => meetsStartRule === null)
      ? null
      : subdistricts.filter(({ meetsStartRule }) => meetsStartRule).map(({ code }) => code);
  };

  it('says which criteria are approved, by version, and that no rules means no proposal', async () => {
    const without = await at(7, { criteria: 'off' }).watch(COORDINATOR);
    expect(without.approvedCriteria).toEqual(NONE);
    expect(without.episodeRules).toBeNull();

    const under = await at(7).watch(COORDINATOR);
    expect(under.approvedCriteria).toEqual({
      ...NONE,
      enrollment: 'enrollment-synthetic-1',
      episode_rules: 'episode-rules-synthetic-1',
    });
    expect(under.episodeRules).toEqual({
      version: 'episode-rules-synthetic-1',
      synthetic: true,
      startStatement: 'ค่าเฉลี่ย 1 ชั่วโมงล่าสุดถึง 33.3 มคก./ลบ.ม.',
    });
  });

  it('keeps the start rule in words from whoever could work out a proposal from it, until one stands', async () => {
    const { confirm, watch, episodeId } = await proposed();
    const told = { version: 'episode-rules-synthetic-1', synthetic: true };

    for (const reader of [DHO, UNIT]) {
      expect((await watch(reader)).episodeRules).toEqual({ ...told, startStatement: null });
    }

    await confirm(COORDINATOR, episodeId, NAMED);
    expect((await watch(UNIT)).episodeRules).toMatchObject({
      startStatement: expect.stringContaining('33.3') as string,
    });
  });

  it('shows a proposal, and what meets the start rule, to Event Coordinators only', async () => {
    const careMap = await proposed();

    expect((await careMap.watch(COORDINATOR)).episode).toEqual({
      episodeId: careMap.episodeId,
      status: 'proposed',
      name: null,
      area: 'ต.ทดสอบลม, ต.ทดสอบดอย',
      subdistrictCodes: [WIND, HILL],
    });
    expect(await meeting(careMap, COORDINATOR)).toEqual([WIND, HILL]);
    for (const reader of [DHO, UNIT]) {
      expect((await careMap.watch(reader)).episode).toBeNull();
      expect(await meeting(careMap, reader)).toBeNull();
    }
  });

  it('shows everyone what else qualifies once an episode stands, and makes no second proposal of it', async () => {
    const { confirm, episodeId } = await proposed({ [WIND]: 40 });
    await confirm(COORDINATOR, episodeId, { name: 'ฝุ่นสมมติ', subdistrictCodes: [WIND] });

    const later = at(9, { air: { [WIND]: 10, [SKY]: 60 } });
    await later.tick();

    for (const reader of [COORDINATOR, DHO, UNIT]) {
      expect(await meeting(later, reader)).toEqual([SKY]);
      expect((await later.watch(reader)).episode).toMatchObject({ episodeId, status: 'confirmed' });
      expect(await later.strip(reader)).toMatchObject([{ key: episodeId, state: 'open' }]);
    }
  });
});

describe('beside an open Flood Event', () => {
  // Characterization: the strip has listed every Module's open events since #26.
  it('stands in the strip by its own name and area', async () => {
    const { confirm, episodeId } = await proposed();
    await confirm(COORDINATOR, episodeId, NAMED);
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO flood_event (event_id, name, started_at, declared_at, declared_by)
         VALUES ('flood-t43', 'น้ำท่วมสมมติ', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', 'test')`,
      ),
      env.DB.prepare(
        `INSERT INTO flood_event_area_version (event_id, version, description, preview_counts, changed_at, changed_by)
         VALUES ('flood-t43', 1, 'ต.ทดสอบลม ทั้งตำบล', '{}', '2026-12-10T00:00:00.000Z', 'test')`,
      ),
    ]);

    const both = at(8, {
      extra: withStatuses(
        {
          modules: MODULES,
        },
        ['registry', 'flood', 'pm25'].map((id) => [id, 'activated']),
      ),
    });
    expect(await both.strip(UNIT)).toMatchObject([
      { moduleId: 'flood', name: 'น้ำท่วมสมมติ', area: 'ต.ทดสอบลม ทั้งตำบล' },
      { moduleId: 'pm25', name: NAMED.name, area: 'ต.ทดสอบลม, ต.ทดสอบฟ้า' },
    ]);
  });
});

describe('a proposal by itself', () => {
  // Characterization: nothing in the Module enrols or contacts anyone yet.
  it('grants nobody anything, and tells nobody but the outbox (BEH-046)', async () => {
    const me = async (careMap: Pick<ReturnType<typeof at>, 'me'>) =>
      Promise.all([COORDINATOR, DHO, UNIT].map((reader) => careMap.me(reader)));
    const before = await me(at(6));

    const careMap = await proposed();

    expect(await me(careMap)).toEqual(before);
    expect(await careMap.delivered()).toMatchObject([{ eventType: 'pm25.episode-proposed' }]);
  });
});

describe('while the Module is not Activated (BEH-008)', () => {
  // Characterization: the Platform's gate stands before every Module route.
  it('keeps an episode out of the strip and refuses its page and its decisions', async () => {
    const { episodeId } = await proposed();
    const suspended = at(7.5, {
      extra: {
        moduleStatuses: recordedStatuses(MODULES, [
          ['registry', 'activated'],
          ['pm25', 'suspended'],
        ]),
      },
    });

    expect(await suspended.strip(COORDINATOR)).toEqual([]);
    for (const response of [
      await suspended.episode(COORDINATOR, episodeId),
      await suspended.confirm(COORDINATOR, episodeId, NAMED),
      await suspended.dismiss(COORDINATOR, episodeId, DISMISSED),
      await suspended.adjust(COORDINATOR, episodeId, MOVED),
    ]) {
      expect(response.status).toBe(403);
      expect(await codeOf(response)).toBe('MODULE_NOT_ACTIVATED');
    }
  });
});
