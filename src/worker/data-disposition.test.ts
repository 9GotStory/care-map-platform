import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp, type AppDependencies } from './app';
import type { DataRetentionPolicy } from './modules/registry/disposition/retention-policy';
import { createRegistryModule, registryModule } from './modules/registry/manifest';
import type { BackendModuleManifest } from './platform/modules/manifest';
import { createScheduledHandler } from './scheduled';
import { seedAccount } from './test/accounts';
import { createNoteTable, disposingModule } from './test/disposing-module';
import { activateModule, declaringVersion, SYNTHETIC_REVIEWS } from './test/modules';
import { overtakenBy } from './test/overtaken';
import { mentionEverywhere, mergeAway, recordedIdOf, registeringAnyway } from './test/registry';
import { endHold, placeHold } from './test/retention-holds';

/**
 * Data Disposition of a Person (#25; Spec #1 stories 52 and 53; BEH-016), through the Worker
 * HTTP API and the scheduler against Local D1. The retention policies are made up, as every
 * name, code and date is: none exists until OI-12. Synthetic Data only (ADR-0018).
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const REGISTERED_AT = Date.parse('2026-11-01T03:00:00.000Z');
const LEFT_ON = '2026-11-10';
/** Thirty days after they left, which is when the made-up policy lets them go. */
const NOW = Date.parse('2026-12-10T03:00:00.000Z');

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000025d1';
const UNIT_ID = 'SU-T25';
const OTHER_UNIT_ID = 'SU-T25-B';
const SUBDISTRICT = '990125';
const VILLAGE = '99012501';

type Headers = Record<string, string>;
const as = (subject: string): Headers => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': 'session-1',
});
const ADMIN = as('disposal-admin');
const UNIT = as('disposal-unit');
/** District Health Office Staff: who review, and one of two who may also approve. */
const REVIEWER = as('disposal-reviewer');
const APPROVER = as('disposal-approver');
const AUDITOR = as('disposal-auditor');

const AFTER_LEAVING: DataRetentionPolicy = {
  policyId: 'person-moved-out',
  version: 'synthetic-1',
  trigger: 'moved_out',
  keepForDays: 30,
  method: 'permanent_deletion',
  owner: 'product_owner',
  synthetic: true,
};

/** What the Module does with its command now: a broken one fails, or confirms and leaves its data. */
let behaviour: 'disposes' | 'fails' | 'leaves' = 'disposes';
const CARE = disposingModule('disposal_care', { behaviour: () => behaviour });

const dependencies = (
  now = NOW,
  {
    policies = [AFTER_LEAVING],
    modules = [CARE],
  }: { policies?: readonly DataRetentionPolicy[]; modules?: readonly BackendModuleManifest[] } = {},
): AppDependencies => ({ now: () => now, modules: [createRegistryModule(policies), ...modules] });

/** Bindings under which made-up policies may be in force, as local runs and staging have them. */
const synthetic = (bindings: Env = env, set: 'on' | 'off' = 'on') =>
  ({ ...bindings, SYNTHETIC_CRITERIA: set }) as Env;

function post(
  url: string,
  headers: Headers,
  body: unknown = {},
  on = dependencies(),
  bindings: Env = env,
) {
  return createApp(on).request(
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
    synthetic(bindings),
  );
}

const read = (url: string, headers: Headers, on = dependencies(), bindings = synthetic()) =>
  createApp(on).request(url, { headers }, bindings);

const person = (handle: string, path = '') => `${REGISTRY}/people/${handle}${path}`;

