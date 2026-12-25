import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { Hono } from 'hono';
import { beforeAll, describe, expect, it } from 'vitest';
import { moduleIdSchema } from '@shared/schemas/modules';
import { createApp, type AppDependencies, type AppEnv } from './app';
import { MODULES } from './modules';
import { registryModule } from './modules/registry/manifest';
import type { BackendModuleManifest } from './platform/modules/manifest';
import { createScheduledHandler } from './scheduled';
import { seedAccount } from './test/accounts';
import { exampleModule } from './test/example-module';
import { activateModule, recordedStatuses } from './test/modules';
import {
  insertPersonWithoutResidence,
  mergeAway,
  named,
  recordedIdOf,
  recordResponsibleUnit,
  recordStatus,
  registeringAnyway,
  startDisposition,
} from './test/registry';

/**
 * Transfer requests decided by the District Health Office, and Transfers it performs directly
 * (#59; Spec #4 stories 107, 111–114, 116–123), through the Worker HTTP API against Local D1.
 * Synthetic Data only (ADR-0018): every name and code is made up.
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const QUEUE = `${REGISTRY}/work-queues/transfers`;
const NOW = Date.parse('2026-12-25T03:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000059a1';
const DHO_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000059a2';

const as = (subject: string, session = 'session-1') => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': session,
});
const ADMIN = as('transfer-admin');
const DHO = as('transfer-dho');
const STEWARD = as('transfer-steward');
const UNIT_A = as('transfer-unit-a');
const UNIT_B = as('transfer-unit-b');
const AUDITOR = as('transfer-auditor');

const UNIT_A_ID = 'SU-T59-A';
const UNIT_B_ID = 'SU-T59-B';
const UNIT_C_ID = 'SU-T59-C';
const SUBDISTRICT = '990159';
const VILLAGE = '99015901';
const OTHER_VILLAGE = '99015902';

const at = (now: number): AppDependencies => ({ now: () => now });

type Headers = Record<string, string>;

function post(url: string, headers: Headers, body: unknown, dependencies = at(NOW)) {
  return createApp(dependencies).request(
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

const read = (url: string, headers: Headers, dependencies = at(NOW)) =>
  createApp(dependencies).request(url, { headers }, env);

async function bodyOf<T>(response: Response | Promise<Response>, status = 200): Promise<T> {
  const answered = await response;
  expect(answered.status).toBe(status);
  return (await answered.json()) as T;
}

const codeOf = async (response: Response) => ({
  status: response.status,
  code: ((await response.json()) as { error: { code: string } }).error.code,
});

const person = (handle: string, path = '') => `${REGISTRY}/people/${handle}${path}`;

/** Registers a Person of unit A, and answers unit A's handle for them. */
async function register(fullName: string, { village = VILLAGE, now = NOW } = {}): Promise<string> {
  const { handle } = await bodyOf<{ handle: string }>(
    registeringAnyway((body) => post(`${REGISTRY}/people`, UNIT_A, body, at(now)), {
      ...named(fullName),
      sex: 'female',
      dateOfBirth: { precision: 'year', year: 1940 },
      dwelling: { houseNumber: '59', villageCode: village },
      nationalId: { answer: 'reason', reason: 'no_card' },
      adl: { totalScore: 5, carriedOutOn: '2026-12-10' },
    }),
    201,
  );
  return handle;
}

const REQUEST = { receivingUnitId: UNIT_B_ID, reason: 'ย้ายไปอยู่กับลูก' };

/** Registers a Person of unit A and asks for them to be moved to unit B. */
async function requested(fullName: string, { village = VILLAGE, now = NOW } = {}) {
  const handle = await register(fullName, { village, now });
  await bodyOf(post(person(handle, '/transfer-request'), UNIT_A, REQUEST, at(now)), 201);
  return handle;
}

interface ListedTransfer {
  handle: string;
  fullName: string;
  state: string;
  decided: { outcome: string; at: string } | null;
}

/** Every request in the queue, all its pages read: how many the tests before left never matters. */
async function transfers(query = '', now = NOW, headers: Headers = DHO) {
  const all: ListedTransfer[] = [];
  for (let page = 1; ; page += 1) {
    const url = `${QUEUE}${query === '' ? '?' : `${query}&`}page=${page}`;
    const answer = await bodyOf<{ items: ListedTransfer[]; hasMore: boolean }>(
      read(url, headers, at(now)),
    );
    all.push(...answer.items);
    if (!answer.hasMore) return all;
  }
}

beforeAll(async () => {
  const unitStaff = (serviceUnitId: string) => [
    { role: 'service_unit_staff' as const, serviceUnitId },
  ];
  const office = [{ role: 'district_health_office_staff' as const }];
  for (const [userId, subject, roles, permissionSets] of [
    [ADMIN_ID, 'transfer-admin', [{ role: 'system_administrator' }], []],
    [DHO_STAFF_ID, 'transfer-dho', office, []],
    ['0b9f6a2e-0000-4000-8000-0000000059a3', 'transfer-steward', office, ['registry_steward']],
    ['0b9f6a2e-0000-4000-8000-0000000059a4', 'transfer-unit-a', unitStaff(UNIT_A_ID), []],
    ['0b9f6a2e-0000-4000-8000-0000000059a5', 'transfer-unit-b', unitStaff(UNIT_B_ID), []],
    ['0b9f6a2e-0000-4000-8000-0000000059a6', 'transfer-auditor', [], ['audit_viewer']],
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
  await activateModule(
    env.DB,
    registryModule.moduleId,
    registryModule.processingDeclaration.version,
    ADMIN_ID,
  );
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ตำบลโอนสมมติ' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านโอนหนึ่ง' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 2, name: 'บ้านโอนสอง' }],
    ...(
      [
        [UNIT_A_ID, 'รพ.สต.โอนเอ'],
        [UNIT_B_ID, 'รพ.สต.โอนบี'],
        [UNIT_C_ID, 'รพ.สต.โอนซี'],
      ] as const
    ).map(
      ([serviceUnitId, name]) =>
        ['/service-units', { serviceUnitId, name, kind: 'health_promoting_hospital' }] as const,
    ),
  ] as const) {
    expect((await post(`${REGISTRY}/master-data${path}`, ADMIN, body)).status).toBe(201);
  }
});

describe('the Transfer queue (Spec #4 stories 1–6, 19)', () => {
  it('lists a pending request: who, where they live, from which unit to which, and how long it has waited', async () => {
    await requested('นางทดสอบ รอโอน');

    const listed = (await transfers('', NOW + 3 * DAY)).find(
      ({ fullName }) => fullName === 'นางทดสอบ รอโอน',
    );

    expect(listed).toEqual({
      handle: expect.any(String),
      fullName: 'นางทดสอบ รอโอน',
      village: { code: VILLAGE, villageNumber: 1, name: 'บ้านโอนหนึ่ง' },
      subdistrict: { code: SUBDISTRICT, name: 'ตำบลโอนสมมติ' },
      currentUnit: { serviceUnitId: UNIT_A_ID, name: 'รพ.สต.โอนเอ' },
      receivingUnit: { serviceUnitId: UNIT_B_ID, name: 'รพ.สต.โอนบี' },
      state: 'open',
      openedAt: new Date(NOW).toISOString(),
      waitedDays: 3,
      decided: null,
    });
  });

  it.each([
    ['Service Unit Staff', UNIT_A],
    ['a System Administrator', ADMIN],
  ])('is refused to %s', async (_, headers) => {
    expect(await codeOf(await read(QUEUE, headers))).toEqual({ status: 403, code: 'FORBIDDEN' });
  });
});

interface TransferView {
  request: {
    state: string;
    waitedDays: number | null;
    opened: { at: string; by: string | null };
    requestingUnit: { serviceUnitId: string; name: string };
    currentUnit: { serviceUnitId: string; name: string };
    receivingUnit: { serviceUnitId: string; name: string };
    reason: string;
    resolution: {
      outcome: string;
      reason: string | null;
      cancelledBecause: string | null;
      decided: { at: string; by: string | null };
    } | null;
  };
  person: { handle: string; fullName: string } & Record<string, unknown>;
  cannotApprove: string | null;
}

