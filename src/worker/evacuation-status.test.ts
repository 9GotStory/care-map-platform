import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ModuleActivationStatus } from '@shared/schemas/modules';
import { createApp, type AppDependencies } from './app';
import { MODULES } from './modules';
import type { RecordedEvent } from './platform/outbox/outbox';
import { createScheduledHandler } from './scheduled';
import { seedAccount } from './test/accounts';
import { exampleModule } from './test/example-module';
import { recordEnrollment, recordEvacuationLocation } from './test/flood';
import { recordStatus, registeringAnyway, startDisposition } from './test/registry';

/**
 * Evacuation Status (#29; Spec #2 stories 39–52), through the Worker HTTP API against
 * Local D1. Synthetic Data only (ADR-0018): every name, number and code is made up, in a
 * synthetic district that is not Song (BEH-058).
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const EVENTS = `${BASE}/api/modules/flood/events`;

/** 12:40 in Thailand, and twenty seconds: what a clock really reads. */
const NOW = Date.parse('2026-12-16T05:40:20.000Z');
const STARTED_AT = '2026-12-15T23:00:00.000Z';
const minutes = (count: number) => count * 60_000;

const as = (subject: string) => ({ 'X-Test-Identity': `test|${subject}`, 'X-Test-Session': 's1' });
const COORDINATOR = as('status-coordinator');
const DHO = as('status-dho');
const UNIT_A = as('status-unit-a');
const UNIT_B = as('status-unit-b');
const ADMIN = as('status-admin');

const UNIT_A_ID = 'SU-T29-A';
const UNIT_B_ID = 'SU-T29-B';
const UNIT_A_NAME = 'รพ.สต.ทดสอบเอ';

const SUBDISTRICT = '990190';
const VILLAGE = '99019001';
/** In no event's area. */
const DRY_VILLAGE = '99019002';

const TEMPLE = 'location-temple';

const dependencies: AppDependencies = {
  now: () => NOW,
  modules: MODULES,
  moduleStatuses: {
    read: async () =>
      new Map<string, ModuleActivationStatus>([
        ['registry', 'activated'],
        ['flood', 'activated'],
      ]),
  },
};

type Headers = Record<string, string>;

const read = (url: string, headers: Headers, extra: AppDependencies = {}) =>
  createApp({ ...dependencies, ...extra }).request(url, { headers }, env);

function send(
  url: string,
  headers: Headers,
  body: unknown,
  extra: AppDependencies = {},
  bindings = env,
) {
  return createApp({ ...dependencies, ...extra }).request(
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
    bindings,
  );
}