/** Registers a Bed-bound Person of the unit, and answers the registrar's handle. */
async function register(fullName: string, more: Record<string, unknown> = {}) {
  const response = await registeringAnyway(
    (body) => post(`${REGISTRY}/people`, UNIT, body, dependencies(REGISTERED_AT)),
    {
      fullName,
      sex: 'female',
      dateOfBirth: { precision: 'year', year: 1946 },
      dwelling: { houseNumber: '25', villageCode: VILLAGE },
      nationalId: { answer: 'reason', reason: 'no_card' },
      adl: { totalScore: 3, carriedOutOn: '2026-10-30' },
      ...more,
    },
  );
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

async function leave(handle: string, movedOutOn = LEFT_ON) {
  const response = await post(person(handle, '/moved-out'), UNIT, {
    movedOutOn,
    reason: 'ย้ายไปอยู่ต่างอำเภอ (ข้อมูลสมมติ)',
  });
  expect(response.status).toBe(201);
}

interface Dispositions {
  due: { handle: string; fullName: string; reviewedAt: string | null }[];
  underway: { handle: string; fullName: string }[];
  completed: Record<string, unknown>[];
}

async function dispositions(on = dependencies(), headers = REVIEWER): Promise<Dispositions> {
  const response = await read(`${REGISTRY}/dispositions`, headers, on);
  expect(response.status).toBe(200);
  return response.json();
}

const dueFor = async (fullName: string, on = dependencies()) =>
  (await dispositions(on)).due.find((one) => one.fullName === fullName);

interface Preview {
  held: Record<string, number>;
  modules: { moduleId: string; holds: string }[];
  blockedBy: string[];
  review: { reviewedBy: string; stands: boolean } | null;
  seen: string;
}

const disposal = (handle: string, path = '') => `${REGISTRY}/dispositions/people/${handle}${path}`;

/** The due Person of this name, by the handle the office's list gives this account. */
async function previewed(who: string, headers = REVIEWER) {
  const { due } = await dispositions(dependencies(), headers);
  const handle = due.find(({ fullName }) => fullName === who)?.handle ?? '';
  const response = await read(disposal(handle), headers);
  expect(response.status).toBe(200);
  return { handle, shown: (await response.json()) as Preview };
}

const preview = async (who: string, headers?: Headers) => (await previewed(who, headers)).shown;

/** Reviews or approves what the account is shown now, unless something was shown before. */
async function decide(
  step: 'review' | 'approval',
  who: string,
  headers: Headers,
  { seen, bindings }: { seen?: string; bindings?: Env } = {},
) {
  const { handle, shown } = await previewed(who, headers);
  const body = { seen: seen ?? shown.seen };
  return post(disposal(handle, `/${step}`), headers, body, dependencies(), bindings);
}

/** A Person who left and is due, by name, with the handle their unit holds. */
async function someoneDue(who: string, more: Record<string, unknown> = {}) {
  const unitHandle = await register(who, more);
  await leave(unitHandle);
  expect(await dueFor(who)).toBeDefined();
  return { who, unitHandle };
}

/** The same, reviewed by one and approved by another: their disposition has started. */
async function started(who: string, more?: Record<string, unknown>) {
  const someone = await someoneDue(who, more);
  expect((await decide('review', who, REVIEWER)).status).toBe(201);
  expect((await decide('approval', who, APPROVER)).status).toBe(201);
  return someone;
}

/** One whose disposition started while a Module keeps a note about them. */
async function startedWithNote(who: string) {
  const unitHandle = await register(who);
  expect((await note(CARE, unitHandle)).status).toBe(201);
  await leave(unitHandle);
  expect((await decide('review', who, REVIEWER)).status).toBe(201);
  expect((await decide('approval', who, APPROVER)).status).toBe(201);
  return { who, unitHandle };
}

const personIdOf = (fullName: string) => recordedIdOf(env.DB, 'person', fullName);

const addNumber = (unitHandle: string, number: string) =>
  post(person(unitHandle, '/contact-numbers'), UNIT, { owner: { kind: 'person' }, number });

async function audited(action: string, targetReference: string) {
  const response = await post(`${BASE}/api/audit/search`, AUDITOR, {
    filters: { action, targetReference },
  });
  const { entries } = (await response.json()) as {
    entries: { outcome: string; reason: string | null; actorType: string }[];
  };
  return entries;
}

interface Progress {
  modules: { moduleId: string; state: string }[];
  holdings: { moduleId: string; holds: string }[];
  underHold: boolean;
}

/** Where a started disposition stands, or nothing once it is no longer under way. */
async function underway(who: string, on = dependencies()): Promise<Progress | undefined> {
  const listed = (await dispositions(on)).underway.find(({ fullName }) => fullName === who);
  if (!listed) return undefined;
  const response = await read(disposal(listed.handle, '/progress'), REVIEWER, on);
  expect(response.status).toBe(200);
  return response.json();
}

/**
 * The scheduler's ticks at one moment, enough to work through what earlier tests left queued:
 * Lifecycle Commands go out, then the registry finishes what it can.
 */
async function tick(now = NOW, on = dependencies(now)) {
  const handler = createScheduledHandler(on);
  for (let run = 0; run < 4; run += 1) {
    await handler(
      createScheduledController({ scheduledTime: new Date(now) }),
      synthetic(),
      createExecutionContext(),
    );
  }
}

/** A note a Module keeps about a Person, by the handle their unit holds. */
const note = ({ moduleId }: BackendModuleManifest, handle: string, bindings?: Env) =>
  post(
    `${BASE}/api/modules/${moduleId}/people/${handle}/notes`,
    UNIT,
    {},
    dependencies(),
    bindings,
  );

const notesAbout = async ({ moduleId }: BackendModuleManifest, who: string) =>
  env.DB.prepare(`SELECT COUNT(*) AS notes FROM ${moduleId}_note WHERE person_id = ?`)
    .bind(await personIdOf(who))
    .first<number>('notes');

/** The registry's tables with a row in which this ID appears, wherever in the row. */
async function tablesNaming(id: string) {
  const { tables } = registryModule.ownedTables;
  const named = await Promise.all(
    tables.map(async (table) => {
      const { results } = await env.DB.prepare(`SELECT * FROM ${table}`).all();
      return JSON.stringify(results).includes(id) ? [table] : [];
    }),
  );
  return named.flat().sort();
}

/** An Audit Log that takes nothing. */
const BROKEN_SINK = {
  statementFor: (db: D1Database) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
};

const MINUTE = 60_000;

/** The Module's deliveries that failed, as whoever reviews them is told. */
async function failedDeliveries({ moduleId }: BackendModuleManifest) {
  const response = await read(`${BASE}/api/deliveries`, APPROVER);
  const { deliveries } = (await response.json()) as {
    deliveries: { eventId: string; subscriber: string; state: string; lastErrorCode: string }[];
  };
  return deliveries.filter(
    ({ subscriber, state }) => subscriber === moduleId && state === 'failed',
  );
}

/** Lets the command run out of attempts: each run comes once the wait before it is over. */
async function runOutOfAttempts(on: (now: number) => AppDependencies = dependencies) {
  for (let run = 0; run < 5; run += 1) {
    const now = NOW + run * 20 * MINUTE;
    await tick(now, on(now));
  }
}

async function retry({ eventId, subscriber }: { eventId: string; subscriber: string }) {
  const response = await post(`${BASE}/api/deliveries/retry`, APPROVER, { eventId, subscriber });
  expect(response.status).toBe(200);
}

async function moveTo(manifest: BackendModuleManifest, status: string) {
  const response = await post(`${BASE}/api/module-activation/${manifest.moduleId}`, ADMIN, {
    status,
    processingDeclarationVersion: manifest.processingDeclaration.version,
    // Only becoming Activated cites reviews (ADR-0040).
    ...(status === 'activated' && { reviewReferences: SYNTHETIC_REVIEWS }),
    reason: 'ทดสอบ (ข้อมูลสมมติ)',
  });
  return response;
}

async function refusalOf(response: Response) {
  const body = (await response.json()) as { error: { code: string } };
  if (!body.error) return [response.status, body];
  const { error } = body;
  return [response.status, error.code];
}

beforeAll(async () => {
  const office = { role: 'district_health_office_staff' };
  for (const [userId, subject, roles, permissionSets] of [
    [
      ADMIN_ID,
      'disposal-admin',
      [{ role: 'system_administrator' }],
      ['module_activation_approver'],
    ],
    [
      '0b9f6a2e-0000-4000-8000-0000000025d2',
      'disposal-unit',
      [{ role: 'service_unit_staff', serviceUnitId: UNIT_ID }],
      [],
    ],
    ['0b9f6a2e-0000-4000-8000-0000000025d3', 'disposal-reviewer', [office], []],
    [
      '0b9f6a2e-0000-4000-8000-0000000025d4',
      'disposal-approver',
      [office],
      ['disposition_approver', 'delivery_reviewer'],
    ],
    ['0b9f6a2e-0000-4000-8000-0000000025d5', 'disposal-auditor', [], ['audit_viewer']],
  ] as const) {
    await seedAccount(env.DB, {
      userId,
      displayName: `เจ้าหน้าที่ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [...roles],
      permissionSets: [...permissionSets],
    });
  }
  for (const { moduleId, processingDeclaration } of [registryModule, CARE]) {
    await activateModule(env.DB, moduleId, processingDeclaration.version, ADMIN_ID);
  }
  await createNoteTable(env.DB, CARE.moduleId);
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ตำบลสมมติยี่สิบห้า' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านสมมติหนึ่ง' }],
    ...[UNIT_ID, OTHER_UNIT_ID].map(
      (serviceUnitId) =>
        [
          '/service-units',
          { serviceUnitId, name: `รพ.สต.สมมติ ${serviceUnitId}`, kind: 'health_promoting_hospital' },
        ] as const,
    ),
  ] as const) {
    expect((await post(`${REGISTRY}/master-data${path}`, ADMIN, body)).status).toBe(201);
  }
});

beforeEach(() => {
  behaviour = 'disposes';
});

describe('who is due (BEH-016)', () => {
  it('lists a Person once the period of the policy that applies to them has ended', async () => {
    const fullName = 'นางสมมติ ครบกำหนด';
    await leave(await register(fullName));
    await register('นางสมมติ ยังอยู่');

    expect(await dueFor(fullName)).toMatchObject({
      policy: { policyId: 'person-moved-out', version: 'synthetic-1' },
      trigger: 'moved_out',
      since: LEFT_ON,
      dueOn: '2026-12-10',
      reviewedAt: null,
    });
    expect(await dueFor('นางสมมติ ยังอยู่')).toBeUndefined();
    // Until the last minute of the day before, in Thailand, they are kept.
    const dayBefore = dependencies(Date.parse('2026-12-09T16:59:00.000Z'));
    expect(await dueFor(fullName, dayBefore)).toBeUndefined();
  });

  it('finds nobody due as deployed, for no retention period exists until OI-12', async () => {
    await leave(await register('นางสมมติ ไม่มีนโยบาย'));
    const muchLater = Date.parse('2046-12-10T03:00:00.000Z');
    const asDeployed = { now: () => muchLater, modules: [registryModule, CARE] };

    expect((await dispositions(asDeployed)).due).toEqual([]);
  });

  it('leaves a made-up policy out wherever made-up criteria are not in force', async () => {
    await leave(await register('นางสมมติ นโยบายสมมติ'));

    const response = await read(
      `${REGISTRY}/dispositions`,
      REVIEWER,
      dependencies(),
      synthetic(env, 'off'),
    );

    expect(await response.json()).toMatchObject({ due: [] });
  });

  it('gives no progress of anyone whose disposition has not started, nor to a unit', async () => {
    const { who, unitHandle } = await someoneDue('นางสมมติ ยังไม่เริ่ม');
    const progress = disposal((await dueFor(who))?.handle ?? '', '/progress');

    expect(await refusalOf(await read(progress, REVIEWER))).toEqual([404, 'NOT_UNDERWAY']);
    expect(await refusalOf(await read(disposal(unitHandle, '/progress'), UNIT))).toEqual([
      403,
      'FORBIDDEN',
    ]);
  });

  it('is for District Health Office Staff alone, and each list read is recorded', async () => {
    expect(await refusalOf(await read(`${REGISTRY}/dispositions`, UNIT))).toEqual([
      403,
      'FORBIDDEN',
    ]);
    await dispositions();
    const audit = await post(`${BASE}/api/audit/search`, AUDITOR, {
      filters: { moduleId: 'registry', action: 'disposition.read' },
    });
    const { entries } = (await audit.json()) as { entries: { outcome: string }[] };
    expect(entries.map(({ outcome }) => outcome)).toEqual(
      expect.arrayContaining(['granted', 'refused']),
    );
  });
});

describe('preview, review and approval (#1 story 52)', () => {
  it('shows what the registry and each Module hold before anything is decided', async () => {
    const { who, unitHandle } = await someoneDue('นางสมมติ ดูก่อนลบ');
    expect(
      (await post(`${BASE}/api/modules/disposal_care/people/${unitHandle}/notes`, UNIT)).status,
    ).toBe(201);

    expect(await preview(who)).toMatchObject({
      policy: { policyId: 'person-moved-out', version: 'synthetic-1' },
      dueOn: '2026-12-10',
      method: 'permanent_deletion',
      held: {
        identity: 3,
        residence: 1,
        health: 2,
        care: 1,
        statuses: 3,
        contact: 0,
        work_items: 0,
      },
      modules: [{ moduleId: 'disposal_care', holds: 'yes' }],
      blockedBy: [],
      review: null,
    });
    expect(await audited('disposition.preview', await personIdOf('นางสมมติ ดูก่อนลบ'))).toMatchObject([
      { outcome: 'granted' },
    ]);
  });

  it('previews nobody who is not due', async () => {
    const handle = await register('นางสมมติ ยังไม่ครบ');
    const office = await read(disposal(handle), UNIT);
    expect(await refusalOf(office)).toEqual([403, 'FORBIDDEN']);

    const { people } = (await (
      await post(`${REGISTRY}/people/search`, REVIEWER, { name: 'นางสมมติ ยังไม่ครบ' })
    ).json()) as { people: { handle: string }[] };
    expect(await refusalOf(await read(disposal(people[0]?.handle ?? ''), REVIEWER))).toEqual([
      409,
      'NOT_DUE',
    ]);
  });

  it('starts once one reviewed it and another approved it, and records each', async () => {
    const { who } = await someoneDue('นางสมมติ สองคนตัดสิน');

    expect((await decide('review', who, REVIEWER)).status).toBe(201);
    expect((await dueFor(who))?.reviewedAt).toBe(new Date(NOW).toISOString());
    expect((await preview(who)).review).toMatchObject({
      reviewedBy: 'เจ้าหน้าที่ disposal-reviewer',
      stands: true,
    });
    expect((await decide('approval', who, APPROVER)).status).toBe(201);

    expect(await dueFor(who)).toBeUndefined();
    expect((await dispositions()).underway).toContainEqual(
      expect.objectContaining({ fullName: who }),
    );
    const personId = await personIdOf(who);
    expect(await audited('disposition.review', personId)).toMatchObject([{ outcome: 'granted' }]);
    expect(await audited('disposition.approve', personId)).toMatchObject([{ outcome: 'granted' }]);
  });

  it('is approved only with a review, and never by whoever reviewed it', async () => {
    const { who } = await someoneDue('นางสมมติ คนเดียวไม่ได้');

    expect(await refusalOf(await decide('approval', who, APPROVER))).toEqual([409, 'NOT_REVIEWED']);
    expect((await decide('review', who, APPROVER)).status).toBe(201);
    expect(await refusalOf(await decide('approval', who, APPROVER))).toEqual([
      409,
      'REVIEWED_BY_YOU',
    ]);
    // District Health Office Staff without the permission set approve nothing.
    expect(await refusalOf(await decide('approval', who, REVIEWER))).toEqual([403, 'FORBIDDEN']);
    expect((await preview(who)).review).toMatchObject({ stands: true });
  });

  it('allows no approval on a review whose data has changed since', async () => {
    const { who, unitHandle } = await someoneDue('นางสมมติ ข้อมูลเปลี่ยน');
    const { seen } = await preview(who);
    expect((await addNumber(unitHandle, '0812345625')).status).toBe(201);

    expect(await refusalOf(await decide('review', who, REVIEWER, { seen }))).toEqual([
      409,
      'CONSEQUENCES_CHANGED',
    ]);
    expect((await decide('review', who, REVIEWER)).status).toBe(201);
    expect((await addNumber(unitHandle, '0812345626')).status).toBe(201);
    expect((await preview(who, APPROVER)).review).toMatchObject({ stands: false });
    expect(await refusalOf(await decide('approval', who, APPROVER))).toEqual([409, 'NOT_REVIEWED']);

    // Something recorded in between the check and the save counts too.
    expect((await decide('review', who, REVIEWER)).status).toBe(201);
    const bindings = overtakenBy(() => addNumber(unitHandle, '0812345627'));
    expect(await refusalOf(await decide('approval', who, APPROVER, { bindings }))).toEqual([
      409,
      'CONSEQUENCES_CHANGED',
    ]);
    expect(await dueFor(who)).toBeDefined();
  });

  it('allows no approval once a Module holds something it did not at the review', async () => {
    const { who, unitHandle } = await someoneDue('นางสมมติ โมดูลเปลี่ยน');
    expect((await decide('review', who, REVIEWER)).status).toBe(201);

    const bindings = overtakenBy(() => note(CARE, unitHandle));
    expect(await refusalOf(await decide('approval', who, APPROVER, { bindings }))).toEqual([
      409,
      'CONSEQUENCES_CHANGED',
    ]);
    expect((await preview(who, APPROVER)).review).toMatchObject({ stands: false });
    expect(await refusalOf(await decide('approval', who, APPROVER))).toEqual([409, 'NOT_REVIEWED']);
  });
});

describe('what a disposition does not start for', () => {
  it('a Person under a Retention Hold in any Module, until the hold is ended', async () => {
    const { who } = await someoneDue('นางสมมติ ถูกระงับ');
    expect((await decide('review', who, REVIEWER)).status).toBe(201);
    await placeHold(env.DB, {
      holdId: 'HOLD-SYN-25-1',
      moduleId: CARE.moduleId,
      personId: await personIdOf(who),
    });

    expect((await preview(who)).blockedBy).toEqual(['retention_hold']);
    expect(await refusalOf(await decide('approval', who, APPROVER))).toEqual([
      409,
      'DISPOSITION_BLOCKED',
    ]);

    await endHold(env.DB, 'HOLD-SYN-25-1');
    expect((await decide('approval', who, APPROVER)).status).toBe(201);
  });

  it("a Person whom another Person's Care Network names, since their record would lose them", async () => {
    const { who, unitHandle } = await someoneDue('นางสมมติ ผู้ดูแลคนอื่น');
    const caredFor = await register('นางสมมติ มีผู้ดูแล');
    const response = await post(person(caredFor, '/caregivers'), UNIT, {
      role: 'child',
      who: { person: unitHandle },
    });
    expect(response.status).toBe(201);

    expect((await preview(who)).blockedBy).toEqual(['named_in_care_network']);
    expect(await refusalOf(await decide('review', who, REVIEWER))).toEqual([
      409,
      'DISPOSITION_BLOCKED',
    ]);
  });

  it('a Person another Person ID was merged into, until merges can be disposed of (#61)', async () => {
    const { who } = await someoneDue('นางสมมติ รวมระเบียน');
    await register('นางสมมติ ระเบียนซ้ำ');
    await mergeAway(env.DB, 'person', 'นางสมมติ ระเบียนซ้ำ', 'นางสมมติ รวมระเบียน');

    expect((await preview(who)).blockedBy).toEqual(['person_merge']);
  });
});

describe('each Module, then the registry (#1 story 52; BEH-016)', () => {
  it('disposes of everything once every Module confirmed, and leaves a Disposition Record', async () => {
    const who = 'นางสมมติ กำจัดครบ';
    const other = 'นางสมมติ ไม่เกี่ยวข้อง';
    const unitHandle = await register(who);
    const otherHandle = await register(other);
    for (const handle of [unitHandle, otherHandle]) {
      expect((await note(CARE, handle)).status).toBe(201);
    }
    const personId = await personIdOf(who);
    await mentionEverywhere(env.DB, personId, {
      personId: await personIdOf(other),
      serviceUnitId: UNIT_ID,
      receivingServiceUnitId: OTHER_UNIT_ID,
    });
    await leave(unitHandle);
    const { held } = await preview(who);
    // The arrangement reaches every table that takes nothing new about them, and no other names
    // them. Aliases are left out, for they keep a disposition from starting, and marks in error,
    // which name the assessment alone.
    const { results: closed } = await env.DB.prepare(
      `SELECT DISTINCT tbl_name AS name FROM sqlite_master
        WHERE type = 'trigger' AND name LIKE '%_not_in_disposition' ORDER BY tbl_name`,
    ).all<{ name: string }>();
    expect(await tablesNaming(personId)).toEqual(
      closed
        .map(({ name }) => name)
        .filter((name) => !['registry_alias', 'registry_adl_assessment_error'].includes(name)),
    );
    expect((await decide('review', who, REVIEWER)).status).toBe(201);
    expect((await decide('approval', who, APPROVER)).status).toBe(201);

    await tick();

    expect(await underway(who)).toBeUndefined();
    expect((await dispositions()).completed).toContainEqual({
      policy: { policyId: 'person-moved-out', version: 'synthetic-1' },
      method: 'permanent_deletion',
      disposed: held,
      modules: [{ moduleId: 'disposal_care', confirmedAt: new Date(NOW).toISOString() }],
      reviewedBy: 'เจ้าหน้าที่ disposal-reviewer',
      approvedBy: 'เจ้าหน้าที่ disposal-approver',
      startedAt: new Date(NOW).toISOString(),
      completedAt: new Date(NOW).toISOString(),
    });
    expect(await refusalOf(await read(person(unitHandle), UNIT))).toEqual([
      404,
      'PERSON_NOT_FOUND',
    ]);
    expect(await tablesNaming(personId)).toEqual([
      'registry_disposition_approval',
      'registry_disposition_record',
      'registry_disposition_review',
    ]);
    expect(await audited('disposition.complete', personId)).toMatchObject([
      { outcome: 'granted', actorType: 'system' },
    ]);
    // Nobody else's data went with it.
    expect((await read(person(otherHandle), UNIT)).status).toBe(200);
    expect(await notesAbout(CARE, other)).toBe(1);

    await tick();
    expect(await audited('disposition.complete', personId)).toHaveLength(1);
  });

  it('shows where it stopped when a Module fails, and finishes once that is retried', async () => {
    const { who, unitHandle } = await startedWithNote('นางสมมติ โมดูลพัง');
    behaviour = 'fails';

    await runOutOfAttempts();

    expect(await underway(who)).toMatchObject({
      modules: [{ moduleId: 'disposal_care', state: 'failed' }],
    });
    // The registry has not touched its own part.
    expect((await read(person(unitHandle), UNIT)).status).toBe(200);
    const [failed] = await failedDeliveries(CARE);
    expect(failed).toMatchObject({ lastErrorCode: 'BROKEN' });

    behaviour = 'disposes';
    if (failed) await retry(failed);
    await tick();
    expect(await underway(who)).toBeUndefined();
    expect((await read(person(unitHandle), UNIT)).status).toBe(404);
  });

  it('takes no confirmation from a Module that still holds something about the Person', async () => {
    const { who, unitHandle } = await startedWithNote('นางสมมติ ยืนยันแต่ไม่ลบ');
    behaviour = 'leaves';

    await runOutOfAttempts();

    expect(await underway(who)).toMatchObject({
      modules: [{ moduleId: 'disposal_care', state: 'failed' }],
    });
    expect((await read(person(unitHandle), UNIT)).status).toBe(200);
    const [failed] = await failedDeliveries(CARE);
    expect(failed).toMatchObject({ lastErrorCode: 'STILL_HOLDS_DATA' });

    behaviour = 'disposes';
    if (failed) await retry(failed);
    await tick();
    expect(await underway(who)).toBeUndefined();
  });

  it('never counts a Module as verified that does not say how to tell, unless it is empty', async () => {
    const silent = disposingModule('disposal_silent', { tells: false });
    const on = (now: number) => dependencies(now, { modules: [CARE, silent] });
    await createNoteTable(env.DB, silent.moduleId);
    // About someone else, which the platform cannot tell.
    await env.DB.prepare("INSERT INTO disposal_silent_note VALUES ('PERSON-SYN', 'สมมติ')").run();
    const { who } = await started('นางสมมติ บอกไม่ได้');

    await runOutOfAttempts(on);

    expect(await underway(who, on(NOW))).toMatchObject({
      modules: [
        { moduleId: 'disposal_care', state: 'confirmed' },
        { moduleId: 'disposal_silent', state: 'failed' },
      ],
      holdings: [
        { moduleId: 'disposal_care', holds: 'no' },
        { moduleId: 'disposal_silent', holds: 'unknown' },
      ],
    });

    await env.DB.prepare('DELETE FROM disposal_silent_note').run();
    const [failed] = await failedDeliveries(silent);
    if (failed) await retry(failed);
    await tick(NOW, on(NOW));
    expect(await underway(who)).toBeUndefined();
  });

  it('says that a Module added since still holds something, and waits for it', async () => {
    const { who } = await started('นางสมมติ โมดูลมาทีหลัง');
    const late = disposingModule('disposal_late');
    await createNoteTable(env.DB, late.moduleId);
    await env.DB.prepare('INSERT INTO disposal_late_note (person_id, text) VALUES (?, ?)')
      .bind(await personIdOf(who), 'ข้อความสมมติ')
      .run();
    behaviour = 'fails';
    await tick();
    behaviour = 'disposes';

    const later = NOW + 20 * MINUTE;
    const withLate = dependencies(later, { modules: [CARE, late] });
    await tick(later, withLate);
    expect(await underway(who, withLate)).toEqual(
      expect.objectContaining({
        modules: [expect.objectContaining({ moduleId: 'disposal_care', state: 'confirmed' })],
        holdings: [
          { moduleId: 'disposal_care', holds: 'no' },
          { moduleId: 'disposal_late', holds: 'yes' },
        ],
        underHold: false,
      }),
    );

    await env.DB.prepare('DELETE FROM disposal_late_note').run();
    await tick(later, withLate);
    expect(await underway(who)).toBeUndefined();
  });

  it('is finished once when two runs of the scheduler overlap', async () => {
    const { who } = await started('นางสมมติ รันซ้อนกัน');
    const personId = await personIdOf(who);
    // Confirmed by every Module, and left for the registry to finish.
    await tick(NOW, { ...dependencies(), auditSink: BROKEN_SINK });
    const finished = async (bindings: Env) =>
      createScheduledHandler(dependencies())(
        createScheduledController({ scheduledTime: new Date(NOW) }),
        synthetic(bindings),
        createExecutionContext(),
      );

    await finished(overtakenBy(() => finished(env)));

    const outcomes = (await audited('disposition.complete', personId)).map(
      ({ outcome }) => outcome,
    );
    expect(outcomes.sort()).toEqual(['granted', 'refused']);
  });

  it('goes on in a Suspended Module and with the registry Suspended (BEH-009)', async () => {
    const { who, unitHandle } = await startedWithNote('นางสมมติ โมดูลหยุดพัก');
    const personId = await personIdOf(who);
    for (const manifest of [CARE, registryModule]) {
      expect((await moveTo(manifest, 'suspended')).status).toBe(200);
    }

    await tick();

    for (const manifest of [registryModule, CARE]) {
      expect((await moveTo(manifest, 'activated')).status).toBe(200);
    }
    expect(await underway(who)).toBeUndefined();
    expect((await read(person(unitHandle), UNIT)).status).toBe(404);
    expect(await audited('disposition.complete', personId)).toHaveLength(1);
  });

  it('goes on in a Module and with the registry Awaiting Re-approval (ADR-0040, BEH-072)', async () => {
    const { who, unitHandle } = await startedWithNote('นางสมมติ รออนุมัติคำประกาศ');
    const personId = await personIdOf(who);
    // A deploy in which each declares a version nobody has approved.
    const redeployed: AppDependencies = {
      now: () => NOW,
      modules: dependencies().modules?.map((manifest) =>
        declaringVersion(manifest, `${manifest.processingDeclaration.version}-next`),
      ),
    };
    expect(await refusalOf(await read(person(unitHandle), UNIT, redeployed))).toEqual([
      403,
      'MODULE_AWAITING_REAPPROVAL',
    ]);

    await tick(NOW, redeployed);

    expect(await underway(who)).toBeUndefined();
    expect((await read(person(unitHandle), UNIT)).status).toBe(404);
    expect(await audited('disposition.complete', personId)).toHaveLength(1);
  });

  it('waits while a Retention Hold placed since covers the Person', async () => {
    const { who, unitHandle } = await startedWithNote('นางสมมติ ระงับกลางทาง');
    await placeHold(env.DB, {
      holdId: 'HOLD-SYN-25-2',
      moduleId: 'registry',
      personId: await personIdOf(who),
    });

    // However long it lasts: far beyond the attempts a failing Module is given.
    for (let run = 0; run < 7; run += 1) await tick(NOW + run * 60 * MINUTE);
    expect(await underway(who)).toMatchObject({
      modules: [{ state: 'waiting' }],
      underHold: true,
    });
    expect(await notesAbout(CARE, who)).toBe(1);

    await endHold(env.DB, 'HOLD-SYN-25-2');
    await tick(NOW + 7 * 60 * MINUTE);
    expect(await underway(who)).toBeUndefined();
    expect((await read(person(unitHandle), UNIT)).status).toBe(404);
  });

  it('deletes nothing of its own that the Audit Log cannot record (BEH-048)', async () => {
    const { who, unitHandle } = await started('นางสมมติ บันทึกไม่ได้');

    await tick(NOW, { ...dependencies(), auditSink: BROKEN_SINK });
    expect(await underway(who)).toMatchObject({ modules: [{ state: 'confirmed' }] });
    expect((await read(person(unitHandle), UNIT)).status).toBe(200);

    await tick();
    expect(await underway(who)).toBeUndefined();
  });

  it('keeps a Module from being Retired until it is verified (BEH-010)', async () => {
    const { who } = await startedWithNote('นางสมมติ ยังเลิกโมดูลไม่ได้');
    behaviour = 'leaves';
    await tick();
    expect((await moveTo(CARE, 'suspended')).status).toBe(200);

    const refused = await moveTo(CARE, 'retired');

    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({
      error: { details: { pending: expect.arrayContaining(['data', 'commands']) as unknown } },
    });
    expect((await moveTo(CARE, 'activated')).status).toBe(200);
    behaviour = 'disposes';
    await tick(NOW + 20 * MINUTE);
    expect(await underway(who)).toBeUndefined();
  });
});

describe('new references once it has started (BEH-016)', () => {
  const REFUSED = [409, 'DISPOSITION_STARTED'];

  it('are refused in the registry, whatever would be recorded', async () => {
    const { who, unitHandle } = await started('นางสมมติ ห้ามบันทึกเพิ่ม');
    const personId = await personIdOf(who);
    const before = await tablesNaming(personId);

    for (const [path, body] of [
      ['/caregivers', { who: { name: 'นายสมมติ ผู้ดูแล' }, role: 'child' }],
      ['/health-volunteers', { name: 'นางสมมติ อาสา' }],
      ['/no-caregiver', {}],
      ['/devices', { device: 'oxygen_cylinder' }],
      ['/no-device', {}],
      ['/contact-numbers', { owner: { kind: 'person' }, number: '0812345630' }],
      [
        '/adl-assessments',
        {
          totalScore: 3,
          carriedOutOn: '2026-11-01',
          assessor: { kind: 'account' },
          dataSource: 'home_visit',
          criteriaVersion: 'adl-provisional-1',
        },
      ],
      ['/death-report', { source: 'health_facility' }],
    ] as const) {
      const response = await post(person(unitHandle, path), UNIT, body);
      expect([path, ...(await refusalOf(response))]).toEqual([path, ...REFUSED]);
    }
    expect(await tablesNaming(personId)).toEqual(before);
    expect(await audited('contact-number.add', personId)).toMatchObject([
      { outcome: 'refused', reason: 'STATUS_FORBIDS' },
    ]);
  });

  it('are refused when it starts as they are saved', async () => {
    const { who, unitHandle } = await someoneDue('นางสมมติ เริ่มพอดี');
    expect((await decide('review', who, REVIEWER)).status).toBe(201);
    const bindings = overtakenBy(async () => {
      expect((await decide('approval', who, APPROVER)).status).toBe(201);
    });

    const response = await post(
      person(unitHandle, '/contact-numbers'),
      UNIT,
      { owner: { kind: 'person' }, number: '0812345631' },
      dependencies(),
      bindings,
    );

    expect(await refusalOf(response)).toEqual(REFUSED);
  });

  it("name them as nobody else's Caregiver", async () => {
    const { unitHandle } = await started('นางสมมติ ถูกเลือกเป็นผู้ดูแล');
    const other = await register('นางสมมติ ต้องการผู้ดูแล');

    const response = await post(person(other, '/caregivers'), UNIT, {
      role: 'child',
      who: { person: unitHandle },
    });

    expect(await refusalOf(response)).toEqual(REFUSED);
  });

  it('decide no pair of possible duplicates they are one of', async () => {
    const who = 'นางสมมติ คู่ซ้ำกำจัด';
    await register(who);
    const twin = await register(who, { dwelling: { houseNumber: '26', villageCode: VILLAGE } });
    await leave(twin);
    expect((await decide('review', who, REVIEWER)).status).toBe(201);
    expect((await decide('approval', who, APPROVER)).status).toBe(201);
    const list = await read(`${REGISTRY}/work-queues/duplicates`, REVIEWER);
    const { items } = (await list.json()) as {
      items: { handle: string; people: { fullName: string }[] }[];
    };
    const pair = items.find(({ people }) => people.every(({ fullName }) => fullName === who));

    const response = await post(
      `${REGISTRY}/work-queues/duplicates/${pair?.handle}/not-the-same`,
      REVIEWER,
      { reason: 'เป็นพี่น้องกัน (ข้อมูลสมมติ)' },
    );

    expect(await refusalOf(response)).toEqual(REFUSED);
  });

  it('keep nobody else from being registered, and raise no pair with them', async () => {
    const who = 'นางสมมติ ชื่อซ้ำคนกำจัด';
    await started(who);
    const personId = await personIdOf(who);
    const before = await tablesNaming(personId);

    await register(who);

    expect(await tablesNaming(personId)).toEqual(before);
    expect(before).not.toContain('registry_work_item');
  });

  it('are refused in a Module that asks the Public Contract, also as it saves', async () => {
    const first = await someoneDue('นางสมมติ โมดูลอ้างถึง');
    expect((await decide('review', first.who, REVIEWER)).status).toBe(201);
    const bindings = overtakenBy(async () => {
      expect((await decide('approval', first.who, APPROVER)).status).toBe(201);
    });

    expect(await refusalOf(await note(CARE, first.unitHandle, bindings))).toEqual(REFUSED);
    expect(await refusalOf(await note(CARE, first.unitHandle))).toEqual(REFUSED);
    expect(await notesAbout(CARE, first.who)).toBe(0);
  });
});