/** The office's handle for the request about the Person of this name. */
async function requestOf(fullName: string, query = '') {
  const listed = (await transfers(query)).find((item) => item.fullName === fullName);
  expect(listed).toBeDefined();
  return listed!.handle;
}

const view = (handle: string, headers = DHO, now = NOW) =>
  bodyOf<TransferView>(read(`${QUEUE}/${handle}`, headers, at(now)));

const APPROVAL = 'บ้านลูกอยู่ในเขตของหน่วยที่รับ';

const decide = (
  handle: string,
  answer: 'approval' | 'rejection',
  { reason = APPROVAL, headers = DHO, dependencies = at(NOW) } = {},
) => post(`${QUEUE}/${handle}/${answer}`, headers, { reason }, dependencies);

interface PersonPage {
  fullName: string;
  responsibleUnit: { kind: string; serviceUnitId?: string };
  careHistory: {
    responsibleUnit: { kind: string; serviceUnitId?: string };
    from: string;
    recordedBy: string | null;
    reason: string | null;
  }[];
  openItems: ({ kind: string; handle: string | null } & Record<string, unknown>)[];
  canRequestTransfer: boolean;
  canTransfer: boolean;
}

const personPage = async (handle: string, headers = DHO, now = NOW) =>
  (await bodyOf<{ person: PersonPage }>(read(person(handle), headers, at(now)))).person;

/** The handle this caller's own list gives for the Person of this name, if they are on it. */
async function handleIn(fullName: string, headers: Headers) {
  const { people } = await bodyOf<{ people: { handle: string; fullName: string }[] }>(
    post(`${REGISTRY}/people/list`, headers, { name: fullName }),
  );
  return people.find((listed) => listed.fullName === fullName)?.handle;
}

describe('opening a Transfer request (Spec #4 stories 8, 111)', () => {
  it('shows who asked, why, from which unit to which, and how the Person stands now', async () => {
    await requested('นางทดสอบ เปิดคำขอ');

    const {
      request,
      person: about,
      cannotApprove,
    } = await view(await requestOf('นางทดสอบ เปิดคำขอ'), DHO, NOW + 2 * DAY);

    const unitA = { serviceUnitId: UNIT_A_ID, name: 'รพ.สต.โอนเอ' };
    expect(request).toEqual({
      state: 'open',
      opened: { at: new Date(NOW).toISOString(), by: 'เจ้าหน้าที่ transfer-unit-a' },
      waitedDays: 2,
      requestingUnit: unitA,
      currentUnit: unitA,
      receivingUnit: { serviceUnitId: UNIT_B_ID, name: 'รพ.สต.โอนบี' },
      reason: REQUEST.reason,
      resolution: null,
    });
    expect(about).toEqual({
      handle: expect.any(String),
      fullName: 'นางทดสอบ เปิดคำขอ',
      village: { code: VILLAGE, villageNumber: 1, name: 'บ้านโอนหนึ่ง' },
      subdistrict: { code: SUBDISTRICT, name: 'ตำบลโอนสมมติ' },
      responsibleUnit: { kind: 'unit', ...unitA },
      vitalStatus: 'alive',
      registrationStatus: 'active',
    });
    expect(cannotApprove).toBeNull();
    expect((await personPage(about.handle)).fullName).toBe('นางทดสอบ เปิดคำขอ');
  });
});

describe('approving a Transfer request (Spec #4 story 112)', () => {
  it('makes the receiving unit the Primary Responsible Unit, keeps the history, and gives it the Person', async () => {
    const unitHandle = await requested('นางทดสอบ อนุมัติโอน');
    const handle = await requestOf('นางทดสอบ อนุมัติโอน');
    expect(await handleIn('นางทดสอบ อนุมัติโอน', UNIT_B)).toBeUndefined();

    const response = await decide(handle, 'approval', { dependencies: at(NOW + DAY) });

    expect(response.status).toBe(200);
    const page = await personPage((await handleIn('นางทดสอบ อนุมัติโอน', UNIT_B))!, UNIT_B);
    expect(page.responsibleUnit).toMatchObject({ kind: 'unit', serviceUnitId: UNIT_B_ID });
    expect(page.careHistory).toMatchObject([
      {
        responsibleUnit: { serviceUnitId: UNIT_B_ID },
        from: new Date(NOW + DAY).toISOString(),
        recordedBy: 'เจ้าหน้าที่ transfer-dho',
        reason: APPROVAL,
      },
      { responsibleUnit: { serviceUnitId: UNIT_A_ID }, from: new Date(NOW).toISOString() },
    ]);
    expect(page.openItems).toEqual([]);
    expect(await handleIn('นางทดสอบ อนุมัติโอน', UNIT_A)).toBeUndefined();
    expect((await read(person(unitHandle), UNIT_A)).status).toBe(404);
    // The request keeps what it asked, with who decided it, when and why.
    expect((await view(handle)).request).toMatchObject({
      state: 'resolved',
      waitedDays: null,
      currentUnit: { serviceUnitId: UNIT_A_ID },
      reason: REQUEST.reason,
      resolution: {
        outcome: 'approved',
        reason: APPROVAL,
        cancelledBecause: null,
        decided: { at: new Date(NOW + DAY).toISOString(), by: 'เจ้าหน้าที่ transfer-dho' },
      },
    });
    const names = async (query: string) => (await transfers(query)).map(({ fullName }) => fullName);
    expect(await names('')).not.toContain('นางทดสอบ อนุมัติโอน');
    expect(await names('?state=resolved')).toContain('นางทดสอบ อนุมัติโอน');
  });
});

describe('rejecting a Transfer request (Spec #4 story 113)', () => {
  it('leaves the Person with their unit, keeps why, and lets the unit ask again', async () => {
    const unitHandle = await requested('นางทดสอบ ไม่อนุมัติ');
    const handle = await requestOf('นางทดสอบ ไม่อนุมัติ');

    const reason = 'ยังพักอยู่ในเขตเดิม';
    expect((await decide(handle, 'rejection', { reason })).status).toBe(200);

    expect((await view(handle)).request).toMatchObject({
      state: 'resolved',
      resolution: { outcome: 'rejected', reason, decided: { by: 'เจ้าหน้าที่ transfer-dho' } },
    });
    const page = await personPage(unitHandle, UNIT_A);
    expect(page.responsibleUnit).toMatchObject({ serviceUnitId: UNIT_A_ID });
    expect(page.careHistory).toHaveLength(1);
    expect(page.openItems).toEqual([]);
    expect(await handleIn('นางทดสอบ ไม่อนุมัติ', UNIT_B)).toBeUndefined();
    await bodyOf(post(person(unitHandle, '/transfer-request'), UNIT_A, REQUEST), 201);
    expect(await requestOf('นางทดสอบ ไม่อนุมัติ')).not.toBe(handle);
  });
});

interface Entry {
  action: string;
  actorId: string;
  outcome: string;
  targetReference: string | null;
  reason: string | null;
}

async function auditEntries(action: string): Promise<Entry[]> {
  const { entries } = await bodyOf<{ entries: Entry[] }>(
    post(`${BASE}/api/audit/search`, AUDITOR, { filters: { moduleId: 'registry', action } }),
  );
  return entries;
}

const unavailableAudit: AppDependencies = {
  ...at(NOW),
  auditSink: {
    statementFor: (db) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
  },
};

/** That nothing was decided: the request is pending and the Person is still unit A's. */
async function expectUndecided(handle: string) {
  const { request, person: about } = await view(handle);
  expect(request.state).toBe('open');
  expect(about.responsibleUnit).toMatchObject({ serviceUnitId: UNIT_A_ID });
}

