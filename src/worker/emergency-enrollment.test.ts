import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ModuleActivationStatus } from '@shared/schemas/modules';
import type { PossibleDuplicates } from '@shared/schemas/person';
import { createApp, type AppDependencies } from './app';
import { MODULES } from './modules';
import { seedAccount } from './test/accounts';
import { recordEnrollment } from './test/flood';
import { overtakenBy } from './test/overtaken';
import {
  mergeAway,
  named,
  recordedIdOf,
  recordMembership,
  recordResponsibleUnit,
  recordStatus,
  registeringAnyway,
  startDisposition,
} from './test/registry';
import { recordedStatuses } from './test/modules';

/**
 * Emergency Enrollment (#34; Spec #2 stories 67–73), through the Worker HTTP API against
 * Local D1. Synthetic Data only (ADR-0018): every name, number and code is made up, in a
 * synthetic district that is not Song (BEH-058).
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const EVENTS = `${BASE}/api/modules/flood/events`;
/** 10:00 on 17 December 2026 in Thailand. */
const NOW = Date.parse('2026-12-17T03:00:00.000Z');

const as = (subject: string) => ({ 'X-Test-Identity': `test|${subject}`, 'X-Test-Session': 's1' });
const COORDINATOR = as('found-coordinator');
const DHO = as('found-dho');
const UNIT_A = as('found-unit-a');
const UNIT_B = as('found-unit-b');
const ADMIN = as('found-admin');
/** Service Unit Staff of unit A and District Health Office Staff at once, but no Event Coordinator. */
const BOTH = as('found-both');

const UNIT_A_ID = 'SU-T34-A';
const UNIT_B_ID = 'SU-T34-B';
const UNIT_A_NAME = 'รพ.สต.ทดสอบพบเอ';

const SUBDISTRICT = '990134';
const VILLAGE = '99013401';
/** In no event's area. */
const DRY_VILLAGE = '99013402';

const statuses = (flood: ModuleActivationStatus): AppDependencies['moduleStatuses'] =>
  recordedStatuses(MODULES, [
    ['registry', 'activated'],
    ['flood', flood],
  ]);
const dependencies: AppDependencies = {
  now: () => NOW,
  modules: MODULES,
  moduleStatuses: statuses('activated'),
};

type Headers = Record<string, string>;

const read = (url: string, headers: Headers) =>
  createApp(dependencies).request(url, { headers }, env);

