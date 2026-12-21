import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ModuleActivationStatus } from '@shared/schemas/modules';
import { createApp, type AppDependencies } from './app';
import { MODULES } from './modules';
import { createFloodModule } from './modules/flood/manifest';
import type { PriorityCriteria } from './modules/flood/priority/criteria';
import { registryModule } from './modules/registry/manifest';
import { seedAccount } from './test/accounts';
import { recordEnrollment } from './test/flood';
import { registeringAnyway, startDisposition } from './test/registry';

/**
 * Evacuation Priority and Priority Override (#31; Spec #2 stories 18, 29 and 53–59), through
 * the Worker HTTP API against Local D1. Synthetic Data only (ADR-0018): every name, number and
 * code is made up, in a synthetic district that is not Song (BEH-058), under the made-up
 * criteria the Product Owner approved for Synthetic Data (2026-12-19), unless a test says not.
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const EVENTS = `${BASE}/api/modules/flood/events`;
const NOW = Date.parse('2026-12-19T03:00:00.000Z');

const as = (subject: string) => ({ 'X-Test-Identity': `test|${subject}`, 'X-Test-Session': 's1' });
const COORDINATOR = as('priority-coordinator');
const DHO = as('priority-dho');
const UNIT_A = as('priority-unit-a');
const UNIT_B = as('priority-unit-b');
const ADMIN = as('priority-admin');

const UNIT_A_ID = 'SU-T31-A';
const UNIT_B_ID = 'SU-T31-B';

const SUBDISTRICT = '990190';
const VILLAGE_1 = '99019001';
/** Where the override tests look. */
const VILLAGE_3 = '99019003';
/** Where the order tests look. */
const VILLAGE_2 = '99019002';

type Headers = Record<string, string>;

interface Scene {
  /** Whether synthetic criteria are in force here. */
  synthetic?: 'on' | 'off';
  modules?: AppDependencies['modules'];
  extra?: AppDependencies;
}

function careMap({ synthetic = 'on', modules = MODULES, extra }: Scene = {}) {
  const deployment = { ...env, SYNTHETIC_CRITERIA: synthetic } as unknown as Cloudflare.Env;
  const dependencies: AppDependencies = {
    now: () => NOW,
    modules,
    moduleStatuses: {
      read: async () =>
        new Map<string, ModuleActivationStatus>([
          ['registry', 'activated'],
          ['flood', 'activated'],
        ]),
    },
    ...extra,
  };
  return {
    read: (url: string, headers: Headers) =>
      createApp(dependencies).request(url, { headers }, deployment),
    send: (url: string, headers: Headers, body: unknown) =>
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
        deployment,
      ),
  };
}

const { send } = careMap();