describe.each([
  ['approval', 'transfer.approve'],
  ['rejection', 'transfer.reject'],
] as const)(
  'a refused %s changes nothing (Spec #4 stories 10, 17, 18, 120–123)',
  (answer, action) => {
    const about = (what: string) => `นางทดสอบ ${what} ${answer}`;

    it('is refused without a reason, and the refusal is audited', async () => {
      await requested(about('ไร้เหตุผล'));
      const handle = await requestOf(about('ไร้เหตุผล'));

      expect(await codeOf(await decide(handle, answer, { reason: '  ' }))).toEqual({
        status: 422,
        code: 'REASON_REQUIRED',
      });

      await expectUndecided(handle);
      expect(await auditEntries(action)).toContainEqual(
        expect.objectContaining({
          outcome: 'refused',
          reason: 'REASON_REQUIRED',
          targetReference: expect.any(String),
        }),
      );
    });

    it('is refused once a colleague decided, whichever way, and the first decision stands', async () => {
      await requested(about('ตัดสินก่อน'));
      const handle = await requestOf(about('ตัดสินก่อน'));
      expect((await decide(handle, 'rejection', { reason: 'เหตุผลแรก' })).status).toBe(200);

      expect(await codeOf(await decide(handle, answer))).toEqual({
        status: 409,
        code: 'ITEM_ALREADY_DECIDED',
      });

      const { request, person: standing } = await view(handle);
      expect(request.resolution).toMatchObject({ outcome: 'rejected', reason: 'เหตุผลแรก' });
      expect(standing.responsibleUnit).toMatchObject({ serviceUnitId: UNIT_A_ID });
    });

    it('lets one of two decisions made at once through', async () => {
      await requested(about('พร้อมกัน'));
      const handle = await requestOf(about('พร้อมกัน'));

      const answers = await Promise.all([decide(handle, answer), decide(handle, 'rejection')]);

      expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    });

    it('is refused whole when the Audit Log cannot be written', async () => {
      await requested(about('บันทึกล่ม'));
      const handle = await requestOf(about('บันทึกล่ม'));

      expect((await decide(handle, answer, { dependencies: unavailableAudit })).status).toBe(503);

      await expectUndecided(handle);
      expect((await read(`${QUEUE}/${handle}`, DHO, unavailableAudit)).status).toBe(503);
    });

    it.each([
      ['the unit that asked', 'ผู้ขอ', UNIT_A],
      ['the receiving unit', 'ผู้รับ', UNIT_B],
      ['a System Administrator', 'ผู้ดูแล', ADMIN],
    ])('is refused to %s, who cannot open the request either', async (_, who, headers) => {
      await requested(about(who));
      const handle = await requestOf(about(who));

      expect((await read(`${QUEUE}/${handle}`, headers)).status).toBe(403);
      expect((await decide(handle, answer, { headers })).status).toBe(403);

      await expectUndecided(handle);
    });

    it("answers another session's handle as no such item", async () => {
      await requested(about('ต่างเซสชัน'));
      const handle = await requestOf(about('ต่างเซสชัน'));
      const headers = as('transfer-dho', 'session-2');

      const notFound = { status: 404, code: 'ITEM_NOT_FOUND' };
      expect(await codeOf(await read(`${QUEUE}/${handle}`, headers))).toEqual(notFound);
      expect(await codeOf(await decide(handle, answer, { headers }))).toEqual(notFound);
    });

    it('is recorded with who decided and why, and names nobody', async () => {
      await requested(about('บันทึกตรวจ'));
      const reason = `เหตุผลเฉพาะของ ${answer}`;

      await decide(await requestOf(about('บันทึกตรวจ')), answer, { reason });

      const entry = (await auditEntries(action)).find((found) => found.reason === reason);
      expect(entry).toMatchObject({
        actorId: DHO_STAFF_ID,
        outcome: 'granted',
        targetReference: expect.any(String),
      });
      expect(JSON.stringify(entry)).not.toMatch(/บันทึกตรวจ|SU-T59/);
    });
  },
);

describe('what changed about the Person while a request waited (Spec #4 story 117)', () => {
  it.each(['moved_out', 'inactive'] as const)(
    'keeps the request for a decision once they are %s, says so, and lets it only be rejected',
    async (status) => {
      const fullName = `นางทดสอบ ระหว่างรอ ${status}`;
      await requested(fullName);
      const handle = await requestOf(fullName);
      await recordStatus(env.DB, fullName, { kind: 'registration', status, reason: 'ข้อมูลสมมติ' });

      const shown = await view(handle);
      expect(shown.request.state).toBe('open');
      expect(shown.person.registrationStatus).toBe(status);
      expect(shown.cannotApprove).toBe('PERSON_NOT_ACTIVE');
      expect(await codeOf(await decide(handle, 'approval'))).toEqual({
        status: 409,
        code: 'PERSON_NOT_ACTIVE',
      });
      // The Audit Log never says what the status is (BEH-050).
      const reasons = (await auditEntries('transfer.approve')).map(({ reason }) => reason);
      expect(reasons).toContain('STATUS_FORBIDS');
      expect(reasons).not.toContain('PERSON_NOT_ACTIVE');
      await expectUndecided(handle);

      expect((await decide(handle, 'rejection')).status).toBe(200);
      expect((await view(handle)).cannotApprove).toBeNull();
    },
  );

  it('is not approved once another unit is responsible, and shows which one is', async () => {
    const fullName = 'นางทดสอบ เปลี่ยนหน่วยระหว่างรอ';
    await requested(fullName);
    const handle = await requestOf(fullName);
    await recordResponsibleUnit(env.DB, await recordedIdOf(env.DB, 'person', fullName), UNIT_C_ID);

    const shown = await view(handle);
    expect(shown.request.currentUnit.serviceUnitId).toBe(UNIT_A_ID);
    expect(shown.person.responsibleUnit).toMatchObject({ serviceUnitId: UNIT_C_ID });
    expect(shown.cannotApprove).toBe('RESPONSIBLE_UNIT_CHANGED');
    expect(await codeOf(await decide(handle, 'approval'))).toEqual({
      status: 409,
      code: 'RESPONSIBLE_UNIT_CHANGED',
    });
    expect((await decide(handle, 'rejection')).status).toBe(200);
  });

  it('is about the Canonical Person ID once theirs is merged away, and still waits', async () => {
    const fullName = 'นางทดสอบ ถูกรวมระหว่างรอ';
    await requested(fullName);
    await register('นางทดสอบ ระเบียนที่คงไว้');
    await mergeAway(env.DB, 'person', fullName, 'นางทดสอบ ระเบียนที่คงไว้');

    const handle = await requestOf('นางทดสอบ ระเบียนที่คงไว้');
    expect((await decide(handle, 'approval')).status).toBe(200);

    const standing = await handleIn('นางทดสอบ ระเบียนที่คงไว้', UNIT_B);
    expect((await personPage(standing!, UNIT_B)).responsibleUnit).toMatchObject({
      serviceUnitId: UNIT_B_ID,
    });
  });

  it('waits for the other request when both of two merged records had one, and says so', async () => {
    const [mergedAway, standing] = ['นางทดสอบ สองคำขอ เก่า', 'นางทดสอบ สองคำขอ คงไว้'];
    await requested(mergedAway);
    const handle = await requestOf(mergedAway);
    await requested(standing);
    const other = await requestOf(standing);
    await mergeAway(env.DB, 'person', mergedAway, standing);

    expect(await codeOf(await decide(handle, 'approval'))).toEqual({
      status: 409,
      code: 'TRANSFER_PENDING',
    });
    await expectUndecided(handle);

    expect((await decide(other, 'rejection')).status).toBe(200);
    expect((await decide(handle, 'approval')).status).toBe(200);
  });
});