function send(
  url: string,
  headers: Headers,
  body: unknown,
  extra: AppDependencies = {},
  bindings: Env = env,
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
    [1, 'found-coordinator', [{ role: 'district_health_office_staff' }], ['event_coordinator']],
    [2, 'found-dho', [{ role: 'district_health_office_staff' }], []],
    [3, 'found-unit-a', [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }], []],
    [4, 'found-unit-b', [{ role: 'service_unit_staff', serviceUnitId: UNIT_B_ID }], []],
    [5, 'found-admin', [{ role: 'system_administrator' }], ['audit_viewer']],
    [
      6,
      'found-both',
      [
        { role: 'service_unit_staff', serviceUnitId: UNIT_A_ID },
        { role: 'district_health_office_staff' },
      ],
      [],
    ],
  ] as const) {
    await seedAccount(env.DB, {
      userId: `0b9f6a2e-0000-4000-8000-0000000034a${index}`,
      displayName: `ผู้ใช้สมมติ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [...roles],
      permissionSets: [...permissionSets],
    });
  }
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ทดสอบพบ' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านพบหนึ่ง' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 2, name: 'บ้านดอนพบ' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_A_ID, name: UNIT_A_NAME, kind: 'health_promoting_hospital' },
    ],
    [
      '/service-units',
      { serviceUnitId: UNIT_B_ID, name: 'รพ.สต.ทดสอบพบบี', kind: 'health_promoting_hospital' },
    ],
  ] as const) {
    expect((await send(`${REGISTRY}/master-data${path}`, ADMIN, body)).status).toBe(201);
  }
});

let houses = 0;
/** Registers a bed-bound Person, who is on every list of an event over their village. */
async function register(
  fullName: string,
  { headers = UNIT_A, villageCode = VILLAGE }: { headers?: Headers; villageCode?: string } = {},
): Promise<string> {
  houses += 1;
  const response = await registeringAnyway((body) => send(`${REGISTRY}/people`, headers, body), {
    ...named(fullName),
    sex: 'female',
    dateOfBirth: { precision: 'date', date: '1944-12-01' },
    dwelling: { houseNumber: String(houses), villageCode },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 3, carriedOutOn: '2026-12-13' },
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

/** The same Person, whom nothing puts on the list any more: Active, in the area, in no Vulnerability Group. */
async function registerOffList(
  fullName: string,
  options?: Parameters<typeof register>[1],
): Promise<string> {
  const handle = await register(fullName, options);
  await recordMembership(env.DB, fullName, {
    group: 'bed_bound',
    state: 'ended',
    effectiveFrom: '2026-12-14',
  });
  return handle;
}

/** Closes every open event, as closing will (#37). Test arrangement only: nothing closes one yet. */
const closeAll = () =>
  env.DB.prepare(
    "UPDATE flood_event SET closed_at = '2026-12-17T02:30:00.000Z', closed_by = 'test' WHERE closed_at IS NULL",
  ).run();

let eventId: string;
/** Declares a Flood Event over the one village, in place of any that is open. */
async function declare() {
  await closeAll();
  const response = await send(EVENTS, COORDINATOR, {
    name: 'น้ำท่วมสมมติ',
    startedAt: '2026-12-16T23:00:00.000Z',
    area: { subdistrictCodes: [], villageCodes: [VILLAGE] },
  });
  expect(response.status).toBe(201);
  eventId = ((await response.json()) as { eventId: string }).eventId;
}
beforeEach(declare);

interface Row {
  handle: string;
  fullName: string;
  enrollment: string;
}

async function rowsOf(fullName: string, headers: Headers = UNIT_A): Promise<Row[]> {
  const response = await read(`${EVENTS}/${eventId}/people`, headers);
  expect(response.status).toBe(200);
  const { people } = (await response.json()) as { people: Row[] };
  return people.filter((person) => person.fullName === fullName);
}

/** Enrols a Person already registered, by their handle. */
const enrol = (
  person: string,
  headers: Headers = UNIT_A,
  extra?: AppDependencies,
  bindings?: Env,
) => send(`${EVENTS}/${eventId}/emergency-enrollments`, headers, { person }, extra, bindings);

/** What a refused request answers: its status and code. */
async function refusalOf(response: Response) {
  const { error } = (await response.json()) as { error: { code: string } };
  return { status: response.status, code: error.code };
}

interface Entry {
  action: string;
  outcome: string;
  reason: string | null;
  targetReference: string | null;
}

/** Flood's Audit Log entries naming this reference, newest first, read through the Audit Viewer. */
async function entriesOf(targetReference: string): Promise<Entry[]> {
  const response = await send(`${BASE}/api/audit/search`, ADMIN, {
    filters: { moduleId: 'flood', targetReference },
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as { entries: Entry[] }).entries;
}
const entriesAbout = async (fullName: string) =>
  entriesOf(await recordedIdOf(env.DB, 'person', fullName));

const ENROL = 'emergency-enrollment.record';

/** The minimum a Person found during an event is registered with: no ADL Assessment, no number. */
const found = (fullName: string, more: object = {}) => ({
  ...named(fullName),
  sex: 'female',
  dateOfBirth: { precision: 'unknown' },
  dwelling: { houseNumber: '34', villageCode: VILLAGE },
  nationalId: { answer: 'reason', reason: 'not_yet_known' },
  ...more,
});
/** Registers someone found during the event, and enrols them. */
const find = (person: object, headers: Headers = UNIT_A, extra?: AppDependencies, bindings?: Env) =>
  send(`${EVENTS}/${eventId}/found-people`, headers, person, extra, bindings);

describe('enrolling a Person already in the registry (Spec #2 stories 67, 72)', () => {
  it('puts someone who was not on the list on it, with what is missing said as missing', async () => {
    const fullName = 'นางสมมติ ไม่อยู่ในรายชื่อ';
    const handle = await registerOffList(fullName);
    expect(await rowsOf(fullName)).toEqual([]);

    expect((await enrol(handle)).status).toBe(201);

    expect(await rowsOf(fullName)).toMatchObject([
      {
        enrollment: 'emergency',
        dwellingAssessment: 'not_assessed',
        priority: { state: 'not_calculable' },
        evacuationStatus: { status: 'not_contacted' },
      },
    ]);
  });

  it('refuses a Person another unit took over as it does one who never existed, and records who was asked for', async () => {
    const fullName = 'นายสมมติ ย้ายหน่วยแล้ว';
    const handle = await registerOffList(fullName);
    await recordResponsibleUnit(env.DB, await recordedIdOf(env.DB, 'person', fullName), UNIT_B_ID);

    for (const person of [handle, 'made-up']) {
      expect(await refusalOf(await enrol(person))).toEqual({
        status: 404,
        code: 'PERSON_NOT_FOUND',
      });
    }

    expect(await rowsOf(fullName, COORDINATOR)).toEqual([]);
    expect(await entriesAbout(fullName)).toMatchObject([
      { action: ENROL, outcome: 'refused', reason: 'PERSON_NOT_FOUND' },
    ]);
  });

  it('refuses someone already on the list, and adds nothing', async () => {
    const fullName = 'นางสมมติ อยู่ในรายชื่อแล้ว';
    const handle = await register(fullName);

    expect(await refusalOf(await enrol(handle))).toEqual({ status: 409, code: 'ALREADY_ON_LIST' });

    expect(await rowsOf(fullName)).toMatchObject([{ enrollment: 'not_enrolled' }]);
  });

  // What the Audit Log holds never says which of the two it was (BEH-050).
  it.each([
    ['Deceased', { kind: 'vital', status: 'deceased' }, 'PERSON_DECEASED'],
    [
      'Registered in Error',
      { kind: 'registration', status: 'registered_in_error' },
      'REGISTERED_IN_ERROR',
    ],
  ] as const)('refuses someone %s: there is nobody to evacuate', async (label, change, code) => {
    const fullName = `นายสมมติ ไม่เหลือใคร ${label}`;
    const handle = await register(fullName);
    await recordStatus(env.DB, fullName, change);

    expect(await refusalOf(await enrol(handle))).toEqual({ status: 409, code });

    expect(await entriesAbout(fullName)).toMatchObject([
      { action: ENROL, outcome: 'refused', reason: 'NOT_ENROLLABLE' },
    ]);
  });

  // Product Owner, 2026-12-17 (#34): the list holds only whoever lives in the area, so nobody is
  // recorded as added and then missing from it.
  it('refuses someone whose Primary Residence is outside the area', async () => {
    const fullName = 'นางสมมติ บ้านนอกพื้นที่';
    const handle = await registerOffList(fullName, { villageCode: DRY_VILLAGE });

    expect(await refusalOf(await enrol(handle))).toEqual({ status: 409, code: 'OUTSIDE_AREA' });
  });

  it('refuses someone with no Primary Residence as that, and never as living elsewhere', async () => {
    const fullName = 'นางสมมติ ไม่มีที่อยู่แล้ว';
    const handle = await register(fullName);
    for (const [path, body] of [
      ['moved-out', { movedOutOn: '2026-12-17', reason: 'ไปอยู่กับลูกต่างอำเภอ' }],
      ['moved-out/residence', {}],
    ] as const) {
      const response = await send(`${REGISTRY}/people/${handle}/${path}`, UNIT_A, body);
      expect(response.status).toBe(201);
    }

    expect(await refusalOf(await enrol(handle))).toEqual({
      status: 409,
      code: 'NO_PRIMARY_RESIDENCE',
    });
  });

  const earlier = '2026-12-10T01:00:00.000Z';
  // Product Owner, 2026-12-17 (#34): an Emergency Enrollment stands beside any other.
  it.each([
    ['under ordinary Flood enrollment', 'inactive', false],
    ['still enrolled from an earlier event', 'moved_out', true],
  ] as const)(
    'admits someone no longer Active who is %s, for only this event keeps them on its list',
    async (label, status, fromAnEvent) => {
      const fullName = `นางสมมติ ${label}`;
      const handle = await register(fullName);
      await recordStatus(env.DB, fullName, { kind: 'registration', status });
      await recordEnrollment(env.DB, fullName, {
        from: earlier,
        eventId: fromAnEvent ? eventId : undefined,
      });
      if (fromAnEvent) await declare();
      expect(await rowsOf(fullName)).toEqual([]);

      expect((await enrol(handle)).status).toBe(201);

      expect(await rowsOf(fullName)).toMatchObject([{ enrollment: 'emergency' }]);
    },
  );

  it('enrols once when two ask at the same moment', async () => {
    const fullName = 'นายสมมติ เพิ่มพร้อมกัน';
    const handle = await registerOffList(fullName);

    const second = await enrol(
      handle,
      UNIT_A,
      {},
      overtakenBy(() => enrol(handle)),
    );

    expect(await refusalOf(second)).toEqual({ status: 409, code: 'ALREADY_ON_LIST' });
    expect(await rowsOf(fullName)).toHaveLength(1);
  });

  it('enrols the Person a merged-away record leads to, under the ID that stands (BEH-018)', async () => {
    const mergedAway = await registerOffList('นางสมมติ รวมแล้ว');
    await registerOffList('นางสมมติ รวมเหลือ');
    await mergeAway(env.DB, 'person', 'นางสมมติ รวมแล้ว', 'นางสมมติ รวมเหลือ');

    expect((await enrol(mergedAway)).status).toBe(201);

    expect(await entriesAbout('นางสมมติ รวมเหลือ')).toMatchObject([
      { action: ENROL, outcome: 'granted' },
    ]);
  });
});

describe('an event that takes nobody more', () => {
  it('registers nobody once it is closed', async () => {
    const fullName = 'นางสมมติ พบหลังปิด';
    await closeAll();

    expect(await refusalOf(await find(found(fullName)))).toEqual({
      status: 409,
      code: 'EVENT_CLOSED',
    });
    expect(await registered(fullName)).toBe(0);
  });

  it('is refused once it is closed', async () => {
    const handle = await registerOffList('นางสมมติ ปิดเหตุการณ์แล้ว');
    await closeAll();

    expect(await refusalOf(await enrol(handle))).toEqual({ status: 409, code: 'EVENT_CLOSED' });
  });

  it('is refused once the Data Disposition of the Person started, also as it is saved (BEH-016)', async () => {
    const fullName = 'นางสมมติ กำลังกำจัดข้อมูล';
    const handle = await registerOffList(fullName);
    const refused = { status: 409, code: 'DISPOSITION_STARTED' };

    const overtaken = overtakenBy(() => startDisposition(env.DB, fullName));
    expect(await refusalOf(await enrol(handle, UNIT_A, {}, overtaken))).toEqual(refused);
    expect(await refusalOf(await enrol(handle))).toEqual(refused);
    expect(await rowsOf(fullName)).toEqual([]);
  });

  it('is refused when it closes as the enrollment is saved', async () => {
    const handle = await registerOffList('นายสมมติ ปิดเหตุการณ์พอดี');

    const response = await enrol(handle, UNIT_A, {}, overtakenBy(closeAll));

    expect(await refusalOf(response)).toEqual({ status: 409, code: 'EVENT_CLOSED' });
  });
});

describe('who adds a Person found during an event (Spec #2 story 67; GLOSSARY)', () => {
  const mayAdd = async (headers: Headers) => {
    const response = await read(`${EVENTS}/${eventId}/people`, headers);
    return ((await response.json()) as { mayEnrolInEmergency: boolean }).mayEnrolInEmergency;
  };
  /** The handle this reader is given for the Person of this name, by the registry's search. */
  const handleFor = async (fullName: string, headers: Headers) => {
    const response = await send(`${REGISTRY}/people/search`, headers, { name: fullName });
    const { people } = (await response.json()) as { people: { handle: string }[] };
    return people[0]?.handle ?? '';
  };

  it.each([
    ['Service Unit Staff', UNIT_A],
    ['an Event Coordinator', COORDINATOR],
  ])('lets %s, and tells them so with the list', async (label, headers) => {
    const fullName = `นางสมมติ เพิ่มโดย ${label}`;
    await registerOffList(fullName);

    expect(await mayAdd(headers)).toBe(true);
    expect((await enrol(await handleFor(fullName, headers), headers)).status).toBe(201);
    expect(await rowsOf(fullName, headers)).toHaveLength(1);
  });

  it('refuses District Health Office Staff who are no Event Coordinator, and tells them so with the list', async () => {
    const fullName = 'นายสมมติ ไม่ใช่ผู้ประสานงาน';
    await registerOffList(fullName);

    expect(await mayAdd(DHO)).toBe(false);
    expect(await refusalOf(await enrol(await handleFor(fullName, DHO), DHO))).toEqual({
      status: 403,
      code: 'FORBIDDEN',
    });
    expect(await rowsOf(fullName)).toEqual([]);
  });

  it("lets an account with both staff roles add its own unit's people, and no other unit's", async () => {
    const own = 'นางสมมติ ของหน่วยตัวเอง';
    const other = 'นางสมมติ ของหน่วยอื่น';
    await registerOffList(own);
    await registerOffList(other, { headers: UNIT_B });

    expect(await mayAdd(BOTH)).toBe(true);
    expect((await enrol(await handleFor(own, BOTH), BOTH)).status).toBe(201);
    expect(await refusalOf(await enrol(await handleFor(other, BOTH), BOTH))).toEqual({
      status: 404,
      code: 'PERSON_NOT_FOUND',
    });
    expect(await rowsOf(other, COORDINATOR)).toEqual([]);

    // Whoever they register is their unit's, as for any of its staff.
    const fullName = 'นางสมมติ พบโดยสองบทบาท';
    expect((await find(found(fullName), BOTH)).status).toBe(201);
    expect(await rowsOf(fullName, BOTH)).toMatchObject([
      { responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_A_ID } },
    ]);
  });

  // Characterization: no role but the two above holds the action.
  it('refuses a System Administrator', async () => {
    expect(await refusalOf(await enrol('made-up', ADMIN))).toEqual({
      status: 403,
      code: 'FORBIDDEN',
    });
  });
});

describe('who registers a Person found during an event', () => {
  it.each([
    ['District Health Office Staff who are no Event Coordinator', DHO],
    ['a System Administrator', ADMIN],
  ])('refuses %s, and registers nobody', async (label, headers) => {
    const fullName = `นายสมมติ ไม่มีสิทธิ์ ${label}`;
    const person = found(fullName, { responsibleUnit: { kind: 'unassigned' } });

    expect(await refusalOf(await find(person, headers))).toEqual({
      status: 403,
      code: 'FORBIDDEN',
    });
    expect(await registered(fullName)).toBe(0);
  });
});

/** A handle of a Dwelling someone in reach lives at in this village. */
async function dwellingOf(village: string) {
  const response = await read(`${REGISTRY}/dwellings?village=${village}`, UNIT_A);
  expect(response.status).toBe(200);
  const { dwellings } = (await response.json()) as { dwellings: { handle: string }[] };
  return dwellings[0]?.handle ?? '';
}

/** How many Persons of this name the registry's search finds, across the district. */
async function registered(fullName: string) {
  const response = await send(`${REGISTRY}/people/search`, COORDINATOR, { name: fullName });
  expect(response.status).toBe(200);
  const { people } = (await response.json()) as { people: { fullName: string }[] };
  return people.filter((person) => person.fullName === fullName).length;
}

describe('registering a Person who is not in the registry (Spec #2 stories 69–73)', () => {
  it('registers them with the minimum facts and puts them on the list, like anyone else', async () => {
    const fullName = 'นางสมมติ พบใหม่';

    const response = await find(found(fullName));

    expect(response.status).toBe(201);
    const { handle } = (await response.json()) as { handle: string };
    expect(await rowsOf(fullName)).toMatchObject([
      {
        enrollment: 'emergency',
        eligible: false,
        age: null,
        dwellingAssessment: 'not_assessed',
        priority: { state: 'not_calculable' },
        evacuationStatus: { status: 'not_contacted' },
      },
    ]);
    const page = await read(`${REGISTRY}/people/${handle}`, UNIT_A);
    expect(await page.json()).toMatchObject({
      person: {
        fullName,
        registrationStatus: 'active',
        // Being found during the event is why they are in the registry (story 70).
        temporaryReasonStands: true,
        toComplete: expect.arrayContaining(['national_id', 'adl']) as unknown,
      },
    });
  });

  it('registers them at the Dwelling of someone already registered, chosen by its handle (#1 story 81)', async () => {
    const neighbour = 'นางสมมติ เพื่อนบ้านที่พบ';
    await register(neighbour);

    const response = await find(
      found('นายสมมติ อยู่บ้านเดียวกัน', { dwelling: { handle: await dwellingOf(VILLAGE) } }),
    );

    expect(response.status).toBe(201);
    expect(await rowsOf('นายสมมติ อยู่บ้านเดียวกัน')).toHaveLength(1);
  });

  it.each([
    ['a new address', async () => ({ houseNumber: '99', villageCode: DRY_VILLAGE })],
    [
      'a Dwelling already there',
      async () => {
        await register('นางสมมติ คนบ้านดอน', { villageCode: DRY_VILLAGE });
        return { handle: await dwellingOf(DRY_VILLAGE) };
      },
    ],
  ])("refuses %s outside the event's area, and registers nobody", async (label, dwelling) => {
    const fullName = `นายสมมติ นอกพื้นที่ ${label}`;

    const response = await find(found(fullName, { dwelling: await dwelling() }));

    expect(await refusalOf(response)).toEqual({ status: 409, code: 'OUTSIDE_AREA' });
    expect(await registered(fullName)).toBe(0);
  });

  const twin = { dateOfBirth: { precision: 'year', year: 1940 } };

  it('is stopped by a possible duplicate in reach, who is shown, and goes on once they were (story 68)', async () => {
    const fullName = 'นางสมมติ คู่คล้ายกัน';
    expect((await find(found(fullName, twin))).status).toBe(201);

    const stopped = await find(found(fullName, twin));

    expect(stopped.status).toBe(409);
    const { error } = (await stopped.json()) as {
      error: { code: string; details: PossibleDuplicates };
    };
    expect(error.code).toBe('POSSIBLE_DUPLICATE');
    expect(error.details).toEqual({
      people: [
        {
          handle: expect.any(String) as unknown,
          fullName,
          age: { basis: 'year', years: 86 },
          houseNumber: '34',
          village: { code: VILLAGE, villageNumber: 1, name: 'บ้านพบหนึ่ง' },
          responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_A_ID, name: UNIT_A_NAME },
          registrationStatus: 'active',
          vitalStatus: 'alive',
        },
      ],
      elsewhere: [],
      seen: expect.any(String) as unknown,
    });
    expect(await registered(fullName)).toBe(1);
    // Showing a Person is a protected read, and nobody was enrolled by it (ADR-0029).
    expect(await entriesOf(eventId)).toContainEqual(
      expect.objectContaining({
        action: 'emergency-enrollment.view-possible-duplicates',
        outcome: 'granted',
        details: { list: 'possible-duplicates', filters: {}, resultCount: 1 },
      }),
    );

    const { seen } = error.details;
    const anyway = await find(found(fullName, { ...twin, registerAnyway: { seen } }));
    expect(anyway.status).toBe(201);
    expect(await rowsOf(fullName)).toHaveLength(2);
  });

  it('tells of a possible match at another unit only that, with none of their data (story 68)', async () => {
    const fullName = 'นายสมมติ อยู่อีกหน่วย';
    expect((await find(found(fullName, twin), UNIT_B)).status).toBe(201);

    const stopped = await find(found(fullName, twin));

    expect(stopped.status).toBe(409);
    expect(await stopped.json()).toMatchObject({
      error: {
        code: 'POSSIBLE_DUPLICATE',
        details: {
          people: [],
          elsewhere: [{ kind: 'unit', serviceUnitId: UNIT_B_ID, name: 'รพ.สต.ทดสอบพบบี' }],
        },
      },
    });
  });
});

// Characterization: the registry's command and the transaction coordinator already hold these.
describe('saved whole or not at all (BEH-047, BEH-048; Spec #2 story 73)', () => {
  it('records the registration and the enrollment of a new Person together, with no name in either', async () => {
    const fullName = 'นางสมมติ บันทึกครบทั้งสอง';
    expect((await find(found(fullName))).status).toBe(201);

    const entries = await entriesAbout(fullName);

    expect(entries.map(({ action, outcome }) => [action, outcome]).sort()).toEqual([
      ['contract.registry.register-in-emergency', 'granted'],
      [ENROL, 'granted'],
    ]);
    expect(JSON.stringify(entries)).not.toContain(fullName);
  });

  it('registers nobody when the event closes as they are saved', async () => {
    const fullName = 'นายสมมติ ปิดก่อนลงทะเบียน';

    const response = await find(found(fullName), UNIT_A, {}, overtakenBy(closeAll));

    expect(await refusalOf(response)).toEqual({ status: 409, code: 'EVENT_CLOSED' });
    expect(await registered(fullName)).toBe(0);
  });

  describe.each([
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
  ])('when the Audit Log %s', (label, statementFor) => {
    const auditSink = { statementFor };
    const unavailable = { status: 503, code: 'AUDIT_UNAVAILABLE' };

    it('registers nobody', async () => {
      const fullName = `นางสมมติ ไม่มีบันทึก ${label}`;

      expect(await refusalOf(await find(found(fullName), UNIT_A, { auditSink }))).toEqual(
        unavailable,
      );

      expect(await registered(fullName)).toBe(0);
    });

    it('enrols nobody already registered', async () => {
      const fullName = `นายสมมติ ไม่มีบันทึก ${label}`;
      const handle = await registerOffList(fullName);

      expect(await refusalOf(await enrol(handle, UNIT_A, { auditSink }))).toEqual(unavailable);

      expect(await rowsOf(fullName)).toEqual([]);
    });
  });
});

// Characterization: what every route of a Module is checked by, and the registry's own refusals.
describe('what stops a request before anyone is looked for', () => {
  it.each(['emergency-enrollments', 'found-people'])('%s: no such event', async (path) => {
    const body = path === 'found-people' ? found('นางสมมติ ไร้เหตุการณ์') : { person: 'made-up' };

    const response = await send(`${EVENTS}/no-such-event/${path}`, UNIT_A, body);

    expect(await refusalOf(response)).toEqual({ status: 404, code: 'EVENT_NOT_FOUND' });
  });

  it.each(['emergency-enrollments', 'found-people'])('%s: facts that do not fit', async (path) => {
    const response = await send(`${EVENTS}/${eventId}/${path}`, UNIT_A, {
      ...found('นางสมมติ พิมพ์ลำดับเอง'),
      priority: 'high',
    });

    expect(await refusalOf(response)).toEqual({ status: 400, code: 'VALIDATION_ERROR' });
  });

  it.each(['not_activated', 'suspended'] as const)(
    'the Flood Module being %s (BEH-008)',
    async (status) => {
      const response = await find(found('นางสมมติ โมดูลปิด'), UNIT_A, {
        moduleStatuses: statuses(status),
      });

      expect(await refusalOf(response)).toEqual({ status: 403, code: 'MODULE_NOT_ACTIVATED' });
    },
  );

  it('an Event Coordinator not saying whose the new Person is, for nobody is given a default unit', async () => {
    const fullName = 'นายสมมติ ยังไม่มีหน่วย';

    expect(await refusalOf(await find(found(fullName), COORDINATOR))).toEqual({
      status: 422,
      code: 'RESPONSIBLE_UNIT_REQUIRED',
    });

    const unassigned = found(fullName, { responsibleUnit: { kind: 'unassigned' } });
    expect((await find(unassigned, COORDINATOR)).status).toBe(201);
    expect(await rowsOf(fullName, COORDINATOR)).toMatchObject([
      { enrollment: 'emergency', responsibleUnit: { kind: 'unassigned' } },
    ]);
  });
});

describe('what the form to add someone needs (Spec #2 stories 67, 69)', () => {
  const formOf = (headers: Headers, event = eventId) =>
    read(`${EVENTS}/${event}/enrollment-form`, headers);

  it("names the event, and the villages of its area, which are all a new Person's address may be in", async () => {
    const response = await formOf(UNIT_A);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      event: { eventId, name: 'น้ำท่วมสมมติ' },
      villageCodes: [VILLAGE],
      choosesUnit: false,
    });
  });

  it.each([
    ['an Event Coordinator names the responsible unit', COORDINATOR, true],
    ['someone in both roles, and no coordinator, registers for their own unit', BOTH, false],
  ])('says whose a new Person may be: %s', async (_label, headers, choosesUnit) => {
    expect(await (await formOf(headers)).json()).toMatchObject({ choosesUnit });
  });

  it.each([
    ['District Health Office Staff who are no Event Coordinator', DHO],
    ['a System Administrator', ADMIN],
  ])('is refused to %s', async (_label, headers) => {
    expect(await refusalOf(await formOf(headers))).toEqual({ status: 403, code: 'FORBIDDEN' });
  });

  it('is refused for an event that is closed, or that there is not', async () => {
    const closed = eventId;
    await closeAll();

    expect(await refusalOf(await formOf(UNIT_A, closed))).toEqual({
      status: 409,
      code: 'EVENT_CLOSED',
    });
    expect(await refusalOf(await formOf(UNIT_A, 'no-such-event'))).toEqual({
      status: 404,
      code: 'EVENT_NOT_FOUND',
    });
  });
});
