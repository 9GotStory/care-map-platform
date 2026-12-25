import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp, type AppDependencies } from './app';
import { MODULES } from './modules';
import { seedAccount } from './test/accounts';
import { recordEnrollment } from './test/flood';
import { mergeAway, named, recordMembership, registeringAnyway } from './test/registry';
import { withStatuses } from './test/modules';
import { overtakenBy } from './test/overtaken';

/**
 * Adjusting an open Flood Event's area, and correcting its name and start (#33; Spec #2 stories
 * 8–10), through the Worker HTTP API against Local D1. Synthetic Data only (ADR-0018): every
 * name, number and code is made up, in a synthetic district that is not Song (BEH-058).
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const EVENTS = `${BASE}/api/modules/flood/events`;
/** When every event here is declared, and when it is changed. */
const DECLARED_AT = '2026-12-15T03:00:00.000Z';
const CHANGED_AT = '2026-12-15T05:00:00.000Z';

type Headers = Record<string, string>;
const as = (subject: string): Headers => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': 's1',
});
const COORDINATOR = as('change-coordinator');
const OTHER_COORDINATOR = as('change-coordinator-2');
const DHO = as('change-dho');
const UNIT = as('change-unit');
const ADMIN = as('change-admin');
const UNIT_ID = 'SU-T33-A';

const at = (instant: string, extra: AppDependencies = {}): AppDependencies => ({
  ...withStatuses({ now: () => Date.parse(instant), modules: MODULES }, [
    ['registry', 'activated'],
    ['flood', 'activated'],
  ]),
  ...extra,
});

const read = (url: string, headers: Headers, extra: AppDependencies = {}) =>
  createApp(at(CHANGED_AT, extra)).request(url, { headers }, env);