describe('working the list one request after another (Spec #4 stories 2, 3, 6, 9)', () => {
  const counted = async (headers = DHO) =>
    (await bodyOf<{ transfers: { open: number } }>(read(`${REGISTRY}/work-queues/counts`, headers)))
      .transfers.open;

  it('counts the requests that wait, and no longer one that was decided', async () => {
    const before = await counted();
    await requested('นางทดสอบ นับคำขอ');
    expect(await counted()).toBe(before + 1);

    await decide(await requestOf('นางทดสอบ นับคำขอ'), 'rejection');

    expect(await counted()).toBe(before);
  });

  it('is filtered by where the Person lives and whose care they are in', async () => {
    await requested('นางทดสอบ กรองคำขอ', { village: OTHER_VILLAGE });
    const listed = async (query: string) =>
      (await transfers(query)).some(({ fullName }) => fullName === 'นางทดสอบ กรองคำขอ');

    for (const query of [
      `?subdistrict=${SUBDISTRICT}`,
      `?village=${OTHER_VILLAGE}`,
      `?unit=${UNIT_A_ID}`,
      `?village=${OTHER_VILLAGE}&unit=${UNIT_A_ID}`,
    ]) {
      expect([query, await listed(query)]).toEqual([query, true]);
    }
    for (const query of [
      '?subdistrict=990199',
      `?village=${VILLAGE}`,
      // Where they are asked to be moved to is not whose care they are in.
      `?unit=${UNIT_B_ID}`,
      '?unit=unassigned',
      '?state=resolved',
    ]) {
      expect([query, await listed(query)]).toEqual([query, false]);
    }
    expect((await read(`${QUEUE}?type=registry.any`, DHO)).status).toBe(400);
  });

  it('lists the one waiting longest first, or the newest when asked', async () => {
    const [longest, newest] = ['นางทดสอบ รอนาน', 'นางทดสอบ รอไม่นาน'];
    await requested(newest, { now: NOW - DAY });
    await requested(longest, { now: NOW - 9 * DAY });
    const order = async (query: string) =>
      (await transfers(query))
        .map(({ fullName }) => fullName)
        .filter((name) => name === longest || name === newest);

    expect(await order('')).toEqual([longest, newest]);
    expect(await order('?sort=newest')).toEqual([newest, longest]);
  });

  it('says where a request stands, then, once decided, which one followed it', async () => {
    const names = ['นางทดสอบ ที่หนึ่ง', 'นางทดสอบ ที่สอง', 'นางทดสอบ ที่สาม'];
    for (const [index, name] of names.entries()) {
      await requested(name, { now: NOW - 14 * DAY + index * 1000 });
    }
    const handle = await requestOf('นางทดสอบ ที่สอง');
    const placeOf = () =>
      bodyOf<{ page: number; index: number; listed: boolean }>(
        read(`${QUEUE}/${handle}/place`, DHO),
      );
    const whoIsAt = async ({ page, index }: { page: number; index: number }) =>
      (await bodyOf<{ items: ListedTransfer[] }>(read(`${QUEUE}?page=${page}`, DHO))).items[index]
        ?.fullName;

    const before = await placeOf();
    expect(before.listed).toBe(true);
    expect(await whoIsAt(before)).toBe('นางทดสอบ ที่สอง');
    await decide(handle, 'approval');

    const after = await placeOf();
    expect(after.listed).toBe(false);
    expect(await whoIsAt(after)).toBe('นางทดสอบ ที่สาม');
    expect((await read(`${QUEUE}/${handle}/place`, UNIT_A)).status).toBe(403);
  });
});

const direct = (
  handle: string,
  { receivingUnitId = UNIT_B_ID, reason = APPROVAL, headers = DHO, dependencies = at(NOW) } = {},
) => post(person(handle, '/transfer'), headers, { receivingUnitId, reason }, dependencies);

/** Registers a Person of unit A, and answers the office's own handle for them. */
async function registeredForOffice(fullName: string) {
  await register(fullName);
  return (await handleIn(fullName, DHO))!;
}

describe('the office transfers directly (Spec #4 story 114)', () => {
  it('makes the chosen unit responsible at once, with no request, and keeps the history', async () => {
    const handle = await registeredForOffice('นางทดสอบ โอนตรง');

    expect((await direct(handle, { dependencies: at(NOW + DAY) })).status).toBe(200);

    const page = await personPage(handle);
    expect(page.responsibleUnit).toMatchObject({ kind: 'unit', serviceUnitId: UNIT_B_ID });
    expect(page.careHistory).toMatchObject([
      {
        responsibleUnit: { serviceUnitId: UNIT_B_ID },
        from: new Date(NOW + DAY).toISOString(),
        recordedBy: 'เจ้าหน้าที่ transfer-dho',
        reason: APPROVAL,
      },
      { responsibleUnit: { serviceUnitId: UNIT_A_ID } },
    ]);
    expect(await handleIn('นางทดสอบ โอนตรง', UNIT_B)).toBeDefined();
    expect(await handleIn('นางทดสอบ โอนตรง', UNIT_A)).toBeUndefined();
    expect(await auditEntries('transfer.perform')).toContainEqual(
      expect.objectContaining({ actorId: DHO_STAFF_ID, outcome: 'granted', reason: APPROVAL }),
    );
  });

  it.each([
    ['no reason', { reason: ' ' }, 422, 'REASON_REQUIRED'],
    ['the unit already responsible', { receivingUnitId: UNIT_A_ID }, 422, 'SAME_UNIT'],
    // The District Health Office is never a Service Unit (ADR-0007), so it is not one here either.
    ['a unit not in master data', { receivingUnitId: 'SU-T59-X' }, 422, 'SERVICE_UNIT_NOT_FOUND'],
  ])('is refused for %s, changing nothing', async (what, attempt, status, code) => {
    const handle = await registeredForOffice(`นางทดสอบ โอนตรง ${what}`);

    expect(await codeOf(await direct(handle, attempt))).toEqual({ status, code });

    expect((await personPage(handle)).careHistory).toHaveLength(1);
    expect(await auditEntries('transfer.perform')).toContainEqual(
      expect.objectContaining({ outcome: 'refused', reason: code }),
    );
  });

  it('is refused while a request is pending: that one is decided first', async () => {
    await requested('นางทดสอบ โอนตรงทับ');
    const handle = (await handleIn('นางทดสอบ โอนตรงทับ', DHO))!;

    expect(await codeOf(await direct(handle, { receivingUnitId: UNIT_C_ID }))).toEqual({
      status: 409,
      code: 'TRANSFER_PENDING',
    });

    await expectUndecided(await requestOf('นางทดสอบ โอนตรงทับ'));
  });

  it.each(['moved_out', 'inactive'] as const)('is refused for someone %s', async (status) => {
    const fullName = `นางทดสอบ โอนตรง ${status}`;
    const handle = await registeredForOffice(fullName);
    await recordStatus(env.DB, fullName, { kind: 'registration', status, reason: 'ข้อมูลสมมติ' });

    expect(await codeOf(await direct(handle))).toEqual({ status: 409, code: 'PERSON_NOT_ACTIVE' });
  });

  it('is refused for someone Unassigned: their unit is assigned from its own queue', async () => {
    const fullName = 'นางทดสอบ โอนตรงไม่มีหน่วย';
    await insertPersonWithoutResidence(env.DB, 'PERSON-T59-UNASSIGNED', fullName);

    expect(await codeOf(await direct((await handleIn(fullName, DHO))!))).toEqual({
      status: 409,
      code: 'NOTHING_TO_TRANSFER',
    });
  });

  it('lets one of two made at once through', async () => {
    const handle = await registeredForOffice('นางทดสอบ โอนตรงพร้อมกัน');

    const answers = await Promise.all([
      direct(handle),
      direct(handle, { receivingUnitId: UNIT_C_ID }),
    ]);

    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect((await personPage(handle)).careHistory).toHaveLength(2);
  });

  it('is refused whole when the Audit Log cannot be written', async () => {
    const handle = await registeredForOffice('นางทดสอบ โอนตรงบันทึกล่ม');

    expect((await direct(handle, { dependencies: unavailableAudit })).status).toBe(503);

    expect((await personPage(handle)).careHistory).toHaveLength(1);
  });

  it('is refused to the unit responsible, which requests one instead', async () => {
    const handle = await register('นางทดสอบ โอนตรงโดยหน่วย');

    expect(await codeOf(await direct(handle, { headers: UNIT_A }))).toEqual({
      status: 403,
      code: 'FORBIDDEN',
    });
  });
});

const ask = (handle: string, body = REQUEST) =>
  post(person(handle, '/transfer-request'), UNIT_A, body);