beforeAll(async () => {
  for (const [index, subject, roles, permissionSets] of [
    [1, 'status-coordinator', [{ role: 'district_health_office_staff' }], ['event_coordinator']],
    [2, 'status-dho', [{ role: 'district_health_office_staff' }], []],
    [3, 'status-unit-a', [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }], []],
    [4, 'status-unit-b', [{ role: 'service_unit_staff', serviceUnitId: UNIT_B_ID }], []],
    [5, 'status-admin', [{ role: 'system_administrator' }], ['audit_viewer']],
  ] as const) {
    await seedAccount(env.DB, {
      userId: `0b9f6a2e-0000-4000-8000-0000000029a${index}`,
      displayName: `ผู้ใช้สมมติ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [...roles],
      permissionSets: [...permissionSets],
    });
  }
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ทดสอบน้ำ' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านน้ำหนึ่ง' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 2, name: 'บ้านดอนแห้ง' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_A_ID, name: UNIT_A_NAME, kind: 'health_promoting_hospital' },
    ],
    [
      '/service-units',
      { serviceUnitId: UNIT_B_ID, name: 'รพ.สต.ทดสอบบี', kind: 'health_promoting_hospital' },
    ],
  ] as const) {
    expect((await send(`${REGISTRY}/master-data${path}`, ADMIN, body)).status).toBe(201);
  }
  await recordEvacuationLocation(env.DB, {
    locationId: TEMPLE,
    name: 'วัดทดสอบน้ำ',
    villageCode: DRY_VILLAGE,
  });
});

let houses = 0;
/** Registers a bed-bound Person, who is on every list of an event over their village. */
async function register(
  fullName: string,
  headers: Headers = UNIT_A,
  { villageCode = VILLAGE, ...over }: { villageCode?: string } & Record<string, unknown> = {},
): Promise<string> {
  houses += 1;
  const response = await registeringAnyway((body) => send(`${REGISTRY}/people`, headers, body), {
    fullName,
    sex: 'female',
    dateOfBirth: { precision: 'date', date: '1944-12-01' },
    dwelling: { houseNumber: String(houses), villageCode },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 3, carriedOutOn: '2026-12-13' },
    ...over,
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

/** Closes every open event, as closing will (#37). Test arrangement only: nothing closes one yet. */
const closeAll = () =>
  env.DB.prepare(
    "UPDATE flood_event SET closed_at = '2026-12-16T05:30:00.000Z', closed_by = 'test' WHERE closed_at IS NULL",
  ).run();

let eventId: string;
beforeEach(async () => {
  await closeAll();
  const response = await send(EVENTS, COORDINATOR, {
    name: 'น้ำท่วมสมมติ',
    startedAt: STARTED_AT,
    area: { subdistrictCodes: [], villageCodes: [VILLAGE] },
  });
  expect(response.status).toBe(201);
  eventId = ((await response.json()) as { eventId: string }).eventId;
});

interface Row {
  handle: string;
  fullName: string;
  evacuationStatus: { status: string; version: number } & Record<string, unknown>;
}

async function rowOf(fullName: string, headers: Headers = UNIT_A): Promise<Row> {
  const response = await read(`${EVENTS}/${eventId}/people`, headers);
  expect(response.status).toBe(200);
  const { people } = (await response.json()) as { people: Row[] };
  const row = people.find((person) => person.fullName === fullName);
  if (!row) throw new Error(`${fullName} is not on the list`);
  return row;
}
const statusOf = async (fullName: string, headers?: Headers) =>
  (await rowOf(fullName, headers)).evacuationStatus;

/** Records a status for this Person, at the version the list shows now unless another is given. */
async function record(
  fullName: string,
  status: Record<string, unknown>,
  {
    headers = UNIT_A,
    at = NOW,
    ...extra
  }: { headers?: Headers; at?: number } & AppDependencies = {},
) {
  const { handle, evacuationStatus } = await rowOf(fullName, headers);
  return send(
    `${EVENTS}/${eventId}/evacuation-status`,
    headers,
    { person: handle, seenVersion: evacuationStatus.version, ...status },
    { now: () => at, ...extra },
  );
}

describe('recording an Evacuation Status (Spec #2 stories 39, 43–45)', () => {
  it('shows on the list as the state, when it took effect and who recorded it', async () => {
    const fullName = 'นางสมมติ รออพยพ';
    await register(fullName);
    expect(await statusOf(fullName)).toEqual({
      status: 'not_contacted',
      version: 0,
      recorded: null,
    });

    const response = await record(fullName, { status: 'awaiting' });

    expect(response.status).toBe(201);
    expect(await statusOf(fullName)).toEqual({
      status: 'awaiting',
      version: 1,
      recorded: {
        // To the minute: nobody enters a second.
        effectiveAt: '2026-12-16T05:40:00.000Z',
        enteredAt: '2026-12-16T05:40:20.000Z',
        by: 'ผู้ใช้สมมติ status-unit-a',
        organization: { kind: 'unit', name: UNIT_A_NAME },
      },
    });
  });
});

async function codeOf(response: Response) {
  return ((await response.json()) as { error: { code: string } }).error.code;
}

describe('each status and what it needs (Spec #2 stories 39–42)', () => {
  it.each([
    ['awaiting evacuation', { status: 'awaiting' }, {}],
    [
      'evacuated to a recorded Evacuation Location',
      { status: 'evacuated', destination: { kind: 'location', locationId: TEMPLE } },
      { destination: { kind: 'location', name: 'วัดทดสอบน้ำ' } },
    ],
    [
      'evacuated elsewhere, with a note',
      { status: 'evacuated', destination: { kind: 'elsewhere', note: ' บ้านญาติที่อำเภออื่น ' } },
      { destination: { kind: 'elsewhere', note: 'บ้านญาติที่อำเภออื่น' } },
    ],
    [
      'staying in place because they refused to move',
      { status: 'staying_in_place', reason: 'refused_to_move' },
      { reason: 'refused_to_move' },
    ],
    [
      'staying in place because it was judged safe',
      { status: 'staying_in_place', reason: 'judged_safe' },
      { reason: 'judged_safe' },
    ],
    [
      'unreachable, with what was tried',
      { status: 'unreachable', note: 'โทร 2 ครั้ง' },
      { note: 'โทร 2 ครั้ง' },
    ],
    ['unreachable, with nothing more', { status: 'unreachable' }, { note: null }],
    ['not yet contacted', { status: 'not_contacted' }, {}],
  ])('records %s', async (label, status, details) => {
    const fullName = `นางสมมติ ${label}`;
    await register(fullName);

    expect((await record(fullName, status)).status).toBe(201);

    expect(await statusOf(fullName)).toEqual({
      status: status.status,
      ...details,
      version: 1,
      recorded: expect.objectContaining({ organization: { kind: 'unit', name: UNIT_A_NAME } }),
    });
  });

  describe('is refused', () => {
    const fullName = 'นายสมมติ รายละเอียดไม่ครบ';
    beforeAll(async () => {
      await register(fullName);
    });
    it.each([
      ['evacuated to nowhere', { status: 'evacuated' }],
      [
        'evacuated elsewhere without a note',
        { status: 'evacuated', destination: { kind: 'elsewhere', note: '  ' } },
      ],
      ['staying in place without a reason', { status: 'staying_in_place' }],
      [
        'staying in place for a reason not on the list',
        { status: 'staying_in_place', reason: 'อื่นๆ' },
      ],
      ['a status that is none of the five', { status: 'safe' }],
      ['a priority typed in beside it', { status: 'awaiting', priority: 'high' }],
    ])('as %s', async (_label, status) => {
      const response = await record(fullName, status);

      expect(response.status).toBe(400);
      expect(await codeOf(response)).toBe('VALIDATION_ERROR');
      expect(await statusOf(fullName)).toMatchObject({ version: 0 });
    });

    it('as evacuated to a place that is no Evacuation Location', async () => {
      const response = await record(fullName, {
        status: 'evacuated',
        destination: { kind: 'location', locationId: 'made-up' },
      });

      expect(response.status).toBe(422);
      expect(await codeOf(response)).toBe('EVACUATION_LOCATION_NOT_FOUND');
      expect(await statusOf(fullName)).toMatchObject({ version: 0 });
    });
  });

  it('offers the Evacuation Locations on the list, and "elsewhere" never adds one (GLOSSARY)', async () => {
    const fullName = 'นางสมมติ ไปบ้านญาติ';
    await register(fullName);
    const offered = async () =>
      (
        (await (await read(`${EVENTS}/${eventId}/people`, UNIT_A)).json()) as Record<
          string,
          unknown
        >
      ).evacuationLocations;
    const temple = [
      {
        locationId: TEMPLE,
        name: 'วัดทดสอบน้ำ',
        village: { villageNumber: 2, name: 'บ้านดอนแห้ง', subdistrictName: 'ทดสอบน้ำ' },
      },
    ];
    expect(await offered()).toEqual(temple);

    await record(fullName, {
      status: 'evacuated',
      destination: { kind: 'elsewhere', note: 'บ้านลูกสาว' },
    });

    expect(await offered()).toEqual(temple);
  });
});

describe('when a status took effect (Spec #2 stories 43, 44, 50, 51)', () => {
  it('may be earlier than now, and both times are kept', async () => {
    const fullName = 'นางสมมติ อพยพเมื่อเช้า';
    await register(fullName);

    const response = await record(fullName, {
      status: 'awaiting',
      effectiveAt: '2026-12-16T10:12:00.000+07:00',
    });

    expect(response.status).toBe(201);
    expect((await statusOf(fullName)).recorded).toMatchObject({
      effectiveAt: '2026-12-16T03:12:00.000Z',
      enteredAt: '2026-12-16T05:40:20.000Z',
    });
  });

  it.each([
    ['in the future', '2026-12-16T05:41:00.000Z', 'EFFECTIVE_IN_FUTURE'],
    ['before the event began', '2026-12-15T22:59:00.000Z', 'EFFECTIVE_BEFORE_START'],
  ])('is refused %s', async (_label, effectiveAt, code) => {
    const fullName = `นางสมมติ เวลาผิด ${code}`;
    await register(fullName);

    const response = await record(fullName, { status: 'awaiting', effectiveAt });

    expect(response.status).toBe(422);
    expect(await codeOf(response)).toBe(code);
    expect(await statusOf(fullName)).toMatchObject({ version: 0 });
  });

  it.each([
    ['this very minute', '2026-12-16T05:40:00.000Z'],
    ['the minute the event began', STARTED_AT],
  ])('is accepted as %s', async (label, effectiveAt) => {
    const fullName = `นางสมมติ เวลาพอดี ${label}`;
    await register(fullName);

    expect((await record(fullName, { status: 'awaiting', effectiveAt })).status).toBe(201);
  });

  it('decides which status is current: a late entry joins the history, and is told so', async () => {
    const fullName = 'นายสมมติ บันทึกย้อนหลัง';
    await register(fullName);
    const first = await record(
      fullName,
      { status: 'evacuated', destination: { kind: 'location', locationId: TEMPLE } },
      { at: NOW - minutes(10) },
    );
    expect(await first.json()).toMatchObject({
      becameCurrent: true,
      current: { status: 'evacuated', version: 1 },
    });

    const late = await record(fullName, {
      status: 'awaiting',
      effectiveAt: new Date(NOW - minutes(60)).toISOString(),
    });

    expect(late.status).toBe(201);
    const evacuated = {
      status: 'evacuated',
      destination: { kind: 'location', name: 'วัดทดสอบน้ำ' },
      // The history holds both, so the next update answers to two.
      version: 2,
      recorded: expect.objectContaining({ effectiveAt: '2026-12-16T05:30:00.000Z' }) as unknown,
    };
    expect(await late.json()).toEqual({ becameCurrent: false, current: evacuated });
    expect(await statusOf(fullName)).toEqual(evacuated);
  });

  it('is settled by the time of entry when two took effect together, even in the same minute', async () => {
    const fullName = 'นางสมมติ เลือกผิดแล้วแก้';
    await register(fullName);
    await record(fullName, { status: 'unreachable' });

    // Put right at once, twenty seconds later: "not yet contacted" again (story 51).
    const response = await record(
      fullName,
      { status: 'not_contacted', effectiveAt: '2026-12-16T05:40:00.000Z' },
      { at: NOW + 20_000 },
    );

    expect(await response.json()).toMatchObject({ becameCurrent: true });
    expect(await statusOf(fullName)).toMatchObject({
      status: 'not_contacted',
      version: 2,
      recorded: { enteredAt: '2026-12-16T05:40:40.000Z' },
    });
  });
});

describe('an update made on a status that has since changed (Spec #2 story 49; ADR-0013)', () => {
  it('is refused with the newer status, and nothing is recorded', async () => {
    const fullName = 'นางสมมติ บันทึกชนกัน';
    await register(fullName);
    const { handle } = await rowOf(fullName, DHO);
    await record(fullName, { status: 'unreachable', note: 'โทร 2 ครั้ง' });

    const response = await send(`${EVENTS}/${eventId}/evacuation-status`, DHO, {
      person: handle,
      seenVersion: 0,
      status: 'awaiting',
    });

    expect(response.status).toBe(409);
    const newer = await statusOf(fullName);
    expect(newer).toMatchObject({ status: 'unreachable', note: 'โทร 2 ครั้ง', version: 1 });
    expect(await response.json()).toEqual({
      error: {
        code: 'STATUS_CHANGED',
        message: expect.any(String) as string,
        details: { current: newer },
      },
    });

    // Seen now, the same choice is recorded.
    expect((await record(fullName, { status: 'awaiting' }, { headers: DHO })).status).toBe(201);
  });

  it('is refused when it claims to have seen more than there is', async () => {
    const fullName = 'นายสมมติ เวอร์ชันเกิน';
    await register(fullName);

    const response = await record(fullName, { status: 'awaiting', seenVersion: 7 });

    expect(response.status).toBe(409);
    expect(await statusOf(fullName)).toMatchObject({ version: 0 });
  });

  it('lets one of two made at once stand, and shows it to the other', async () => {
    const fullName = 'นางสมมติ บันทึกพร้อมกัน';
    await register(fullName);

    const both = await Promise.all([
      record(fullName, { status: 'awaiting' }),
      record(fullName, { status: 'unreachable' }, { headers: DHO }),
    ]);

    expect(both.map(({ status }) => status).sort()).toEqual([201, 409]);
    const current = await statusOf(fullName);
    expect(current.version).toBe(1);
    const refused = both.find(({ status }) => status === 409)!;
    expect(await refused.json()).toMatchObject({
      error: { code: 'STATUS_CHANGED', details: { current: { status: current.status } } },
    });
  });
});

describe('a save repeated because its answer was lost (Spec #2 story 48)', () => {
  const MINUTES_LATER: AppDependencies = { now: () => NOW + 4 * 60_000 };
  const repeat = (handle: string, headers: Headers, body: object) =>
    send(
      `${EVENTS}/${eventId}/evacuation-status`,
      headers,
      { person: handle, seenVersion: 0, ...body },
      MINUTES_LATER,
    );

  it.each([
    ['with no time given', { status: 'unreachable', note: 'โทร 2 ครั้ง' }],
    [
      'with its time given',
      {
        status: 'staying_in_place',
        reason: 'judged_safe',
        effectiveAt: '2026-12-16T03:00:00.000Z',
      },
    ],
  ])('is answered as the save it was, %s, and records nothing more', async (label, body) => {
    const fullName = `นางสมมติ คำตอบหาย ${label}`;
    await register(fullName);
    const { handle } = await rowOf(fullName);
    const first = await repeat(handle, UNIT_A, body);
    expect(first.status).toBe(201);

    const again = await repeat(handle, UNIT_A, body);

    expect(again.status).toBe(201);
    expect(await again.json()).toEqual(await first.json());
    expect(await statusOf(fullName)).toMatchObject({ version: 1 });
    const personId = await personIdOf(fullName);
    expect(
      (await audited('granted'))
        .filter(({ targetReference }) => targetReference === personId)
        .map(({ reason }) => reason ?? null)
        .sort(),
    ).toEqual(['ALREADY_RECORDED', null]);
  });

  it.each([
    ['of another choice', UNIT_A, { status: 'unreachable' }],
    ['of another time', UNIT_A, { status: 'awaiting', effectiveAt: '2026-12-16T03:00:00.000Z' }],
    ['by someone else', DHO, { status: 'awaiting' }],
  ])('is refused as any other when it is %s', async (label, headers, body) => {
    const fullName = `นายสมมติ ไม่ใช่ครั้งเดิม ${label}`;
    await register(fullName);
    const { handle } = await rowOf(fullName);
    expect((await recordFor(handle, UNIT_A)).status).toBe(201);
    const own = headers === UNIT_A ? handle : (await rowOf(fullName, headers)).handle;

    const response = await repeat(own, headers, body);

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('STATUS_CHANGED');
    expect(await statusOf(fullName)).toMatchObject({ status: 'awaiting', version: 1 });
  });

  it('still says which status is current when a colleague recorded one since', async () => {
    const fullName = 'นางสมมติ มีคนบันทึกต่อ';
    await register(fullName);
    const { handle } = await rowOf(fullName);
    const body = { status: 'awaiting', effectiveAt: '2026-12-16T03:00:00.000Z' };
    expect((await repeat(handle, UNIT_A, body)).status).toBe(201);
    expect((await record(fullName, { status: 'unreachable' }, { headers: DHO })).status).toBe(201);

    const again = await repeat(handle, UNIT_A, body);

    expect(again.status).toBe(201);
    expect(await again.json()).toMatchObject({
      becameCurrent: false,
      current: { status: 'unreachable', version: 2 },
    });
  });
});

/** Records "awaiting" for a Person by a handle from anywhere, never having seen a status. */
const recordFor = (handle: string, headers: Headers, extra: AppDependencies = {}) =>
  send(
    `${EVENTS}/${eventId}/evacuation-status`,
    headers,
    { person: handle, seenVersion: 0, status: 'awaiting' },
    extra,
  );

interface AuditEntry {
  outcome: string;
  reason?: string;
  targetReference?: string;
}
async function audited(outcome: string): Promise<AuditEntry[]> {
  const response = await send(`${BASE}/api/audit/search`, ADMIN, {
    filters: { moduleId: 'flood', action: 'evacuation-status.record', outcome },
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as { entries: AuditEntry[] }).entries;
}
const personIdOf = async (fullName: string) =>
  (await env.DB.prepare(
    'SELECT person_id AS personId FROM registry_person_identity_version WHERE full_name = ?',
  )
    .bind(fullName)
    .first<{ personId: string }>())!.personId;

describe('who may record it, and for whom (BEH-002, BEH-006; Spec #2 story 52)', () => {
  it("lets District Health Office Staff record for a unit's Person, as the office", async () => {
    const fullName = 'นางสมมติ อำเภอบันทึก';
    await register(fullName);

    expect((await record(fullName, { status: 'awaiting' }, { headers: DHO })).status).toBe(201);

    expect((await statusOf(fullName)).recorded).toMatchObject({
      by: 'ผู้ใช้สมมติ status-dho',
      organization: { kind: 'district_health_office' },
    });
  });

  it('lets them record for an Unassigned Person', async () => {
    const fullName = 'นายสมมติ ไม่มีหน่วยดูแล';
    await register(fullName, DHO, { responsibleUnit: { kind: 'unassigned' } });

    expect((await record(fullName, { status: 'awaiting' }, { headers: DHO })).status).toBe(201);

    expect(await statusOf(fullName, DHO)).toMatchObject({ status: 'awaiting' });
  });

  it("refuses another unit's Person as if there were none, and records the attempt", async () => {
    const fullName = 'นางสมมติ ของหน่วยบี';
    const handle = await register(fullName, UNIT_B);
    // A handle is bound to its session: another user's is nobody's.
    const borrowed = await recordFor(handle, UNIT_A);
    expect(borrowed.status).toBe(404);
    expect(await codeOf(borrowed)).toBe('PERSON_NOT_FOUND');

    // One given while the Person was the unit's own outlives a transfer, but not their scope.
    const own = await rowOf(fullName, UNIT_B);
    await env.DB.prepare(
      `INSERT INTO registry_care_responsibility_version (person_id, version,
         primary_service_unit_id, effective_from, recorded_at, recorded_by, source)
       VALUES (?, 2, ?, '2026-12-16T05:00:00.000Z', '2026-12-16T05:00:00.000Z', 'test', 'test')`,
    )
      .bind(await personIdOf(fullName), UNIT_A_ID)
      .run();
    const response = await recordFor(own.handle, UNIT_B);

    expect(response.status).toBe(404);
    expect(await codeOf(response)).toBe('PERSON_NOT_FOUND');
    expect(await audited('refused')).toContainEqual(
      expect.objectContaining({
        reason: 'PERSON_NOT_FOUND',
        targetReference: await personIdOf(fullName),
      }),
    );
    expect(await statusOf(fullName, UNIT_A)).toMatchObject({ version: 0 });
  });

  it('refuses a System Administrator, whose work is not with people', async () => {
    const fullName = 'นางสมมติ ผู้ดูแลระบบลอง';
    const response = await recordFor(await register(fullName), ADMIN);

    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe('FORBIDDEN');
  });

  it('refuses a Person who lives outside the area', async () => {
    const fullName = 'นางสมมติ บ้านไม่ท่วม';
    const handle = await register(fullName, UNIT_A, { villageCode: DRY_VILLAGE });

    const response = await recordFor(handle, UNIT_A);

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('PERSON_NOT_ON_LIST');
  });

  it.each([
    ['Deceased', { kind: 'vital', status: 'deceased' }],
    ['Moved Out', { kind: 'registration', status: 'moved_out' }],
    ['Registered in Error', { kind: 'registration', status: 'registered_in_error' }],
  ] as const)('refuses a Person %s since the list was read', async (label, change) => {
    const fullName = `นายสมมติ ออกจากรายชื่อ ${label}`;
    await register(fullName);
    const { handle } = await rowOf(fullName);
    await recordStatus(env.DB, fullName, change);

    const response = await recordFor(handle, UNIT_A);

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('PERSON_NOT_ON_LIST');
  });

  it('records for a Person who is there only by their Emergency Enrollment', async () => {
    const fullName = 'นางสมมติ พบในเหตุการณ์';
    const handle = await register(fullName);
    await recordStatus(env.DB, fullName, { kind: 'registration', status: 'inactive' });
    expect(await codeOf(await recordFor(handle, UNIT_A))).toBe('PERSON_NOT_ON_LIST');
    await recordEnrollment(env.DB, fullName, { from: '2026-12-16T01:00:00.000Z', eventId });

    expect((await recordFor(handle, UNIT_A)).status).toBe(201);
  });
});

describe('a status is saved whole or not at all (BEH-047, BEH-048; Spec #2 story 47)', () => {
  /** The example Module, listening for statuses: what the outbox delivers next. */
  async function delivered(): Promise<RecordedEvent[]> {
    const received: RecordedEvent[] = [];
    const listener = {
      ...exampleModule,
      eventSubscriptions: [
        {
          eventType: 'flood.evacuation-status-recorded',
          handle: async (event: RecordedEvent) => {
            received.push(event);
            return [];
          },
        },
      ],
    };
    const tick = createScheduledHandler({
      ...dependencies,
      modules: [...MODULES, listener],
      moduleStatuses: {
        read: async () => new Map<string, ModuleActivationStatus>([['example', 'activated']]),
      },
    });
    // Enough runs to pass every event the arrangement left waiting: one run takes 50.
    for (let run = 0; run < 10; run += 1) {
      await tick(createScheduledController(), env, createExecutionContext());
    }
    return received;
  }

  it('writes the record, its audit entry and its Domain Event together, with no health data in either', async () => {
    const fullName = 'นางสมมติ บันทึกครบ';
    await register(fullName);
    await delivered();

    await record(fullName, { status: 'unreachable', note: 'โทร 2 ครั้ง' });

    const personId = await personIdOf(fullName);
    const entries = (await audited('granted')).filter(
      (entry) => entry.targetReference === personId,
    );
    expect(entries).toHaveLength(1);
    expect(JSON.stringify(entries)).not.toMatch(/unreachable|โทร/);
    expect(await delivered()).toMatchObject([
      {
        eventType: 'flood.evacuation-status-recorded',
        aggregateId: `${eventId}:${personId}`,
        aggregateVersion: 1,
        payload: {},
      },
    ]);
  });

  it.each([
    [
      'cannot be reached',
      () => {
        throw new Error('unavailable');
      },
    ],
    [
      'fails as the change is written',
      (db: D1Database) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
    ],
  ])('keeps the old status when the Audit Log %s', async (label, statementFor) => {
    const fullName = `นายสมมติ บันทึกไม่ได้ ${label}`;
    await register(fullName);
    const { handle } = await rowOf(fullName);
    await delivered();

    const response = await recordFor(handle, UNIT_A, { auditSink: { statementFor } });

    expect(response.status).toBe(503);
    expect(await codeOf(response)).toBe('AUDIT_UNAVAILABLE');
    expect(await statusOf(fullName)).toMatchObject({ status: 'not_contacted', version: 0 });
    expect(await delivered()).toEqual([]);
  });
});

describe('a Person whose Data Disposition has started (BEH-016)', () => {
  it('gets no new status, and the list keeps the one there was', async () => {
    const fullName = 'นางสมมติ กำลังกำจัดข้อมูล';
    await register(fullName);
    expect((await record(fullName, { status: 'awaiting' })).status).toBe(201);
    const { handle } = await rowOf(fullName);
    await startDisposition(env.DB, fullName);

    const response = await send(`${EVENTS}/${eventId}/evacuation-status`, UNIT_A, {
      person: handle,
      seenVersion: 1,
      status: 'awaiting',
    });

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('DISPOSITION_STARTED');
    expect((await statusOf(fullName)).version).toBe(1);
  });
});

describe('an event that takes no more statuses', () => {
  it('is refused once it is closed', async () => {
    const fullName = 'นางสมมติ เหตุการณ์ปิดแล้ว';
    await register(fullName);
    const { handle } = await rowOf(fullName);
    await closeAll();

    const response = await recordFor(handle, UNIT_A);

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('EVENT_CLOSED');
  });

  it('is refused when it closes as the status is saved', async () => {
    const fullName = 'นายสมมติ ปิดพอดีกัน';
    await register(fullName);
    const { handle } = await rowOf(fullName);

    // Closes after every check has passed, and before the write.
    let closing: Promise<unknown> | undefined;
    const DB = new Proxy(env.DB, {
      get(db, name) {
        if (name !== 'batch') {
          const value = Reflect.get(db, name, db) as unknown;
          return typeof value === 'function' ? (value.bind(db) as unknown) : value;
        }
        return async (statements: D1PreparedStatement[]) => {
          closing ??= closeAll();
          await closing;
          return db.batch(statements);
        };
      },
    });
    const response = await send(
      `${EVENTS}/${eventId}/evacuation-status`,
      UNIT_A,
      { person: handle, seenVersion: 0, status: 'awaiting' },
      {},
      { ...env, DB },
    );

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('EVENT_CLOSED');
  });

  it('is not found when there is no such event', async () => {
    const handle = await register('นางสมมติ ไม่มีเหตุการณ์');

    const response = await send(`${EVENTS}/no-such-event/evacuation-status`, UNIT_A, {
      person: handle,
      seenVersion: 0,
      status: 'awaiting',
    });

    expect(response.status).toBe(404);
    expect(await codeOf(response)).toBe('EVENT_NOT_FOUND');
  });

  it.each(['not_activated', 'suspended'] as const)(
    'is refused while the Flood Module is %s (BEH-008)',
    async (status) => {
      const fullName = `นางสมมติ โมดูล ${status}`;
      await register(fullName);
      const { handle } = await rowOf(fullName);

      const response = await recordFor(handle, UNIT_A, {
        moduleStatuses: {
          read: async () =>
            new Map<string, ModuleActivationStatus>([
              ['registry', 'activated'],
              ['flood', status],
            ]),
        },
      });

      expect(response.status).toBe(403);
      expect(await codeOf(response)).toBe('MODULE_NOT_ACTIVATED');
    },
  );
});