beforeAll(async () => {
  for (const [index, subject, roles, permissionSets] of [
    [1, 'priority-coordinator', [{ role: 'district_health_office_staff' }], ['event_coordinator']],
    [2, 'priority-dho', [{ role: 'district_health_office_staff' }], []],
    [3, 'priority-unit-a', [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }], []],
    [4, 'priority-admin', [{ role: 'system_administrator' }], ['audit_viewer']],
    [5, 'priority-unit-b', [{ role: 'service_unit_staff', serviceUnitId: UNIT_B_ID }], []],
  ] as const) {
    await seedAccount(env.DB, {
      userId: `0b9f6a2e-0000-4000-8000-0000000031a${index}`,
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
  await masterData('/subdistricts', { code: SUBDISTRICT, name: 'ทดสอบเร่งด่วน' });
  for (const [index, name] of ['บ้านเร่งหนึ่ง', 'บ้านเร่งสอง', 'บ้านเร่งสาม'].entries()) {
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

/** Closes every open event, as closing will (#37). Test arrangement only. */
const closeAll = () =>
  env.DB.prepare(
    "UPDATE flood_event SET closed_at = '2026-12-19T02:30:00.000Z', closed_by = 'test' WHERE closed_at IS NULL",
  ).run();

beforeEach(async () => {
  await closeAll();
});

/** Registers a Person in unit A's care, or that of whoever registers; bed-bound (ADL 3) unless a test says otherwise. */
async function register(
  fullName: string,
  over: { houseNumber: string; villageCode?: string; by?: Headers } & Record<string, unknown>,
): Promise<string> {
  const { houseNumber, villageCode = VILLAGE_1, by = UNIT_A, ...rest } = over;
  const response = await registeringAnyway((body) => send(`${REGISTRY}/people`, by, body), {
    fullName,
    sex: 'female',
    dateOfBirth: { precision: 'date', date: '1944-12-01' },
    dwelling: { houseNumber, villageCode },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 3, carriedOutOn: '2026-12-13' },
    ...rest,
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

/** Records one fact of a Person already registered. */
async function record(handle: string, fact: string, body: unknown = {}) {
  expect((await send(`${REGISTRY}/people/${handle}/${fact}`, UNIT_A, body)).status).toBe(201);
}

async function declare(villageCodes: string[]): Promise<string> {
  const response = await send(EVENTS, COORDINATOR, {
    name: 'น้ำท่วมสมมติ',
    startedAt: '2026-12-18T23:00:00.000Z',
    area: { subdistrictCodes: [], villageCodes },
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { eventId: string }).eventId;
}

interface AuditEntry {
  action: string;
  outcome: string;
  reason?: string;
  occurredAt: string;
  targetReference?: string;
}
async function audited(action: string): Promise<AuditEntry[]> {
  const response = await send(`${BASE}/api/audit/search`, ADMIN, {
    filters: { moduleId: 'flood', action },
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as { entries: AuditEntry[] }).entries;
}

async function codeOf(response: Response) {
  return ((await response.json()) as { error: { code: string } }).error.code;
}

interface Row {
  handle: string;
  fullName: string;
  priority: Record<string, unknown>;
  priorityOverride: Record<string, unknown> | null;
  orderNumber: number | null;
}

interface EventList {
  people: Row[];
  priorityCriteria: Record<string, unknown> | null;
  mayOverridePriority: boolean;
}

async function listOf(
  eventId: string,
  headers: Headers,
  { scene, filters = {} }: { scene?: Scene; filters?: Record<string, string> } = {},
): Promise<EventList> {
  const query = new URLSearchParams(filters);
  const response = await careMap(scene).read(`${EVENTS}/${eventId}/people?${query}`, headers);
  expect(response.status).toBe(200);
  return (await response.json()) as EventList;
}

describe('each Person on the list carries a calculated Evacuation Priority (Spec #2 story 53)', () => {
  it('gives the level and the criteria version it was worked out under', async () => {
    await register('นางสมมติ ติดเตียง', { houseNumber: '1' });
    const eventId = await declare([VILLAGE_1]);

    const { people } = await listOf(eventId, UNIT_A);

    expect(people.find(({ fullName }) => fullName === 'นางสมมติ ติดเตียง')?.priority).toEqual({
      state: 'calculated',
      level: 'high',
      criteriaVersion: 'evacuation-priority-synthetic-1',
    });
  });

  it('is not calculable for anyone where no criteria are in force', async () => {
    await register('นายสมมติ ไม่มีเกณฑ์', { houseNumber: '2' });
    const eventId = await declare([VILLAGE_1]);

    const { people } = await listOf(eventId, UNIT_A, { scene: { synthetic: 'off' } });

    expect(people.map(({ priority }) => priority)).not.toHaveLength(0);
    for (const { priority } of people) {
      expect(priority).toEqual({
        state: 'not_calculable',
        reasons: ['no_criteria'],
        criteriaVersion: null,
      });
    }
  });
});

describe('a priority is never typed (BEH-040)', () => {
  it('is refused wherever one is sent: a status update, the list, an override', async () => {
    await register('นางสมมติ พิมพ์ไม่ได้', { houseNumber: '5' });
    const eventId = await declare([VILLAGE_1]);
    const { people } = await listOf(eventId, DHO);
    const person = people[0]?.handle;

    const update = await send(`${EVENTS}/${eventId}/evacuation-status`, DHO, {
      person,
      seenVersion: 0,
      status: 'awaiting',
      priority: 'high',
    });
    const listed = await careMap().read(`${EVENTS}/${eventId}/people?priority=high`, DHO);
    const overridden = await send(overrideIn(eventId), DHO, {
      person,
      level: 'high',
      reason: 'ด่วน',
      priority: { state: 'calculated', level: 'high' },
    });

    expect([update.status, listed.status, overridden.status]).toEqual([400, 400, 400]);
    expect((await listOf(eventId, DHO)).people[0]?.priorityOverride).toBeNull();
  });

  it('is worked out again when what it reads changes', async () => {
    const handle = await register('นายสมมติ เปลี่ยนอุปกรณ์', {
      houseNumber: '6',
      adl: { totalScore: 8, carriedOutOn: '2026-12-13' },
    });
    await record(handle, 'no-device');
    await record(handle, 'no-caregiver');
    const eventId = await declare([VILLAGE_1]);
    const priorityOf = async () =>
      (await listOf(eventId, UNIT_A)).people.find(
        ({ fullName }) => fullName === 'นายสมมติ เปลี่ยนอุปกรณ์',
      )?.priority;
    expect(await priorityOf()).toMatchObject({ level: 'mid' });

    await record(handle, 'devices', { device: 'oxygen_concentrator' });

    expect(await priorityOf()).toMatchObject({ level: 'high' });
  });
});

describe('the list is ordered by Evacuation Priority, each Person with an order number (story 18)', () => {
  const LOW = 'นายสมมติ ต่ำ';
  const MID = 'นางสมมติ กลาง';
  const UNKNOWN = 'นายสมมติ ยังไม่รู้';
  const HIGH = 'นางสมมติ สูง';
  /** High too, but unit B's: by house number after unit A's. */
  const OF_B = 'นางสมมติ สูงของหน่วยบี';

  beforeAll(async () => {
    // By house number the order is the other way round, so the two can be told apart.
    const low = await register(LOW, { houseNumber: '1', villageCode: VILLAGE_2 });
    await record(low, 'adl-assessments', {
      totalScore: 15,
      carriedOutOn: '2026-12-14',
      assessor: { kind: 'account' },
      dataSource: 'home_visit',
      criteriaVersion: 'adl-provisional-1',
    });
    await record(low, 'no-device');
    await record(low, 'caregivers', {
      who: { name: 'นางสมมติ ผู้ดูแลต่ำ' },
      role: 'child',
      primary: true,
    });
    await recordEnrollment(env.DB, LOW, { from: '2026-12-01T00:00:00.000Z' });
    const mid = await register(MID, {
      houseNumber: '2',
      villageCode: VILLAGE_2,
      adl: { totalScore: 8, carriedOutOn: '2026-12-13' },
    });
    await record(mid, 'no-device');
    await record(mid, 'no-caregiver');
    await register(UNKNOWN, {
      houseNumber: '3',
      villageCode: VILLAGE_2,
      adl: { totalScore: 8, carriedOutOn: '2026-12-13' },
    });
    await register(HIGH, { houseNumber: '4', villageCode: VILLAGE_2 });
    await register(OF_B, { houseNumber: '5', villageCode: VILLAGE_2, by: UNIT_B });
  });

  it('keeps the district numbers when the District Health Office keeps to one unit', async () => {
    const eventId = await declare([VILLAGE_2]);
    const numbered = async (filters: Record<string, string>) =>
      (await listOf(eventId, DHO, { filters })).people.map(({ fullName, orderNumber }) => [
        orderNumber,
        fullName,
      ]);

    expect(await numbered({})).toEqual([
      [1, HIGH],
      [2, OF_B],
      [3, UNKNOWN],
      [4, MID],
      [5, LOW],
    ]);
    expect(await numbered({ unit: UNIT_A_ID })).toEqual([
      [1, HIGH],
      [3, UNKNOWN],
      [4, MID],
      [5, LOW],
    ]);
  });

  it('puts high first, then the not calculable where the criteria place them, then mid and low', async () => {
    const { people } = await listOf(await declare([VILLAGE_2]), UNIT_A);

    expect(people.map(({ fullName, orderNumber }) => [orderNumber, fullName])).toEqual([
      [1, HIGH],
      [2, UNKNOWN],
      [3, MID],
      [4, LOW],
    ]);
  });

  it('keeps each order number with its Person when sorted by name or by status (story 29)', async () => {
    const eventId = await declare([VILLAGE_2]);
    const high = (await listOf(eventId, UNIT_A)).people.find(({ fullName }) => fullName === HIGH);
    const update = { person: high?.handle, seenVersion: 0, status: 'awaiting' };
    expect((await send(`${EVENTS}/${eventId}/evacuation-status`, UNIT_A, update)).status).toBe(201);

    const sorted = async (sort: string) =>
      (await listOf(eventId, UNIT_A, { filters: { sort } })).people.map(
        ({ fullName, orderNumber }) => [orderNumber, fullName],
      );

    expect(await sorted('name')).toEqual([
      [3, MID],
      [1, HIGH],
      [4, LOW],
      [2, UNKNOWN],
    ]);
    // Not yet contacted first, as the statuses are always counted; equal ones by priority.
    expect(await sorted('status')).toEqual([
      [2, UNKNOWN],
      [3, MID],
      [4, LOW],
      [1, HIGH],
    ]);
    expect(await sorted('order')).toEqual([
      [1, HIGH],
      [2, UNKNOWN],
      [3, MID],
      [4, LOW],
    ]);
  });

  it('refuses a sort it does not know', async () => {
    const eventId = await declare([VILLAGE_2]);

    const response = await careMap().read(
      `${EVENTS}/${eventId}/people?sort=priority-typed`,
      UNIT_A,
    );

    expect(response.status).toBe(400);
  });

  it('keeps to village and house number, with no order numbers, where no criteria are in force', async () => {
    const eventId = await declare([VILLAGE_2]);

    const { people } = await listOf(eventId, UNIT_A, { scene: { synthetic: 'off' } });

    expect(people.map(({ fullName, orderNumber }) => [orderNumber, fullName])).toEqual([
      [null, LOW],
      [null, MID],
      [null, UNKNOWN],
      [null, HIGH],
    ]);
  });
});

/** Made up for this test: approved, and not synthetic, so in force everywhere. */
const APPROVED: PriorityCriteria = {
  version: 'evacuation-priority-test-approved',
  approval: 'approved',
  approverRole: 'health_officer',
  approvedOn: '2026-12-18',
  synthetic: false,
  inputs: ['devices'],
  levels: ['high', 'low'],
  order: ['not_calculable', 'high', 'low'],
  statement: 'เกณฑ์สมมติสำหรับทดสอบ',
  calculate: ({ medicalDeviceDependency }) =>
    medicalDeviceDependency.state === 'recorded'
      ? { state: 'calculated', level: 'high' }
      : { state: 'calculated', level: 'low' },
};

describe('the list says when its order is provisional (story 54)', () => {
  it('names the criteria in force as provisional while they are not approved', async () => {
    const eventId = await declare([VILLAGE_1]);

    expect((await listOf(eventId, UNIT_A)).priorityCriteria).toEqual({
      version: 'evacuation-priority-synthetic-1',
      approval: 'provisional',
      inputs: ['dependency', 'devices', 'care_network'],
      statement: expect.stringContaining('ยังคำนวณไม่ได้') as string,
    });
  });

  it('names approved criteria as approved, with their day', async () => {
    const eventId = await declare([VILLAGE_1]);
    const modules = [registryModule, createFloodModule([APPROVED])];

    const { priorityCriteria, people } = await listOf(eventId, UNIT_A, {
      scene: { synthetic: 'off', modules },
    });

    expect(priorityCriteria).toEqual({
      version: 'evacuation-priority-test-approved',
      approval: 'approved',
      approvedOn: '2026-12-18',
      inputs: ['devices'],
      statement: 'เกณฑ์สมมติสำหรับทดสอบ',
    });
    expect(people[0]?.priority).toMatchObject({ criteriaVersion: APPROVED.version });
  });

  it('names none where no criteria are in force', async () => {
    const eventId = await declare([VILLAGE_1]);

    const { priorityCriteria } = await listOf(eventId, UNIT_A, { scene: { synthetic: 'off' } });

    expect(priorityCriteria).toBeNull();
  });
});

const OVERRIDE = `${EVENTS}`;
const overrideIn = (eventId: string) => `${OVERRIDE}/${eventId}/priority-override`;
const withdrawalIn = (eventId: string) => `${overrideIn(eventId)}/withdrawal`;

describe('a Priority Override (stories 56–59)', () => {
  const FIRST = 'นางสมมติ ติดเตียงก่อน';
  const SECOND = 'นายสมมติ ติดบ้านทีหลัง';

  beforeAll(async () => {
    await register(FIRST, { houseNumber: '1', villageCode: VILLAGE_3 });
    const second = await register(SECOND, {
      houseNumber: '2',
      villageCode: VILLAGE_3,
      adl: { totalScore: 8, carriedOutOn: '2026-12-13' },
    });
    await record(second, 'no-device');
    await record(second, 'no-caregiver');
  });

  /** A new event over the override village, and the handle of each of its people by name. */
  async function scene() {
    const eventId = await declare([VILLAGE_3]);
    const { people } = await listOf(eventId, DHO);
    const handleOf = (fullName: string) =>
      people.find((person) => person.fullName === fullName)?.handle;
    return { eventId, handleOf };
  }

  const rowOf = async (eventId: string, fullName: string, headers: Headers = DHO) =>
    (await listOf(eventId, headers)).people.find((person) => person.fullName === fullName);

  it('stands beside the calculated value, which it leaves as it was, with who made it', async () => {
    const { eventId, handleOf } = await scene();

    const response = await send(overrideIn(eventId), DHO, {
      person: handleOf(SECOND),
      level: 'high',
      reason: 'บ้านอยู่ริมน้ำ ทางเข้าท่วมก่อน',
    });

    expect(response.status).toBe(201);
    const row = await rowOf(eventId, SECOND, UNIT_A);
    expect(row?.priority).toEqual({
      state: 'calculated',
      level: 'mid',
      criteriaVersion: 'evacuation-priority-synthetic-1',
    });
    expect(row?.priorityOverride).toEqual({
      level: 'high',
      reason: 'บ้านอยู่ริมน้ำ ทางเข้าท่วมก่อน',
      recorded: {
        effectiveAt: new Date(NOW).toISOString(),
        enteredAt: new Date(NOW).toISOString(),
        by: 'ผู้ใช้สมมติ priority-dho',
        organization: { kind: 'district_health_office' },
      },
    });
  });

  it('orders the list by the level it gives', async () => {
    const { eventId, handleOf } = await scene();
    await send(overrideIn(eventId), DHO, {
      person: handleOf(SECOND),
      level: 'high',
      reason: 'ด่วน',
    });
    await send(overrideIn(eventId), DHO, {
      person: handleOf(FIRST),
      level: 'low',
      reason: 'ย้ายแล้ว',
    });

    const { people } = await listOf(eventId, DHO);

    expect(people.map(({ fullName, orderNumber }) => [orderNumber, fullName])).toEqual([
      [1, SECOND],
      [2, FIRST],
    ]);
  });

  it('is refused to anyone without its own permission, and the list offers it to nobody else', async () => {
    const { eventId } = await scene();
    // Unit A answers for both, and may record their status, but not override their priority.
    const handle = (await listOf(eventId, UNIT_A)).people.find(
      ({ fullName }) => fullName === SECOND,
    )?.handle;

    const response = await send(overrideIn(eventId), UNIT_A, {
      person: handle,
      level: 'high',
      reason: 'ลองปรับ',
    });

    expect(response.status).toBe(403);
    expect((await rowOf(eventId, SECOND, UNIT_A))?.priorityOverride).toBeNull();
    expect((await listOf(eventId, UNIT_A)).mayOverridePriority).toBe(false);
    expect((await listOf(eventId, DHO)).mayOverridePriority).toBe(true);
  });

  it('is withdrawn with a reason, and the calculated value stands alone again', async () => {
    const { eventId, handleOf } = await scene();
    const person = handleOf(SECOND);
    await send(overrideIn(eventId), DHO, { person, level: 'low', reason: 'ย้ายไปบ้านญาติ' });

    const response = await send(withdrawalIn(eventId), DHO, { person, reason: 'กลับมาบ้านแล้ว' });

    expect(response.status).toBe(201);
    const row = await rowOf(eventId, SECOND);
    expect(row?.priorityOverride).toBeNull();
    expect(row?.priority).toMatchObject({ state: 'calculated', level: 'mid' });
  });

  it('refuses a withdrawal with no override in force, or without a reason', async () => {
    const { eventId, handleOf } = await scene();
    const person = handleOf(SECOND);

    const none = await send(withdrawalIn(eventId), DHO, { person, reason: 'ไม่มีให้ถอน' });

    expect(none.status).toBe(409);
    expect(await codeOf(none)).toBe('NO_OVERRIDE');
    await send(overrideIn(eventId), DHO, { person, level: 'high', reason: 'ด่วน' });
    const unexplained = await send(withdrawalIn(eventId), DHO, { person, reason: '  ' });
    expect(unexplained.status).toBe(400);
    expect((await rowOf(eventId, SECOND))?.priorityOverride).toMatchObject({ level: 'high' });
  });

  it('is audited by reference alone, never its level or reason, an override and a withdrawal each', async () => {
    const { eventId, handleOf } = await scene();
    const person = handleOf(FIRST);
    await send(overrideIn(eventId), DHO, { person, level: 'low', reason: 'เหตุผลลับเฉพาะ' });
    await send(withdrawalIn(eventId), DHO, { person, reason: 'ถอนเพราะลับ' });

    const entries = [
      ...(await audited('priority-override.record')),
      ...(await audited('priority-override.withdraw')),
    ].filter(({ occurredAt }) => occurredAt === new Date(NOW).toISOString());

    expect(entries.map(({ action, outcome }) => [action, outcome])).toEqual(
      expect.arrayContaining([
        ['priority-override.record', 'granted'],
        ['priority-override.withdraw', 'granted'],
      ]),
    );
    expect(JSON.stringify(entries)).not.toMatch(/low|ลับ|ถอน/);
  });

  it('is not made when the Audit Log fails as it is written', async () => {
    const { eventId, handleOf } = await scene();
    const statementFor = (db: D1Database) =>
      db.prepare('INSERT INTO no_such_audit_table VALUES (1)');

    const response = await careMap({ extra: { auditSink: { statementFor } } }).send(
      overrideIn(eventId),
      DHO,
      { person: handleOf(FIRST), level: 'low', reason: 'บันทึกไม่ได้' },
    );

    expect(response.status).toBe(503);
    expect(await codeOf(response)).toBe('AUDIT_UNAVAILABLE');
    expect((await rowOf(eventId, FIRST))?.priorityOverride).toBeNull();
  });

  it('applies only within its event (story 58)', async () => {
    const { eventId, handleOf } = await scene();
    await send(overrideIn(eventId), DHO, {
      person: handleOf(SECOND),
      level: 'high',
      reason: 'ด่วน',
    });
    await closeAll();

    const next = await declare([VILLAGE_3]);

    expect((await rowOf(next, SECOND))?.priorityOverride).toBeNull();
    expect((await rowOf(next, SECOND))?.priority).toMatchObject({ level: 'mid' });
  });

  it('is refused for a Person whose Data Disposition has started (BEH-016)', async () => {
    const fullName = 'นางสมมติ กำลังกำจัดข้อมูล';
    await register(fullName, { houseNumber: '3', villageCode: VILLAGE_3 });
    const { eventId, handleOf } = await scene();
    await startDisposition(env.DB, fullName);

    const response = await send(overrideIn(eventId), DHO, {
      person: handleOf(fullName),
      level: 'high',
      reason: 'สายไป',
    });

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('DISPOSITION_STARTED');
    expect((await rowOf(eventId, fullName))?.priorityOverride).toBeNull();
  });

  it('is refused once the event is closed', async () => {
    const { eventId, handleOf } = await scene();
    await closeAll();

    const response = await send(overrideIn(eventId), DHO, {
      person: handleOf(SECOND),
      level: 'high',
      reason: 'สายไป',
    });

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('EVENT_CLOSED');
  });

  it('gives only a level of the criteria in force, and none where there are none', async () => {
    const { eventId, handleOf } = await scene();
    const person = handleOf(SECOND);
    const without = careMap({ synthetic: 'off' });
    const approved = careMap({
      synthetic: 'off',
      modules: [registryModule, createFloodModule([APPROVED])],
    });

    const none = await without.send(overrideIn(eventId), DHO, {
      person,
      level: 'high',
      reason: 'ด่วน',
    });
    const unknown = await approved.send(overrideIn(eventId), DHO, {
      person,
      level: 'mid',
      reason: 'กลาง',
    });
    const known = await approved.send(overrideIn(eventId), DHO, {
      person,
      level: 'low',
      reason: 'ต่ำ',
    });

    expect([none.status, await codeOf(none)]).toEqual([409, 'NO_PRIORITY_CRITERIA']);
    expect([unknown.status, await codeOf(unknown)]).toEqual([422, 'LEVEL_NOT_IN_CRITERIA']);
    expect(known.status).toBe(201);
  });

  it('records a refused withdrawal as a withdrawal, never as an override', async () => {
    const { eventId, handleOf } = await scene();
    const person = handleOf(FIRST);
    const before = (await audited('priority-override.record')).length;

    await send(withdrawalIn(eventId), DHO, { person, reason: 'ไม่มีให้ถอน' });
    await send(withdrawalIn(eventId), UNIT_A, { person, reason: 'ไม่มีสิทธิ์' });

    const refused = (await audited('priority-override.withdraw')).filter(
      ({ outcome }) => outcome === 'refused',
    );
    expect(refused.map(({ reason }) => reason)).toEqual(
      expect.arrayContaining(['NO_OVERRIDE', expect.any(String)]),
    );
    expect(refused.length).toBeGreaterThanOrEqual(2);
    expect(await audited('priority-override.record')).toHaveLength(before);
  });
});