describe('a unit asks only about someone Active (#59; Spec #4 story 107)', () => {
  it.each(['moved_out', 'inactive'] as const)(
    'is refused for someone %s with its own reason, and nothing waits',
    async (status) => {
      const fullName = `นางทดสอบ ขอโอน ${status}`;
      const handle = await register(fullName);
      await recordStatus(env.DB, fullName, { kind: 'registration', status, reason: 'ข้อมูลสมมติ' });

      expect(await codeOf(await ask(handle))).toEqual({ status: 409, code: 'PERSON_NOT_ACTIVE' });

      expect((await personPage(handle, UNIT_A)).openItems).toEqual([]);
    },
  );

  it('never leaves a request pending past a direct Transfer made at the same moment', async () => {
    for (const round of [1, 2, 3, 4]) {
      const fullName = `นางทดสอบ ชนกัน ${round}`;
      const unitHandle = await register(fullName);
      const handle = (await handleIn(fullName, DHO))!;

      const [asked, moved] = await Promise.all([ask(unitHandle), direct(handle)]);

      const page = await personPage(handle);
      expect([asked.status === 201, moved.status === 200]).toContain(true);
      // Names this alike are possible duplicates too: only the request is asked about here.
      const waiting = page.openItems.filter(({ kind }) => kind === 'transfer_request');
      expect(waiting.length).toBe(asked.status === 201 ? 1 : 0);
      expect(page.careHistory.length).toBe(moved.status === 200 ? 2 : 1);
      expect(asked.status === 201 && moved.status === 200).toBe(false);
    }
  });
});

describe('a Transfer on the person page (Spec #4 stories 13, 111, 114)', () => {
  it('opens the pending request in the queue for the office alone', async () => {
    const fullName = 'นางทดสอบ เปิดจากหน้าบุคคล';
    const unitHandle = await requested(fullName);
    const office = await personPage((await handleIn(fullName, DHO))!);

    expect(office.openItems).toMatchObject([
      { kind: 'transfer_request', handle: expect.any(String) },
    ]);
    expect((await view(office.openItems[0]!.handle!)).person.fullName).toBe(fullName);
    expect((await personPage(unitHandle, UNIT_A)).openItems).toMatchObject([
      { kind: 'transfer_request', handle: null },
    ]);
  });

  it('offers the direct Transfer to the office alone, for someone Active with a unit and nothing pending', async () => {
    const fullName = 'นางทดสอบ เสนอโอนตรง';
    const unitHandle = await register(fullName);
    const handle = (await handleIn(fullName, DHO))!;
    expect((await personPage(handle)).canTransfer).toBe(true);
    expect((await personPage(unitHandle, UNIT_A)).canTransfer).toBe(false);

    await ask(unitHandle);
    expect((await personPage(handle)).canTransfer).toBe(false);

    await decide(await requestOf(fullName), 'rejection');
    expect((await personPage(handle)).canTransfer).toBe(true);
    await recordStatus(env.DB, fullName, {
      kind: 'registration',
      status: 'inactive',
      reason: 'ข้อมูลสมมติ',
    });
    expect((await personPage(handle)).canTransfer).toBe(false);
  });

  it('is not offered for someone Unassigned', async () => {
    const fullName = 'นางทดสอบ เสนอโอนไม่มีหน่วย';
    await insertPersonWithoutResidence(env.DB, 'PERSON-T59-NO-UNIT', fullName);

    expect((await personPage((await handleIn(fullName, DHO))!)).canTransfer).toBe(false);
  });
});

interface Consequences {
  consequences: { cancelsTransfers: { serviceUnitId: string; name: string }[] };
  seen: string;
}

/** The two things that leave nothing to transfer, each confirmed by someone shown what it does. */
const ENDINGS = [
  {
    because: 'deceased',
    headers: UNIT_A,
    shown: '/death-consequences',
    confirm: (handle: string, seen: string, dependencies = at(NOW + DAY)) =>
      post(
        person(handle, '/death'),
        UNIT_A,
        { diedOn: '2026-12-24', source: 'civil_registration', seen },
        dependencies,
      ),
  },
  {
    because: 'registered_in_error',
    headers: STEWARD,
    shown: '/registered-in-error/consequences',
    confirm: (handle: string, seen: string, dependencies = at(NOW + DAY)) =>
      post(
        person(handle, '/registered-in-error'),
        STEWARD,
        { reason: 'บันทึกทดสอบ', seen },
        dependencies,
      ),
  },
] as const;

describe.each(ENDINGS)(
  'a pending request of someone $because (Spec #4 story 117)',
  ({ because, headers, shown, confirm }) => {
    const about = (what: string) => `นางทดสอบ ${what} ${because}`;
    const consequencesOf = (handle: string) =>
      bodyOf<Consequences>(read(person(handle, shown), headers));

    it('is said beforehand to be cancelled, then is, with the cause and no decision by the office', async () => {
      await requested(about('ยกเลิกเอง'));
      const request = await requestOf(about('ยกเลิกเอง'));
      const handle = (await handleIn(about('ยกเลิกเอง'), headers))!;

      const { consequences, seen } = await consequencesOf(handle);
      expect(consequences.cancelsTransfers).toEqual([
        { serviceUnitId: UNIT_B_ID, name: 'รพ.สต.โอนบี' },
      ]);
      expect((await view(request)).request.state).toBe('open');
      expect((await confirm(handle, seen)).status).toBe(201);

      const { request: after, cannotApprove } = await view(request);
      expect(after).toMatchObject({
        state: 'resolved',
        reason: REQUEST.reason,
        resolution: {
          outcome: 'cancelled',
          reason: null,
          cancelledBecause: because,
          decided: { at: new Date(NOW + DAY).toISOString() },
        },
      });
      expect(cannotApprove).toBeNull();
      expect(await codeOf(await decide(request, 'approval'))).toEqual({
        status: 409,
        code: 'ITEM_ALREADY_DECIDED',
      });
      expect(await auditEntries('transfer.cancel')).toContainEqual(
        expect.objectContaining({ outcome: 'granted', targetReference: expect.any(String) }),
      );
    });

    it('says nothing is cancelled when nothing is pending', async () => {
      await register(about('ไม่มีคำขอ'));
      const handle = (await handleIn(about('ไม่มีคำขอ'), headers))!;
      const before = (await auditEntries('transfer.cancel')).length;

      const { consequences, seen } = await consequencesOf(handle);

      expect(consequences.cancelsTransfers).toEqual([]);
      expect((await confirm(handle, seen)).status).toBe(201);
      expect(await auditEntries('transfer.cancel')).toHaveLength(before);
    });

    it('is not cancelled unannounced: a request made since makes the consequences be read again', async () => {
      const unitHandle = await register(about('ขอทีหลัง'));
      const handle = (await handleIn(about('ขอทีหลัง'), headers))!;
      const { seen } = await consequencesOf(handle);
      await bodyOf(ask(unitHandle), 201);

      expect(await codeOf(await confirm(handle, seen))).toEqual({
        status: 409,
        code: 'CONSEQUENCES_CHANGED',
      });

      await expectUndecided(await requestOf(about('ขอทีหลัง')));
    });

    it('never outlives it, even when asked for at the same moment', async () => {
      for (const round of ['หนึ่ง', 'สอง', 'สาม']) {
        const unitHandle = await register(about(`ชน${round}`));
        const handle = (await handleIn(about(`ชน${round}`), headers))!;
        const { seen } = await consequencesOf(handle);

        const [asked, ended] = await Promise.all([ask(unitHandle), confirm(handle, seen)]);

        expect([asked.status === 201, ended.status === 201]).toContain(true);
        expect(asked.status === 201 && ended.status === 201).toBe(false);
      }
    });

    it('is never both approved and cancelled, when both are confirmed at the same moment', async () => {
      for (const round of ['หนึ่ง', 'สอง', 'สาม']) {
        const fullName = about(`อนุมัติชน${round}`);
        await requested(fullName);
        const request = await requestOf(fullName);
        const handle = (await handleIn(fullName, headers))!;
        const { seen } = await consequencesOf(handle);

        const [approved, ended] = await Promise.all([
          decide(request, 'approval'),
          confirm(handle, seen),
        ]);

        expect([approved.status === 200, ended.status === 201].filter(Boolean)).toHaveLength(1);
        expect((await view(request)).request.resolution?.outcome).toBe(
          approved.status === 200 ? 'approved' : 'cancelled',
        );
      }
    });

    it('still waits when the Audit Log cannot be written, and nothing else happened either', async () => {
      await requested(about('บันทึกล่ม'));
      const handle = (await handleIn(about('บันทึกล่ม'), headers))!;
      const { seen } = await consequencesOf(handle);

      expect((await confirm(handle, seen, unavailableAudit)).status).toBe(503);

      const waiting = await view(await requestOf(about('บันทึกล่ม')));
      expect(waiting.person).toMatchObject({ vitalStatus: 'alive', registrationStatus: 'active' });
    });
  },
);