function send(
  url: string,
  headers: Headers,
  body: unknown,
  { bindings = env, ...extra }: AppDependencies & { bindings?: Env } = {},
) {
  return createApp(at(CHANGED_AT, extra)).request(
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

/** The synthetic subdistricts, each with its villages by number. */
const PLACES = [
  { code: '990190', name: 'ทดสอบท่า', villages: ['บ้านท่าหนึ่ง', 'บ้านท่าสอง', 'บ้านท่าสาม'] },
  { code: '990191', name: 'ทดสอบโคก', villages: ['บ้านโคกหนึ่ง', 'บ้านโคกสอง'] },
] as const;
/** Two people on the list live here. */
const TWO = '99019001';
/** One on the list, and one who is in the registry but not on it. */
const ONE = '99019002';
/** Three on the list. */
const THREE = '99019003';
/** Nobody at all. */
const EMPTY = '99019101';
const OTHER_EMPTY = '99019102';

/** Registers a Person of the unit, living alone, who is on the list of any event over their village. */
async function register(fullName: string, houseNumber: string, villageCode: string) {
  const response = await registeringAnyway((body) => send(`${REGISTRY}/people`, UNIT, body), {
    ...named(fullName),
    sex: 'female',
    dateOfBirth: { precision: 'date', date: '1944-12-01' },
    dwelling: { houseNumber, villageCode },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 3, carriedOutOn: '2026-12-13' },
  });
  expect(response.status).toBe(201);
}

beforeAll(async () => {
  for (const [index, subject, roles, permissionSets] of [
    [1, 'change-coordinator', [{ role: 'district_health_office_staff' }], ['event_coordinator']],
    [2, 'change-coordinator-2', [{ role: 'district_health_office_staff' }], ['event_coordinator']],
    [3, 'change-dho', [{ role: 'district_health_office_staff' }], []],
    [4, 'change-unit', [{ role: 'service_unit_staff', serviceUnitId: UNIT_ID }], []],
    [5, 'change-admin', [{ role: 'system_administrator' }], ['audit_viewer']],
  ] as const) {
    await seedAccount(env.DB, {
      userId: `0b9f6a2e-0000-4000-8000-0000000033a${index}`,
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
  for (const { code, name, villages } of PLACES) {
    await masterData('/subdistricts', { code, name });
    for (const [index, village] of villages.entries()) {
      await masterData('/villages', {
        subdistrictCode: code,
        villageNumber: index + 1,
        name: village,
      });
    }
  }
  await masterData('/service-units', {
    serviceUnitId: UNIT_ID,
    name: 'หน่วยทดสอบ ท่า',
    kind: 'health_promoting_hospital',
  });
  await register('นางสมมติ ท่าหนึ่งก', '33/1', TWO);
  await register('นางสมมติ ท่าหนึ่งข', '33/2', TWO);
  await register('นางสมมติ ท่าสองก', '33/3', ONE);
  await register('นางสมมติ ท่าสองนอกรายชื่อ', '33/4', ONE);
  // In the registry still, but no longer Flood-Eligible, so on no list.
  await recordMembership(env.DB, 'นางสมมติ ท่าสองนอกรายชื่อ', {
    group: 'bed_bound',
    state: 'ended',
    effectiveFrom: '2026-12-14',
  });
  await register('นางสมมติ ท่าสามก', '33/5', THREE);
  await register('นางสมมติ ท่าสามข', '33/6', THREE);
  await register('นางสมมติ ท่าสามค', '33/7', THREE);
});

/** Closes every open event, as closing will (#37). Test arrangement only: nothing closes one yet. */
const closeAll = () =>
  env.DB.prepare('UPDATE flood_event SET closed_at = ?, closed_by = ? WHERE closed_at IS NULL')
    .bind(CHANGED_AT, 'test')
    .run();

beforeEach(async () => {
  await closeAll();
});

const areaOf = (...villageCodes: string[]) => ({ subdistrictCodes: [] as string[], villageCodes });

/** Declares a Flood Event over these villages, and returns its ID. */
async function declare(villageCodes: string[], name = 'น้ำท่วมสมมติ'): Promise<string> {
  const response = await send(
    EVENTS,
    COORDINATOR,
    { name, startedAt: '2026-12-14T23:00:00.000Z', area: areaOf(...villageCodes) },
    { now: () => Date.parse(DECLARED_AT) },
  );
  expect(response.status).toBe(201);
  return ((await response.json()) as { eventId: string }).eventId;
}

const adjust = (
  eventId: string,
  villageCodes: string[],
  version = 1,
  headers = COORDINATOR,
  extra: AppDependencies & { bindings?: Env } = {},
) => send(`${EVENTS}/${eventId}/area`, headers, { area: areaOf(...villageCodes), version }, extra);

/** Another name and an earlier start than the event was declared with. */
const CORRECTED = {
  name: 'น้ำท่วมสมมติ ที่แก้ชื่อแล้ว',
  startedAt: '2026-12-14T20:30:00.000Z',
  reason: 'พิมพ์ชื่อผิดตอนประกาศ (ข้อมูลสมมติ)',
  version: 0,
};
const correct = (
  eventId: string,
  over: Record<string, unknown> = {},
  headers = COORDINATOR,
  extra: AppDependencies & { bindings?: Env } = {},
) => send(`${EVENTS}/${eventId}/correction`, headers, { ...CORRECTED, ...over }, extra);

/** Who is on the event's list, and the area it says it is of. */
async function listOf(eventId: string, headers = DHO) {
  const response = await read(`${EVENTS}/${eventId}/people`, headers);
  expect(response.status).toBe(200);
  return (await response.json()) as {
    event: { name: string; area: string; startedAt: string };
    people: { handle: string; fullName: string; evacuationStatus: { status: string } }[];
  };
}
const namesOn = async (eventId: string, headers = DHO) =>
  (await listOf(eventId, headers)).people.map(({ fullName }) => fullName);

const preview = (eventId: string, villageCodes: string[], version = 1, headers = COORDINATOR) =>
  send(`${EVENTS}/${eventId}/area/preview`, headers, { area: areaOf(...villageCodes), version });

/** Saves an Evacuation Status for the Person of this name on the event's list. */
async function saveStatus(
  eventId: string,
  fullName: string,
  effectiveAt: string,
  extra: { bindings?: Env } = {},
) {
  const person = (await listOf(eventId)).people.find((row) => row.fullName === fullName)?.handle;
  const status = { person, seenVersion: 0, status: 'awaiting', effectiveAt };
  return send(`${EVENTS}/${eventId}/evacuation-status`, DHO, status, extra);
}
const recordStatus = async (eventId: string, fullName: string, effectiveAt = DECLARED_AT) =>
  expect((await saveStatus(eventId, fullName, effectiveAt)).status).toBe(201);

interface EventPage {
  name: string;
  area: string;
  startedAt: string;
  history: Record<string, unknown>[];
  coordination: Record<string, unknown> | null;
}
async function pageOf(eventId: string, headers = DHO, extra: AppDependencies = {}) {
  const response = await read(`${EVENTS}/${eventId}`, headers, extra);
  expect(response.status).toBe(200);
  return (await response.json()) as EventPage;
}

async function codeOf(response: Response) {
  return ((await response.json()) as { error: { code: string } }).error.code;
}

const openEvents = async (headers: Headers) =>
  ((await (await read(`${BASE}/api/open-events`, headers)).json()) as { entries: unknown[] })
    .entries;

describe("adjusting an open Flood Event's area", () => {
  it('puts the new area in force everywhere the event is shown, and brings its people in', async () => {
    const eventId = await declare([TWO]);
    expect(await namesOn(eventId)).toHaveLength(2);

    const response = await adjust(eventId, [TWO, ONE]);

    expect(response.status).toBe(200);
    const area = 'ต.ทดสอบท่า ม.1 บ้านท่าหนึ่ง, ม.2 บ้านท่าสอง';
    for (const headers of [COORDINATOR, DHO, UNIT]) {
      expect((await listOf(eventId, headers)).event.area).toBe(area);
      expect(await openEvents(headers)).toMatchObject([{ key: eventId, area }]);
    }
    expect(await namesOn(eventId, UNIT)).toEqual([
      'นางสมมติ ท่าหนึ่งก',
      'นางสมมติ ท่าหนึ่งข',
      'นางสมมติ ท่าสองก',
    ]);
  });
});

interface AuditEntry {
  action: string;
  outcome: string;
  reason?: string;
  targetReference?: string;
}
/** The Flood Module's Audit Log entries of this action, read through the Audit Viewer. */
async function audited(action: string): Promise<AuditEntry[]> {
  const response = await send(`${BASE}/api/audit/search`, ADMIN, {
    filters: { moduleId: 'flood', action },
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as { entries: AuditEntry[] }).entries;
}

const forbidden = async (action: string) =>
  (await audited(action)).filter(({ reason }) => reason === 'FORBIDDEN').length;

describe('narrowing an area', () => {
  it('takes people off the list and removes no Evacuation Status recorded for them', async () => {
    const eventId = await declare([TWO, ONE]);
    await recordStatus(eventId, 'นางสมมติ ท่าหนึ่งก');

    expect((await adjust(eventId, [ONE])).status).toBe(200);
    expect(await namesOn(eventId)).toEqual(['นางสมมติ ท่าสองก']);

    // Brought back in, they stand as they were recorded.
    expect((await adjust(eventId, [ONE, TWO], 2)).status).toBe(200);
    const statuses = (await listOf(eventId)).people.map(
      ({ fullName, evacuationStatus: { status } }) => [fullName, status],
    );
    expect(statuses).toContainEqual(['นางสมมติ ท่าหนึ่งก', 'awaiting']);
    expect(statuses).toContainEqual(['นางสมมติ ท่าหนึ่งข', 'not_contacted']);
  });
});

describe('two open events never share a village, after an adjustment either', () => {
  it('refuses an area over another open event, naming it, and takes a village it gave up', async () => {
    const other = await declare([ONE, THREE], 'น้ำท่วมข้างกัน');
    const eventId = await declare([TWO]);

    for (const answer of [await preview(eventId, [TWO, ONE]), await adjust(eventId, [TWO, ONE])]) {
      expect(answer.status).toBe(409);
      expect(await answer.json()).toMatchObject({
        error: { code: 'AREA_OVERLAPS', details: { events: ['น้ำท่วมข้างกัน'] } },
      });
    }
    expect((await adjust(other, [THREE])).status).toBe(200);
    expect((await adjust(eventId, [TWO, ONE])).status).toBe(200);
  });

  it('lets only one of two adjustments onto the same village stand', async () => {
    const [first, second] = [await declare([TWO], 'น้ำท่วมก'), await declare([THREE], 'น้ำท่วมข')];

    const answers = await Promise.all([adjust(first, [TWO, ONE]), adjust(second, [THREE, ONE])]);

    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    const lists = await Promise.all([namesOn(first), namesOn(second)]);
    expect(lists.flat().filter((name) => name === 'นางสมมติ ท่าสองก')).toHaveLength(1);
  });
});

describe('who may adjust an area, and what is recorded of it', () => {
  it.each([
    ['District Health Office Staff without the Event Coordinator permission', DHO],
    ['Service Unit Staff', UNIT],
    ['a System Administrator', ADMIN],
  ])('is refused to %s, and the attempt is recorded', async (_who, headers) => {
    const eventId = await declare([TWO]);
    const before = await forbidden('event.adjust-area');

    for (const answer of [
      await preview(eventId, [ONE], 1, headers),
      await adjust(eventId, [ONE], 1, headers),
    ]) {
      expect(answer.status).toBe(403);
      expect(await codeOf(answer)).toBe('FORBIDDEN');
    }

    expect((await pageOf(eventId)).history).toHaveLength(1);
    expect(await forbidden('event.adjust-area')).toBe(before + 2);
  });

  it('records the adjustment once, with the event and nothing of the area', async () => {
    const eventId = await declare([TWO]);
    expect((await adjust(eventId, [ONE])).status).toBe(200);

    const entries = (await audited('event.adjust-area')).filter(
      ({ targetReference }) => targetReference === eventId,
    );
    expect(entries).toMatchObject([{ outcome: 'granted' }]);
    expect(JSON.stringify(entries)).not.toContain(ONE);
  });

  it('changes nothing when the Audit Log cannot be written (BEH-047)', async () => {
    const eventId = await declare([TWO]);

    const answer = await adjust(eventId, [ONE], 1, COORDINATOR, {
      auditSink: {
        statementFor: (db) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
      },
    });

    expect(answer.status).toBe(503);
    expect(await codeOf(answer)).toBe('AUDIT_UNAVAILABLE');
    expect((await pageOf(eventId)).history).toHaveLength(1);
  });

  it.each([
    ['no place', { area: areaOf(), version: 1 }, 400, 'VALIDATION_ERROR'],
    ['no version', { area: areaOf(ONE) }, 400, 'VALIDATION_ERROR'],
    [
      'a village master data does not hold',
      { area: areaOf('99019099'), version: 1 },
      422,
      'PLACE_NOT_FOUND',
    ],
  ])('is refused with %s', async (_label, body, status, code) => {
    const eventId = await declare([TWO]);

    const answer = await send(`${EVENTS}/${eventId}/area`, COORDINATOR, body);

    expect(answer.status).toBe(status);
    expect(await codeOf(answer)).toBe(code);
  });
});

describe('an adjustment that is refused', () => {
  it('never overwrites a change made since the area was read', async () => {
    const eventId = await declare([TWO]);
    expect((await adjust(eventId, [TWO, ONE], 1, OTHER_COORDINATOR)).status).toBe(200);

    for (const answer of [await preview(eventId, [THREE]), await adjust(eventId, [THREE])]) {
      expect(answer.status).toBe(409);
      expect(await codeOf(answer)).toBe('AREA_CHANGED');
    }
    expect(await namesOn(eventId)).toHaveLength(3);
    expect((await adjust(eventId, [THREE], 2)).status).toBe(200);
  });

  it('adds nothing to the history when the villages are the same, however they are named', async () => {
    const eventId = await declare([TWO, ONE, THREE]);
    const whole = { area: { subdistrictCodes: ['990190'], villageCodes: [] }, version: 1 };

    for (const answer of [
      await preview(eventId, [THREE, TWO, ONE]),
      await adjust(eventId, [THREE, TWO, ONE]),
      await send(`${EVENTS}/${eventId}/area`, COORDINATOR, whole),
    ]) {
      expect(answer.status).toBe(422);
      expect(await codeOf(answer)).toBe('NOTHING_CHANGED');
    }
    expect((await pageOf(eventId)).history).toHaveLength(1);
  });
});

describe('an adjustment something else gets in before', () => {
  it.each([
    [
      'another adjustment',
      (eventId: string) => adjust(eventId, [TWO, THREE], 1, OTHER_COORDINATOR),
      'AREA_CHANGED',
    ],
    ['a declaration over the same village', () => declare([ONE], 'น้ำท่วมมาก่อน'), 'AREA_OVERLAPS'],
    ['the event being closed', closeAll, 'EVENT_CLOSED'],
  ])('is refused whole after %s, for what it is', async (_what, first, code) => {
    const eventId = await declare([TWO]);

    const answer = await adjust(eventId, [ONE], 1, COORDINATOR, {
      bindings: overtakenBy(() => first(eventId)),
    });

    expect(answer.status).toBe(409);
    expect(await answer.json()).toMatchObject({
      error: { code, ...(code === 'AREA_OVERLAPS' ? { details: { events: ['น้ำท่วมมาก่อน'] } } : {}) },
    });
    const { history } = await pageOf(eventId);
    expect(history.map(({ area }) => area)).not.toContain('ต.ทดสอบท่า ม.2 บ้านท่าสอง');
  });
});

describe('an adjustment of an event that is not open', () => {
  it('is refused once the event is closed, and for one that never was', async () => {
    const eventId = await declare([TWO]);
    await closeAll();

    for (const [id, status, code] of [
      [eventId, 409, 'EVENT_CLOSED'],
      ['no-such-event', 404, 'EVENT_NOT_FOUND'],
    ] as const) {
      for (const answer of [await preview(id, [ONE]), await adjust(id, [ONE])]) {
        expect(answer.status).toBe(status);
        expect(await codeOf(answer)).toBe(code);
      }
    }
    expect((await pageOf(eventId)).history).toHaveLength(1);
  });
});

describe('previewing an adjustment', () => {
  it('counts who would join the list and who would leave it, those awaiting evacuation apart', async () => {
    const eventId = await declare([TWO, ONE]);
    await recordStatus(eventId, 'นางสมมติ ท่าหนึ่งก');

    const response = await preview(eventId, [ONE, THREE]);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      area: 'ต.ทดสอบท่า ม.2 บ้านท่าสอง, ม.3 บ้านท่าสาม',
      joining: 3,
      leaving: 2,
      leavingAwaiting: 1,
    });
    // Only looked at: nothing has moved.
    expect(await namesOn(eventId)).toHaveLength(3);
  });

  it('counts someone who is there only by their Emergency Enrollment in this event', async () => {
    const fullName = 'นางสมมติ โคกฉุกเฉิน';
    await register(fullName, '45/1', OTHER_EMPTY);
    await recordMembership(env.DB, fullName, {
      group: 'bed_bound',
      state: 'ended',
      effectiveFrom: '2026-12-14',
    });
    const eventId = await declare([TWO, OTHER_EMPTY]);
    const leaving = async () =>
      ((await (await preview(eventId, [TWO])).json()) as { leaving: number }).leaving;
    expect(await leaving()).toBe(0);

    await recordEnrollment(env.DB, fullName, { from: DECLARED_AT, eventId });

    expect(await leaving()).toBe(1);
  });

  it('counts a merged Person once, as awaiting by a status recorded before the merge', async () => {
    await register('นางสมมติ โคกซ้ำ', '44/1', EMPTY);
    await register('นางสมมติ โคกจริง', '44/2', EMPTY);
    const eventId = await declare([TWO, EMPTY]);
    await recordStatus(eventId, 'นางสมมติ โคกซ้ำ');
    await mergeAway(env.DB, 'person', 'นางสมมติ โคกซ้ำ', 'นางสมมติ โคกจริง');

    expect(await (await preview(eventId, [TWO])).json()).toMatchObject({
      leaving: 1,
      leavingAwaiting: 1,
    });
    expect((await adjust(eventId, [TWO])).status).toBe(200);
    expect((await adjust(eventId, [TWO, EMPTY], 2)).status).toBe(200);
    const back = (await listOf(eventId)).people.find((row) => row.fullName === 'นางสมมติ โคกจริง');
    expect(back?.evacuationStatus.status).toBe('awaiting');
  });
});

describe('what a change is made from', () => {
  it('is given to an Event Coordinator while the event is open, and to nobody else', async () => {
    const eventId = await declare([TWO]);
    expect((await adjust(eventId, [ONE, TWO])).status).toBe(200);

    expect((await pageOf(eventId, COORDINATOR)).coordination).toEqual({
      areaVersion: 2,
      correctionVersion: 0,
      villageCodes: [TWO, ONE],
      subdistricts: [
        {
          code: '990190',
          name: 'ทดสอบท่า',
          villages: [
            { code: TWO, villageNumber: 1, name: 'บ้านท่าหนึ่ง' },
            { code: ONE, villageNumber: 2, name: 'บ้านท่าสอง' },
            { code: THREE, villageNumber: 3, name: 'บ้านท่าสาม' },
          ],
        },
        {
          code: '990191',
          name: 'ทดสอบโคก',
          villages: [
            { code: EMPTY, villageNumber: 1, name: 'บ้านโคกหนึ่ง' },
            { code: OTHER_EMPTY, villageNumber: 2, name: 'บ้านโคกสอง' },
          ],
        },
      ],
    });
    for (const headers of [DHO, UNIT]) {
      expect((await pageOf(eventId, headers)).coordination).toBeNull();
    }
    await closeAll();
    expect((await pageOf(eventId, COORDINATOR)).coordination).toBeNull();
  });
});

describe("a Flood Event's history", () => {
  /** An event declared over one village, whose area was then moved by another coordinator. */
  async function moved() {
    const eventId = await declare([TWO]);
    await recordStatus(eventId, 'นางสมมติ ท่าหนึ่งก');
    expect((await adjust(eventId, [ONE], 1, OTHER_COORDINATOR)).status).toBe(200);
    return eventId;
  }
  const NOW_IN_FORCE = {
    kind: 'area',
    area: 'ต.ทดสอบท่า ม.2 บ้านท่าสอง',
    changedAt: CHANGED_AT,
    changedBy: 'ผู้ใช้สมมติ change-coordinator-2',
  };
  const DECLARED = {
    kind: 'declared',
    area: 'ต.ทดสอบท่า ม.1 บ้านท่าหนึ่ง',
    changedAt: DECLARED_AT,
    changedBy: 'ผู้ใช้สมมติ change-coordinator',
  };

  it('keeps every area, the latest first, with who changed it, when, and how many it moved', async () => {
    const eventId = await moved();

    for (const headers of [COORDINATOR, DHO]) {
      expect((await pageOf(eventId, headers)).history).toEqual([
        { ...NOW_IN_FORCE, moved: { joining: 1, leaving: 2, leavingAwaiting: 1 } },
        { ...DECLARED, moved: null },
      ]);
    }
  });

  it('tells a unit the same without the counts, which are of people it may not see', async () => {
    const eventId = await moved();

    expect((await pageOf(eventId, UNIT)).history).toEqual([
      { ...NOW_IN_FORCE, moved: null },
      { ...DECLARED, moved: null },
    ]);
  });
});

describe("correcting an open event's name or start", () => {
  it('puts the corrected name and start everywhere the event is shown', async () => {
    const eventId = await declare([TWO]);

    const response = await correct(eventId);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ eventId, changedAt: CHANGED_AT });
    const { name, startedAt } = CORRECTED;
    for (const headers of [COORDINATOR, DHO, UNIT]) {
      expect(await pageOf(eventId, headers)).toMatchObject({ name, startedAt });
      expect((await listOf(eventId, headers)).event).toMatchObject({ name, startedAt });
      expect(await openEvents(headers)).toMatchObject([{ key: eventId, name }]);
    }
  });

  it('keeps what it was called before, who corrected it, when and why, beside every area, for every reader', async () => {
    const eventId = await declare([TWO]);
    expect((await adjust(eventId, [ONE])).status).toBe(200);
    const later = { now: () => Date.parse('2026-12-15T06:00:00.000Z') };
    expect((await correct(eventId, {}, OTHER_COORDINATOR, later)).status).toBe(200);
    const nameOnly = { name: 'น้ำท่วมสมมติ ครั้งที่สอง', reason: 'ตั้งชื่อใหม่', version: 1 };
    const last = { now: () => Date.parse('2026-12-15T07:00:00.000Z') };
    expect((await correct(eventId, nameOnly, COORDINATOR, last)).status).toBe(200);

    for (const headers of [DHO, UNIT]) {
      const { history } = await pageOf(eventId, headers);
      expect(history.slice(0, 2)).toEqual([
        {
          kind: 'correction',
          name: { before: CORRECTED.name, after: nameOnly.name },
          startedAt: null,
          reason: nameOnly.reason,
          changedAt: '2026-12-15T07:00:00.000Z',
          changedBy: 'ผู้ใช้สมมติ change-coordinator',
        },
        {
          kind: 'correction',
          name: { before: 'น้ำท่วมสมมติ', after: CORRECTED.name },
          startedAt: { before: '2026-12-14T23:00:00.000Z', after: CORRECTED.startedAt },
          reason: CORRECTED.reason,
          changedAt: '2026-12-15T06:00:00.000Z',
          changedBy: 'ผู้ใช้สมมติ change-coordinator-2',
        },
      ]);
      expect(history.slice(2).map(({ kind }) => kind)).toEqual(['area', 'declared']);
    }
    expect((await pageOf(eventId, COORDINATOR)).coordination).toMatchObject({
      correctionVersion: 2,
    });
  });

  it.each([
    [
      'the same name and start',
      { name: 'น้ำท่วมสมมติ', startedAt: '2026-12-14T23:00:30.000Z' },
      422,
      'NOTHING_CHANGED',
    ],
    [
      'a start after it was declared',
      { startedAt: '2026-12-15T03:01:00.000Z' },
      422,
      'START_AFTER_DECLARED',
    ],
    [
      'a start later than now',
      { startedAt: '2026-12-15T05:01:00.000Z' },
      422,
      'START_AFTER_DECLARED',
    ],
    ['no reason', { reason: '  ' }, 400, 'VALIDATION_ERROR'],
    ['no name', { name: ' ' }, 400, 'VALIDATION_ERROR'],
    ['another count of corrections than there are', { version: 1 }, 409, 'CHANGED_MEANWHILE'],
  ])('is refused with %s', async (_label, over, status, code) => {
    const eventId = await declare([TWO]);

    const answer = await correct(eventId, over);

    expect(answer.status).toBe(status);
    expect(await codeOf(answer)).toBe(code);
    expect(await pageOf(eventId)).toMatchObject({
      name: 'น้ำท่วมสมมติ',
      startedAt: '2026-12-14T23:00:00.000Z',
      history: [{ kind: 'declared' }],
    });
  });

  it('never starts after a status recorded in it, and says from when that status is', async () => {
    const eventId = await declare([TWO]);
    await recordStatus(eventId, 'นางสมมติ ท่าหนึ่งก', '2026-12-15T01:00:00.000Z');

    const answer = await correct(eventId, { startedAt: '2026-12-15T01:01:00.000Z' });

    expect(answer.status).toBe(422);
    const { error } = (await answer.json()) as { error: { code: string; details: unknown } };
    expect(error.code).toBe('START_AFTER_STATUS');
    // The time and nothing else: never whose status it is.
    expect(error.details).toEqual({ earliestStatusAt: '2026-12-15T01:00:00.000Z' });
    // From the same minute on it may start.
    expect((await correct(eventId, { startedAt: '2026-12-15T01:00:00.000Z' })).status).toBe(200);
  });

  it('is refused once the event is closed, and for one that never was', async () => {
    const eventId = await declare([TWO]);
    await closeAll();

    const closed = await correct(eventId);
    expect([closed.status, await codeOf(closed)]).toEqual([409, 'EVENT_CLOSED']);
    const unknown = await correct('no-such-event');
    expect([unknown.status, await codeOf(unknown)]).toEqual([404, 'EVENT_NOT_FOUND']);
  });

  it.each([
    [
      'another correction',
      (eventId: string) => correct(eventId, { name: 'น้ำท่วมอีกชื่อ' }, OTHER_COORDINATOR),
      'CHANGED_MEANWHILE',
    ],
    [
      'a status from before the new start',
      (eventId: string) => recordStatus(eventId, 'นางสมมติ ท่าหนึ่งก', '2026-12-14T23:30:00.000Z'),
      'START_AFTER_STATUS',
    ],
    ['the event being closed', closeAll, 'EVENT_CLOSED'],
  ])('is refused whole after %s gets in before it', async (_what, first, code) => {
    const eventId = await declare([TWO]);
    const later = { startedAt: '2026-12-15T00:00:00.000Z' };

    const answer = await correct(eventId, later, COORDINATOR, {
      bindings: overtakenBy(() => first(eventId)),
    });

    expect(answer.status).toBe(409);
    expect(await answer.json()).toMatchObject({
      error: {
        code,
        ...(code === 'START_AFTER_STATUS'
          ? { details: { earliestStatusAt: '2026-12-14T23:30:00.000Z' } }
          : {}),
      },
    });
    expect((await pageOf(eventId)).name).not.toBe(CORRECTED.name);
  });

  it('refuses a status that would come before a start corrected as it was being saved', async () => {
    const eventId = await declare([TWO]);
    const corrected = () => correct(eventId, { startedAt: '2026-12-15T00:00:00.000Z' });

    const answer = await saveStatus(eventId, 'นางสมมติ ท่าหนึ่งก', '2026-12-14T23:30:00.000Z', {
      bindings: overtakenBy(corrected),
    });

    expect(answer.status).toBe(409);
    expect(await codeOf(answer)).toBe('EFFECTIVE_BEFORE_START');
  });

  it.each([
    ['District Health Office Staff without the Event Coordinator permission', DHO],
    ['Service Unit Staff', UNIT],
    ['a System Administrator', ADMIN],
  ])('is refused to %s, and the attempt is recorded', async (_who, headers) => {
    const eventId = await declare([TWO]);
    const before = await forbidden('event.correct');

    const answer = await correct(eventId, {}, headers);

    expect(answer.status).toBe(403);
    expect(await codeOf(answer)).toBe('FORBIDDEN');
    expect((await pageOf(eventId)).history).toHaveLength(1);
    expect(await forbidden('event.correct')).toBe(before + 1);
  });

  it('is recorded once, by reference: neither the name nor the reason is in the Audit Log', async () => {
    const eventId = await declare([TWO]);
    expect((await correct(eventId)).status).toBe(200);

    const entries = (await audited('event.correct')).filter(
      ({ targetReference }) => targetReference === eventId,
    );
    expect(entries).toMatchObject([{ outcome: 'granted' }]);
    expect(JSON.stringify(entries)).not.toContain(CORRECTED.name);
    expect(JSON.stringify(entries)).not.toContain(CORRECTED.reason);
  });

  it('changes nothing when the Audit Log cannot be written (BEH-047)', async () => {
    const eventId = await declare([TWO]);

    const answer = await correct(eventId, {}, COORDINATOR, {
      auditSink: {
        statementFor: (db) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
      },
    });

    expect(answer.status).toBe(503);
    expect(await codeOf(answer)).toBe('AUDIT_UNAVAILABLE');
    expect(await pageOf(eventId)).toMatchObject({
      name: 'น้ำท่วมสมมติ',
      history: [{ kind: 'declared' }],
    });
  });

  it('is never rewritten or removed', async () => {
    const eventId = await declare([TWO]);
    expect((await correct(eventId)).status).toBe(200);

    for (const statement of [
      "UPDATE flood_event_correction SET reason = 'x' WHERE event_id = ?",
      'DELETE FROM flood_event_correction WHERE event_id = ?',
    ]) {
      await expect(env.DB.prepare(statement).bind(eventId).run()).rejects.toThrow(/append-only/);
    }
  });
});

describe('while the Flood Module is suspended (BEH-008)', () => {
  it('shows and changes nothing of an event', async () => {
    const eventId = await declare([TWO]);
    const off = withStatuses({ modules: MODULES }, [
      ['registry', 'activated'],
      ['flood', 'suspended'],
    ]);

    for (const answer of [
      await read(`${EVENTS}/${eventId}`, COORDINATOR, off),
      await adjust(eventId, [ONE], 1, COORDINATOR, off),
      await correct(eventId, {}, COORDINATOR, off),
    ]) {
      expect(answer.status).toBe(403);
      expect(await codeOf(answer)).toBe('MODULE_NOT_ACTIVATED');
    }
    expect((await pageOf(eventId)).history).toHaveLength(1);
  });
});