/** The ID of the one request made about the Person of this name, as recorded. */
async function requestIdOf(fullName: string) {
  const id = await env.DB.prepare(
    'SELECT request_id AS id FROM registry_transfer_request WHERE person_id = ?',
  )
    .bind(await recordedIdOf(env.DB, 'person', fullName))
    .first<string>('id');
  if (id === null) throw new Error(`No request recorded about ${fullName}`);
  return id;
}

/** A test-only Module that notes every change of unit and every request settled (OI-40, ADR-0015). */
const heardOf = (eventType: string) => ({
  eventType,
  handle: async (event: { aggregateId: string; aggregateVersion: number; payload: unknown }) => [
    {
      sql: 'INSERT INTO transfer_listener_heard (heard) VALUES (?)',
      binds: [
        `${eventType} ${event.aggregateId} v${event.aggregateVersion} ${JSON.stringify(event.payload)}`,
      ],
    },
  ],
});
const listener: BackendModuleManifest = {
  ...exampleModule,
  moduleId: moduleIdSchema.parse('transfer-listener'),
  ownedTables: { prefix: 'transfer_listener_', tables: ['transfer_listener_heard'] },
  permissions: { namespace: 'transfer-listener', actions: [] },
  routes: new Hono<AppEnv>().get('/heard', async (c) => {
    const { results } = await c.env.DB.prepare('SELECT heard FROM transfer_listener_heard').all<{
      heard: string;
    }>();
    return c.json({ heard: results.map((row) => row.heard) });
  }),
  eventSubscriptions: [
    heardOf('registry.care-responsibility-changed'),
    heardOf('registry.transfer-request-resolved'),
  ],
};
const LISTENING = [...MODULES, listener];
const withListener: AppDependencies = {
  ...at(NOW + 2 * DAY),
  modules: LISTENING,
  moduleStatuses: recordedStatuses(LISTENING, [
    ['registry', 'activated'],
    ['transfer-listener', 'activated'],
  ]),
};

describe('what became of a Transfer is announced (ADR-0013; BEH-063)', () => {
  it('tells which Person changed unit and how a request was settled, and never who, where or why', async () => {
    const personIds: Record<string, string> = {};
    const arranged = async (fullName: string, pending = true) => {
      await (pending ? requested(fullName) : register(fullName));
      personIds[fullName] = await recordedIdOf(env.DB, 'person', fullName);
    };
    const [approved, rejected, moved, died] = [
      'นางทดสอบ ประกาศอนุมัติ',
      'นางทดสอบ ประกาศไม่อนุมัติ',
      'นางทดสอบ ประกาศโอนตรง',
      'นางทดสอบ ประกาศยกเลิก',
    ] as const;
    await arranged(approved);
    await arranged(rejected);
    await arranged(moved, false);
    await arranged(died);
    const requestIds = {
      approved: await requestIdOf(approved),
      rejected: await requestIdOf(rejected),
      cancelled: await requestIdOf(died),
    };
    expect((await decide(await requestOf(approved), 'approval')).status).toBe(200);
    expect((await decide(await requestOf(rejected), 'rejection')).status).toBe(200);
    expect((await direct((await handleIn(moved, DHO))!)).status).toBe(200);
    const [death] = ENDINGS;
    const dying = (await handleIn(died, death.headers))!;
    const { seen } = await bodyOf<Consequences>(read(person(dying, death.shown), death.headers));
    expect((await death.confirm(dying, seen)).status).toBe(201);

    await env.DB.prepare('CREATE TABLE transfer_listener_heard (heard TEXT PRIMARY KEY)').run();
    // A run delivers a batch; how many events the tests before left waiting never matters.
    for (let run = 0; run < 12; run += 1) {
      await createScheduledHandler(withListener)(
        createScheduledController({ scheduledTime: new Date(NOW + 2 * DAY) }),
        env,
        createExecutionContext(),
      );
    }

    const { heard } = await bodyOf<{ heard: string[] }>(
      read(`${BASE}/api/modules/transfer-listener/heard`, DHO, withListener),
    );
    const about = (id: string) => heard.filter((event) => event.includes(` ${id} `));
    const changed = (id: string) => [`registry.care-responsibility-changed ${id} v2 {}`];
    expect(about(personIds[approved]!)).toEqual(changed(personIds[approved]!));
    expect(about(personIds[moved]!)).toEqual(changed(personIds[moved]!));
    expect(about(personIds[died]!)).toEqual(changed(personIds[died]!));
    expect(about(personIds[rejected]!)).toEqual([]);
    for (const [outcome, id] of Object.entries(requestIds)) {
      expect(about(id)).toEqual([
        `registry.transfer-request-resolved ${id} v1 {"outcome":"${outcome}"}`,
      ]);
    }
  });
});

describe('what never moves a Person to another unit (ADR-0007; Spec #4 story 119)', () => {
  // Characterization: a Relocation changes where they live, and nothing of whose care they are in.
  it('is a Relocation, which neither asks for a Transfer nor performs one', async () => {
    const fullName = 'นางทดสอบ ย้ายบ้านไม่โอน';
    const handle = await register(fullName);

    await bodyOf(
      post(person(handle, '/relocation'), UNIT_A, {
        dwelling: { houseNumber: '60', villageCode: OTHER_VILLAGE },
        effectiveDate: '2026-12-25',
      }),
      200,
    );

    const page = await personPage(handle, UNIT_A);
    expect(page.responsibleUnit).toMatchObject({ serviceUnitId: UNIT_A_ID });
    expect(page.careHistory).toHaveLength(1);
    expect(page.openItems.map(({ kind }) => kind)).not.toContain('transfer_request');
  });
});

describe('who works the queue (Spec #4 stories 4, 19, 121)', () => {
  it('no longer does anything on the next request once their role is revoked', async () => {
    const userId = '0b9f6a2e-0000-4000-8000-0000000059a9';
    await seedAccount(env.DB, {
      userId,
      displayName: 'เจ้าหน้าที่ สสอ. ถูกถอนสิทธิ์',
      status: 'approved',
      issuer: 'test',
      subject: 'transfer-revoked',
      roles: [{ role: 'district_health_office_staff' }],
    });
    const headers = as('transfer-revoked');
    const [waiting, unasked] = ['นางทดสอบ ถอนสิทธิ์', 'นางทดสอบ ถอนสิทธิ์โอนตรง'];
    await requested(waiting);
    await register(unasked);
    const handle = (await transfers('', NOW, headers)).find(
      ({ fullName }) => fullName === waiting,
    )!.handle;
    const unaskedHandle = (await handleIn(unasked, headers))!;

    await env.DB.prepare('DELETE FROM platform_role_assignment WHERE user_id = ?')
      .bind(userId)
      .run();

    const forbidden = { status: 403, code: 'FORBIDDEN' };
    expect(await codeOf(await decide(handle, 'approval', { headers }))).toEqual(forbidden);
    expect(await codeOf(await decide(handle, 'rejection', { headers }))).toEqual(forbidden);
    expect(await codeOf(await direct(unaskedHandle, { headers }))).toEqual(forbidden);
    await expectUndecided(await requestOf(waiting));
    expect((await personPage((await handleIn(unasked, DHO))!)).careHistory).toHaveLength(1);
  });

  it('is never given the ID of a request or of a Person', async () => {
    const fullName = 'นางทดสอบ ไม่เห็นรหัส';
    await requested(fullName);
    const personId = await recordedIdOf(env.DB, 'person', fullName);
    const requestId = await requestIdOf(fullName);

    const shown = JSON.stringify([await transfers(), await view(await requestOf(fullName))]);

    expect(shown).not.toContain(personId);
    expect(shown).not.toContain(requestId);
  });

  it('is refused once the Data Disposition of the Person started (BEH-016)', async () => {
    const fullName = 'นางทดสอบ กำลังกำจัดข้อมูล';
    await requested(fullName);
    const handle = await requestOf(fullName);
    await startDisposition(env.DB, fullName);

    expect(await codeOf(await decide(handle, 'rejection'))).toEqual({
      status: 409,
      code: 'DISPOSITION_STARTED',
    });
  });
});

/** The withdrawal a unit is offered on its own page of the Person, if it is offered one. */
async function withdrawalOn(personHandle: string, headers = UNIT_A) {
  const pending = (await personPage(personHandle, headers)).openItems.find(
    ({ kind }) => kind === 'transfer_request',
  );
  return (pending?.withdrawal ?? null) as string | null;
}

const WITHDRAWAL = 'ครอบครัวยังไม่ย้าย';

const withdraw = (
  handle: string,
  { reason = WITHDRAWAL, headers = UNIT_A, dependencies = at(NOW) } = {},
) => post(`${REGISTRY}/transfer-requests/${handle}/withdrawal`, headers, { reason }, dependencies);

describe('withdrawing a Transfer request (Spec #4 story 110)', () => {
  it('ends the request with its reason, changes no unit, and lets the unit ask again', async () => {
    const fullName = 'นางทดสอบ ถอนคำขอ';
    const personHandle = await requested(fullName);
    const inQueue = await requestOf(fullName);

    const response = await withdraw((await withdrawalOn(personHandle))!, {
      dependencies: at(NOW + DAY),
    });

    expect(response.status).toBe(200);
    expect((await view(inQueue)).request).toMatchObject({
      state: 'resolved',
      resolution: {
        outcome: 'withdrawn',
        reason: WITHDRAWAL,
        cancelledBecause: null,
        decided: { at: new Date(NOW + DAY).toISOString(), by: 'เจ้าหน้าที่ transfer-unit-a' },
      },
    });
    const page = await personPage(personHandle, UNIT_A);
    expect(page.responsibleUnit).toMatchObject({ serviceUnitId: UNIT_A_ID });
    expect(page.careHistory).toHaveLength(1);
    expect(page.openItems).toEqual([]);
    expect(page.canRequestTransfer).toBe(true);
    await bodyOf(post(person(personHandle, '/transfer-request'), UNIT_A, REQUEST), 201);
  });

  it('is offered to the unit that asked alone, also once another unit is responsible', async () => {
    const fullName = 'นางทดสอบ ถอนหลังเปลี่ยนหน่วย';
    const personHandle = await requested(fullName);
    const handle = (await withdrawalOn(personHandle))!;
    await recordResponsibleUnit(env.DB, await recordedIdOf(env.DB, 'person', fullName), UNIT_B_ID);

    expect(await withdrawalOn((await handleIn(fullName, UNIT_B))!, UNIT_B)).toBeNull();
    expect(await withdrawalOn((await handleIn(fullName, DHO))!, DHO)).toBeNull();
    expect((await withdraw(handle)).status).toBe(200);
  });

  it("answers another session's handle, and one that names nothing, as no such item", async () => {
    const fullName = 'นางทดสอบ ถอนต่างเซสชัน';
    const handle = (await withdrawalOn(await requested(fullName)))!;

    const notFound = { status: 404, code: 'ITEM_NOT_FOUND' };
    const headers = as('transfer-unit-a', 'session-2');
    expect(await codeOf(await withdraw(handle, { headers }))).toEqual(notFound);
    expect(await codeOf(await withdraw('no-such-handle'))).toEqual(notFound);
    await expectUndecided(await requestOf(fullName));
  });

  it('refuses a request another unit made, whoever reaches the Person, and says no more', async () => {
    // One account, first of the unit that asked, then moved to the other in the same session.
    const userId = '0b9f6a2e-0000-4000-8000-0000000059b1';
    await seedAccount(env.DB, {
      userId,
      displayName: 'เจ้าหน้าที่ ย้ายหน่วย',
      status: 'approved',
      issuer: 'test',
      subject: 'transfer-moved-unit',
      roles: [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }],
    });
    const headers = as('transfer-moved-unit');
    const fullName = 'นางทดสอบ ถอนของหน่วยเดิม';
    await requested(fullName);
    const handle = (await withdrawalOn((await handleIn(fullName, headers))!, headers))!;
    await env.DB.prepare(
      'UPDATE platform_role_assignment SET service_unit_id = ? WHERE user_id = ?',
    )
      .bind(UNIT_B_ID, userId)
      .run();

    expect(await codeOf(await withdraw(handle, { headers }))).toEqual({
      status: 404,
      code: 'ITEM_NOT_FOUND',
    });
    await expectUndecided(await requestOf(fullName));
    expect(
      (await auditEntries('transfer.withdraw')).some(
        ({ outcome, actorId }) => outcome === 'refused' && actorId === userId,
      ),
    ).toBe(true);
  });

  it('is refused without a reason, and the refusal is audited', async () => {
    const fullName = 'นางทดสอบ ถอนไม่บอกเหตุผล';
    const handle = (await withdrawalOn(await requested(fullName)))!;

    expect(await codeOf(await withdraw(handle, { reason: '   ' }))).toEqual({
      status: 422,
      code: 'REASON_REQUIRED',
    });

    await expectUndecided(await requestOf(fullName));
    expect(await auditEntries('transfer.withdraw')).toContainEqual(
      expect.objectContaining({ outcome: 'refused', reason: 'REASON_REQUIRED' }),
    );
  });

  it('is refused once the office decided, and the decision stands', async () => {
    const fullName = 'นางทดสอบ ถอนหลังตัดสิน';
    const handle = (await withdrawalOn(await requested(fullName)))!;
    const inQueue = await requestOf(fullName);
    expect((await decide(inQueue, 'rejection')).status).toBe(200);

    const decided = { status: 409, code: 'ITEM_ALREADY_DECIDED' };
    expect(await codeOf(await withdraw(handle))).toEqual(decided);
    expect((await view(inQueue)).request.resolution).toMatchObject({ outcome: 'rejected' });
  });

  it('stops the office from deciding what was withdrawn', async () => {
    const fullName = 'นางทดสอบ ตัดสินหลังถอน';
    const handle = (await withdrawalOn(await requested(fullName)))!;
    const inQueue = await requestOf(fullName);
    expect((await withdraw(handle)).status).toBe(200);

    expect(await codeOf(await decide(inQueue, 'approval'))).toEqual({
      status: 409,
      code: 'ITEM_ALREADY_DECIDED',
    });
  });

  it('lets one of a withdrawal and an approval made at once through', async () => {
    const fullName = 'นางทดสอบ ถอนพร้อมอนุมัติ';
    const personHandle = await requested(fullName);
    const handle = (await withdrawalOn(personHandle))!;
    const inQueue = await requestOf(fullName);

    const answers = await Promise.all([withdraw(handle), decide(inQueue, 'approval')]);

    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    const { request, person: about } = await view(inQueue);
    const approved = request.resolution!.outcome === 'approved';
    expect(about.responsibleUnit).toMatchObject({
      serviceUnitId: approved ? UNIT_B_ID : UNIT_A_ID,
    });
  });

  it('is refused whole when the Audit Log cannot be written', async () => {
    const fullName = 'นางทดสอบ ถอนบันทึกไม่ได้';
    const handle = (await withdrawalOn(await requested(fullName)))!;

    const response = await withdraw(handle, { dependencies: unavailableAudit });

    expect(response.status).toBeGreaterThanOrEqual(500);
    await expectUndecided(await requestOf(fullName));
  });

  it('is recorded with who withdrew it and why, and names nobody', async () => {
    const reason = 'เหตุผลเฉพาะของการถอน';
    const handle = (await withdrawalOn(await requested('นางทดสอบ ถอนบันทึกตรวจ')))!;

    await withdraw(handle, { reason });

    const entry = (await auditEntries('transfer.withdraw')).find((one) => one.reason === reason);
    expect(entry).toMatchObject({
      actorId: '0b9f6a2e-0000-4000-8000-0000000059a4',
      outcome: 'granted',
      targetReference: expect.any(String),
    });
    expect(JSON.stringify(entry)).not.toMatch(/ถอนบันทึกตรวจ|SU-T59-B/);
  });

  it('is no work of the office, nor of a unit whose role was revoked', async () => {
    const fullName = 'นางทดสอบ ถอนไม่มีสิทธิ์';
    await requested(fullName);
    const userId = '0b9f6a2e-0000-4000-8000-0000000059b2';
    await seedAccount(env.DB, {
      userId,
      displayName: 'เจ้าหน้าที่หน่วย ถูกถอนสิทธิ์',
      status: 'approved',
      issuer: 'test',
      subject: 'transfer-unit-revoked',
      roles: [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }],
    });
    const headers = as('transfer-unit-revoked');
    const handle = (await withdrawalOn((await handleIn(fullName, headers))!, headers))!;
    await env.DB.prepare('DELETE FROM platform_role_assignment WHERE user_id = ?')
      .bind(userId)
      .run();

    const forbidden = { status: 403, code: 'FORBIDDEN' };
    expect(await codeOf(await withdraw(handle, { headers }))).toEqual(forbidden);
    const inQueue = await requestOf(fullName);
    expect(await codeOf(await withdraw(inQueue, { headers: DHO }))).toEqual(forbidden);
    await expectUndecided(inQueue);
  });
});

interface UnitRequest {
  handle: string;
  fullName: string;
  personHandle: string | null;
  receivingUnit: { serviceUnitId: string; name: string };
  openedAt: string;
  outcome: {
    kind: string;
    reason: string | null;
    cancelledBecause: string | null;
    at: string;
  } | null;
}

/** Every request this caller's unit made, all its pages read. */
async function ownRequests(headers: Headers = UNIT_A, now = NOW) {
  const all: UnitRequest[] = [];
  for (let page = 1; ; page += 1) {
    const answer = await bodyOf<{ requests: UnitRequest[]; hasMore: boolean }>(
      read(`${REGISTRY}/transfer-requests?page=${page}`, headers, at(now)),
    );
    all.push(...answer.requests);
    if (!answer.hasMore) return all;
  }
}

const ownRequestFor = async (fullName: string, headers = UNIT_A) =>
  (await ownRequests(headers)).find((request) => request.fullName === fullName);

describe("a unit's own requests (Spec #4 story 115)", () => {
  it('shows one that waits: who, to which unit and since when, with the way to the Person', async () => {
    const fullName = 'นางทดสอบ รายการของหน่วย';
    await requested(fullName);

    const listed = await ownRequestFor(fullName);

    expect(listed).toEqual({
      handle: expect.any(String),
      fullName,
      personHandle: expect.any(String),
      receivingUnit: { serviceUnitId: UNIT_B_ID, name: 'รพ.สต.โอนบี' },
      openedAt: new Date(NOW).toISOString(),
      outcome: null,
    });
    expect((await personPage(listed!.personHandle!, UNIT_A)).fullName).toBe(fullName);
  });

  it('tells of an approval with its reason, and gives no way to a Person it reaches no more', async () => {
    const fullName = 'นางทดสอบ รายการอนุมัติ';
    await requested(fullName);
    await decide(await requestOf(fullName), 'approval', { dependencies: at(NOW + DAY) });

    expect(await ownRequestFor(fullName)).toEqual({
      handle: expect.any(String),
      fullName,
      personHandle: null,
      receivingUnit: { serviceUnitId: UNIT_B_ID, name: 'รพ.สต.โอนบี' },
      openedAt: new Date(NOW).toISOString(),
      outcome: {
        kind: 'approved',
        reason: APPROVAL,
        cancelledBecause: null,
        at: new Date(NOW + DAY).toISOString(),
      },
    });
    // The unit they went to asked for nothing, and is not told of it here.
    expect(await ownRequestFor(fullName, UNIT_B)).toBeUndefined();
  });

  it('tells of a rejection with its reason, and of its own withdrawal', async () => {
    const [rejected, withdrawn] = ['นางทดสอบ รายการไม่อนุมัติ', 'นางทดสอบ รายการถอน'];
    await requested(rejected);
    await decide(await requestOf(rejected), 'rejection', { reason: 'ยังพักอยู่ในเขตเดิม' });
    await requested(withdrawn);
    // The handle the list gives withdraws it as well.
    expect((await withdraw((await ownRequestFor(withdrawn))!.handle)).status).toBe(200);

    expect(await ownRequestFor(rejected)).toMatchObject({
      personHandle: expect.any(String),
      outcome: { kind: 'rejected', reason: 'ยังพักอยู่ในเขตเดิม' },
    });
    expect(await ownRequestFor(withdrawn)).toMatchObject({
      personHandle: expect.any(String),
      outcome: { kind: 'withdrawn', reason: WITHDRAWAL },
    });
  });

  it('puts those that wait first, then the latest to end', async () => {
    const [first, second, waiting] = ['นางทดสอบ เรียงก่อน', 'นางทดสอบ เรียงหลัง', 'นางทดสอบ เรียงรอ'];
    for (const fullName of [first, second, waiting]) await requested(fullName);
    for (const [fullName, days] of [
      [first, 5],
      [second, 6],
    ] as const) {
      await decide(await requestOf(fullName), 'rejection', { dependencies: at(NOW + days * DAY) });
    }

    const names = (await ownRequests()).map(({ fullName }) => fullName);

    const places = [waiting, second, first].map((fullName) => names.indexOf(fullName));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it('names whom it asked about, never the record they were merged into, once out of reach', async () => {
    const [asked, standing] = ['นางทดสอบ รายการรวมระเบียน', 'นางทดสอบ ระเบียนของหน่วยอื่น'];
    await requested(asked);
    await register(standing);
    await mergeAway(env.DB, 'person', asked, standing);
    // While the unit reaches the record that stands, it is named as that record is.
    expect(await ownRequestFor(standing)).toMatchObject({ personHandle: expect.any(String) });

    await recordResponsibleUnit(env.DB, await recordedIdOf(env.DB, 'person', standing), UNIT_C_ID);

    expect(await ownRequestFor(asked)).toMatchObject({ personHandle: null, outcome: null });
    expect(await ownRequestFor(standing)).toBeUndefined();
  });

  it('is recorded as a list read with its count, and names nobody', async () => {
    const before = (await auditEntries('transfer.list-own')).length;
    await bodyOf(read(`${REGISTRY}/transfer-requests`, UNIT_B));

    const entries = await auditEntries('transfer.list-own');
    expect(entries.length).toBe(before + 1);
    expect(JSON.stringify(entries)).toContain('own-transfer-requests');
    expect(JSON.stringify(entries)).not.toContain('นางทดสอบ');
  });

  it('gives no ID of a request or of a Person', async () => {
    const fullName = 'นางทดสอบ รายการไม่เห็นรหัส';
    await requested(fullName);

    const shown = JSON.stringify(await ownRequests());

    expect(shown).not.toContain(await recordedIdOf(env.DB, 'person', fullName));
    expect(shown).not.toContain(await requestIdOf(fullName));
  });

  it('is not for the office, which has its queue, nor for a System Administrator', async () => {
    for (const headers of [DHO, ADMIN]) {
      expect(await codeOf(await read(`${REGISTRY}/transfer-requests`, headers))).toEqual({
        status: 403,
        code: 'FORBIDDEN',
      });
    }
  });
});

describe.each(ENDINGS)(
  'a request cancelled because its Person was $because, to the unit that asked (Spec #4 story 117)',
  ({ because, headers, shown, confirm }) => {
    it('is told in its list, with the cause and when', async () => {
      const fullName = `นางทดสอบ รายการยกเลิก ${because}`;
      await requested(fullName);
      const handle = (await handleIn(fullName, headers))!;
      const { seen } = await bodyOf<Consequences>(read(person(handle, shown), headers));
      expect((await confirm(handle, seen)).status).toBeLessThan(300);

      expect(await ownRequestFor(fullName)).toMatchObject({
        outcome: {
          kind: 'cancelled',
          reason: null,
          cancelledBecause: because,
          at: new Date(NOW + DAY).toISOString(),
        },
      });
    });
  },
);
