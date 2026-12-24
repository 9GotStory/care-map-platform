import { env } from 'cloudflare:workers';
import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { moduleIdSchema } from '@shared/schemas/modules';
import { createApp, type AppDependencies } from './app';
import { MODULES } from './modules';
import { registryContractFrom } from './modules/registry/public-contract';
import { registryModule } from './modules/registry/manifest';
import { createScheduledHandler } from './scheduled';
import { moveToServiceUnit, seedAccount } from './test/accounts';
import { commandingModule, createFoundTable } from './test/commanding-module';
import { activateModule, recordedStatuses } from './test/modules';
import { overtakenBy } from './test/overtaken';
import {
  mergeAway,
  named,
  recordedIdOf,
  recordMembership,
  recordStatus,
  startDisposition,
} from './test/registry';

/**
 * The commands of the registry's Public Contract (#114), called by test-only Modules through
 * the Worker HTTP API against Local D1: Emergency Enrollment registration with a temporary
 * reason, ending that reason, and requesting a membership. Synthetic Data only (ADR-0018):
 * every name, code and event is made up.
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const RESCUE = `${BASE}/api/modules/rescue`;
const DRILL = `${BASE}/api/modules/drill`;
/** 10:00 on 14 December 2026 in Thailand. */
const NOW = Date.parse('2026-12-14T03:00:00.000Z');

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000114a1';
const UNIT_A_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000114a2';
const UNIT_B_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000114a3';
const MOVING_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000114a6';
const DHO_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000114a4';
const AUDITOR_ID = '0b9f6a2e-0000-4000-8000-0000000114a5';

const as = (subject: string) => ({ 'X-Test-Identity': `test|${subject}`, 'X-Test-Session': 's1' });
const ADMIN = as('command-admin');
const UNIT_A = as('command-unit-a');
const UNIT_B = as('command-unit-b');
const MOVING = as('command-moving');
const DHO = as('command-dho');
const AUDITOR = as('command-auditor');

const UNIT_A_ID = 'SU-T114-A';
const UNIT_B_ID = 'SU-T114-B';
const SUBDISTRICT = '990114';
const VILLAGE = '99011401';
const EVENT = 'EVENT-SYN-114';

const rescue = commandingModule('rescue');
/** Another Module with the same commands: what one Module gave, it may not end. */
const drill = commandingModule('drill');
const modules = [...MODULES, rescue, drill];
const dependencies: AppDependencies = { now: () => NOW, modules };

function send(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  overrides: AppDependencies = {},
  bindings: Env = env,
) {
  return createApp({ ...dependencies, ...overrides }).request(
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

const read = (url: string, headers: Record<string, string>) =>
  createApp(dependencies).request(url, { headers }, env);

/** The minimum a Person found during an event is registered with: no ADL Assessment, no number. */
const foundPerson = (fullName: string, more: object = {}) => ({
  ...named(fullName),
  sex: 'female',
  dateOfBirth: { precision: 'unknown' },
  dwelling: { houseNumber: '114', villageCode: VILLAGE },
  nationalId: { answer: 'reason', reason: 'not_yet_known' },
  ...more,
});

interface PersonPage {
  fullName: string;
  registrationStatus: string;
  vitalStatus: string;
  adl: { state: string };
  memberships: { current: { vulnerabilityGroup: string; since: string }[] };
  toComplete: string[];
}

async function personPage(handle: string, headers: Record<string, string> = UNIT_A) {
  const response = await read(`${REGISTRY}/people/${handle}`, headers);
  expect(response.status).toBe(200);
  return ((await response.json()) as { person: PersonPage }).person;
}

/** What the rescue Module noted of its own about a Person. */
async function notesOf(handle: string, headers: Record<string, string> = UNIT_A) {
  const response = await read(`${RESCUE}/people/${handle}/notes`, headers);
  expect(response.status).toBe(200);
  return ((await response.json()) as { notes: string[] }).notes;
}

interface Entry {
  action: string;
  outcome: string;
  reason: string | null;
  actorId: string;
  targetReference: string | null;
}

/** A Module's Audit Log entries for one command, newest first, read through the Audit Viewer. */
async function auditEntries(
  action: string,
  moduleId = 'rescue',
  targetReference?: string,
): Promise<Entry[]> {
  const response = await send(`${BASE}/api/audit/search`, AUDITOR, {
    filters: { moduleId, action, targetReference },
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as { entries: Entry[] }).entries;
}

/** How many calls of a command were refused for this reason, filed under the calling Module. */
const refusals = async (action: string, reason: string, moduleId?: string) =>
  (await auditEntries(action, moduleId)).filter(
    (entry) => entry.outcome === 'refused' && entry.reason === reason,
  ).length;

const REGISTER = 'contract.registry.register-in-emergency';

/** Asks the rescue Module to register someone it found. */
const find = (
  person: object,
  { headers = UNIT_A, event = EVENT, note = 'พบ' as string | null, overrides = {} } = {},
) => send(`${RESCUE}/found-people`, headers, { person, event, note }, overrides);

/** What a refused request answers: its status and code. */
async function refusalOf(response: Response) {
  const { error } = (await response.json()) as { error: { code: string } };
  return { status: response.status, code: error.code };
}

/** How many people of this name the unit's list holds. */
async function listed(fullName: string, headers: Record<string, string> = UNIT_A) {
  const response = await send(`${REGISTRY}/people/search`, headers, { name: fullName });
  expect(response.status).toBe(200);
  const { people } = (await response.json()) as { people: { fullName: string }[] };
  return people.filter((person) => person.fullName === fullName).length;
}

/** The handle this reader is given for the Person of this name, by search. */
async function handleAt(fullName: string, headers: Record<string, string>) {
  const response = await send(`${REGISTRY}/people/search`, headers, { name: fullName });
  expect(response.status).toBe(200);
  const { people } = (await response.json()) as { people: { handle: string }[] };
  expect(people).toHaveLength(1);
  return people[0]?.handle ?? '';
}

beforeAll(async () => {
  for (const [userId, subject, roles] of [
    [ADMIN_ID, 'command-admin', [{ role: 'system_administrator' }]],
    [UNIT_A_STAFF_ID, 'command-unit-a', [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }]],
    [UNIT_B_STAFF_ID, 'command-unit-b', [{ role: 'service_unit_staff', serviceUnitId: UNIT_B_ID }]],
    [MOVING_STAFF_ID, 'command-moving', [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }]],
    [DHO_STAFF_ID, 'command-dho', [{ role: 'district_health_office_staff' }]],
  ] as const) {
    await seedAccount(env.DB, {
      userId,
      displayName: `เจ้าหน้าที่ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [...roles],
    });
  }
  await seedAccount(env.DB, {
    userId: AUDITOR_ID,
    displayName: 'ผู้ตรวจสอบ คำสั่ง',
    status: 'approved',
    issuer: 'test',
    subject: 'command-auditor',
    permissionSets: ['audit_viewer'],
  });
  for (const { moduleId } of [rescue, drill]) await createFoundTable(env.DB, moduleId);
  for (const { moduleId, processingDeclaration } of [registryModule, rescue, drill]) {
    await activateModule(env.DB, moduleId, processingDeclaration.version, ADMIN_ID);
  }
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ตำบลคำสั่ง' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านคำสั่ง' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_A_ID, name: 'รพ.สต.คำสั่งเอ', kind: 'health_promoting_hospital' },
    ],
    [
      '/service-units',
      { serviceUnitId: UNIT_B_ID, name: 'สสช.คำสั่งบี', kind: 'community_health_station' },
    ],
  ] as const) {
    expect((await send(`${REGISTRY}/master-data${path}`, ADMIN, body)).status).toBe(201);
  }
});

describe('registering a Person found during an event (#1 story 91)', () => {
  it("registers them without an ADL Assessment or a national ID, and the calling Module's own change with them", async () => {
    const response = await send(`${RESCUE}/found-people`, UNIT_A, {
      person: foundPerson('นางสมมติ พบกลางน้ำ'),
      event: EVENT,
      note: 'พบที่ศาลา',
    });

    expect(response.status).toBe(201);
    const { handle } = (await response.json()) as { handle: string };
    expect(await personPage(handle)).toMatchObject({
      fullName: 'นางสมมติ พบกลางน้ำ',
      registrationStatus: 'active',
      vitalStatus: 'alive',
      adl: { state: 'not_assessed' },
      memberships: { current: [] },
    });
    expect(await notesOf(handle)).toEqual(['พบที่ศาลา']);
  });

  it.each([
    [
      'a Dwelling in a village that is not in master data',
      'นางสมมติ ไม่มีหมู่บ้าน',
      { dwelling: { houseNumber: '1', villageCode: '99011499' } },
      { status: 422, code: 'VILLAGE_NOT_FOUND' },
    ],
    [
      'an ADL Assessment dated after today',
      'นางสมมติ ประเมินพรุ่งนี้',
      { adl: { totalScore: 3, carriedOutOn: '2026-12-15' } },
      { status: 422, code: 'FUTURE_DATE' },
    ],
    [
      "another unit as the one responsible, asked by a unit's staff",
      'นางสมมติ หน่วยอื่น',
      { responsibleUnit: { kind: 'unit', serviceUnitId: 'SU-T114-B' } },
      { status: 403, code: 'NOT_YOUR_UNIT' },
    ],
  ])(
    'refuses %s as registration does, saves nothing and records it',
    async (_what, name, more, refusal) => {
      const before = await refusals(REGISTER, refusal.code);

      const response = await find(foundPerson(name, more));

      expect(await refusalOf(response)).toEqual(refusal);
      expect(await refusals(REGISTER, refusal.code)).toBe(before + 1);
      expect(await listed(name)).toBe(0);
    },
  );

  it('is stopped by possible duplicates, shown only when in reach, and goes on once they were (#1 stories 72, 73)', async () => {
    const twin = { dateOfBirth: { precision: 'year', year: 1940 } };
    expect((await find(foundPerson('นางสมมติ คู่แฝดน้ำ', twin))).status).toBe(201);

    const stopped = await find(foundPerson('นางสมมติ คู่แฝดน้ำ', twin));

    expect(stopped.status).toBe(409);
    const { error } = (await stopped.json()) as {
      error: { code: string; details: { people: string[]; elsewhere: unknown[]; seen: string } };
    };
    expect(error.code).toBe('POSSIBLE_DUPLICATE');
    expect(error.details.people).toHaveLength(1);
    expect(error.details.elsewhere).toEqual([]);
    expect(await personPage(error.details.people[0]!)).toMatchObject({
      fullName: 'นางสมมติ คู่แฝดน้ำ',
    });
    expect(await listed('นางสมมติ คู่แฝดน้ำ')).toBe(1);
    expect(await refusals(REGISTER, 'POSSIBLE_DUPLICATE')).toBe(1);

    const { seen } = error.details;
    const anyway = await find(foundPerson('นางสมมติ คู่แฝดน้ำ', { ...twin, registerAnyway: { seen } }));
    expect(anyway.status).toBe(201);
    expect(await listed('นางสมมติ คู่แฝดน้ำ')).toBe(2);
  });

  it("tells of another unit's possible duplicate only which unit holds them", async () => {
    const twin = { dateOfBirth: { precision: 'year', year: 1931 } };
    expect((await find(foundPerson('นายสมมติ ข้ามหน่วยน้ำ', twin))).status).toBe(201);

    const stopped = await find(foundPerson('นายสมมติ ข้ามหน่วยน้ำ', twin), { headers: UNIT_B });

    expect(stopped.status).toBe(409);
    expect(await stopped.json()).toMatchObject({
      error: {
        code: 'POSSIBLE_DUPLICATE',
        details: {
          people: [],
          elsewhere: [{ kind: 'unit', serviceUnitId: UNIT_A_ID, name: 'รพ.สต.คำสั่งเอ' }],
        },
      },
    });
  });

  // Characterization: the same named operation as the registration form's (#12).
  it('begins the membership an ADL Assessment places them in, when there is one', async () => {
    const response = await find(
      foundPerson('นายสมมติ ประเมินแล้ว', { adl: { totalScore: 3, carriedOutOn: '2026-12-13' } }),
    );

    const { handle } = (await response.json()) as { handle: string };
    expect((await personPage(handle)).memberships.current).toMatchObject([
      { vulnerabilityGroup: 'bed_bound', since: '2026-12-13' },
    ]);
  });

  // Characterization: the event is the reason, so a result in no Vulnerability Group stands too.
  it('registers a Person whose ADL Assessment places them in no group, for the event is the reason', async () => {
    const response = await find(
      foundPerson('นายสมมติ ช่วยตัวเองได้', {
        adl: { totalScore: 20, carriedOutOn: '2026-12-13' },
      }),
    );

    expect(response.status).toBe(201);
  });
});

/** Registers someone found during an event, and answers with their handle. */
async function found(
  fullName: string,
  options: Parameters<typeof find>[1] & { more?: object } = {},
) {
  const { more, ...rest } = options;
  const response = await find(foundPerson(fullName, more), rest);
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

const END = 'contract.registry.end-temporary-reason';

/** Asks a Module to end the temporary reason its event gave a Person. */
const endReason = (
  handle: string,
  {
    headers = UNIT_A,
    event = EVENT,
    reason = 'ปิดเหตุการณ์สมมติ',
    note = 'จบเหตุ' as string | null,
    module = RESCUE,
    overrides = {},
  } = {},
) =>
  send(
    `${module}/people/${handle}/temporary-reason-end`,
    headers,
    { event, reason, note },
    overrides,
  );

describe('ending a temporary reason (#1, Public Contract; #114)', () => {
  it('sends a Person nothing else explains to Registration Review, still Active, with the Module’s own change', async () => {
    const handle = await found('นางสมมติ หมดเหตุ');

    const response = await endReason(handle);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ underRegistrationReview: true });
    expect((await personPage(handle)).registrationStatus).toBe('active');
    expect(await notesOf(handle)).toEqual(['พบ', 'จบเหตุ']);
  });

  it('leaves a Person a Vulnerability Membership explains out of Registration Review', async () => {
    const handle = await found('นายสมมติ มีกลุ่มอยู่', {
      more: { adl: { totalScore: 3, carriedOutOn: '2026-12-13' } },
    });

    expect(await (await endReason(handle)).json()).toEqual({ underRegistrationReview: false });
  });

  it.each([
    ['Deceased', 'นางสมมติ เสียชีวิตแล้ว', { kind: 'vital', status: 'deceased' }],
    ['Moved Out', 'นางสมมติ ย้ายออกแล้ว', { kind: 'registration', status: 'moved_out' }],
  ] as const)('asks for no review of a Person who is %s', async (_status, name, status) => {
    const handle = await found(name);
    await recordStatus(env.DB, name, status);

    expect(await (await endReason(handle)).json()).toEqual({ underRegistrationReview: false });
  });

  it('explains a Return to Active while it stands, and no longer once it ended (#22)', async () => {
    const name = 'นางสมมติ กลับมาตามเหตุ';
    const handle = await found(name);
    const back = () =>
      send(`${REGISTRY}/people/${handle}/return-to-active`, UNIT_A, {
        returnedOn: '2026-12-14',
        reason: 'กลับมาในพื้นที่',
      });
    await recordStatus(env.DB, name, { kind: 'registration', status: 'moved_out' });

    expect((await back()).status).toBe(201);
    expect((await personPage(handle)).registrationStatus).toBe('active');

    await recordStatus(env.DB, name, { kind: 'registration', status: 'moved_out' });
    await endReason(handle);
    expect(await refusalOf(await back())).toEqual({ status: 422, code: 'NO_REGISTRY_REASON' });
  });

  it('keeps a Person from being set Inactive while it stands (#22; GLOSSARY)', async () => {
    const name = 'นางสมมติ ยังมีเหตุชั่วคราว';
    await found(name);
    const handle = await handleAt(name, DHO);
    const inactive = () =>
      send(`${REGISTRY}/people/${handle}/inactive`, DHO, {
        inactiveFrom: '2026-12-14',
        reason: 'ทบทวนแล้ว',
      });

    expect(await refusalOf(await inactive())).toEqual({
      status: 409,
      code: 'TEMPORARY_REASON_STANDS',
    });
    // The page says so before anyone tries.
    const stands = async () =>
      (
        (await (await read(`${REGISTRY}/people/${handle}`, DHO)).json()) as {
          person: { temporaryReasonStands: boolean };
        }
      ).person.temporaryReasonStands;
    expect(await stands()).toBe(true);
    await endReason(await handleAt(name, UNIT_A));
    expect(await stands()).toBe(false);
    expect((await inactive()).status).toBe(201);
  });

  it('asks for a review only once the last of a merged Person’s temporary reasons ends (BEH-018)', async () => {
    const merged = await found('นางสมมติ ถูกรวม', { event: 'EVENT-SYN-114-B' });
    const standing = await found('นางสมมติ คงอยู่');
    await mergeAway(env.DB, 'person', 'นางสมมติ ถูกรวม', 'นางสมมติ คงอยู่');

    const first = await endReason(merged, { event: 'EVENT-SYN-114-B' });
    expect(await first.json()).toEqual({ underRegistrationReview: false });

    const last = await endReason(merged);
    expect(await last.json()).toEqual({ underRegistrationReview: true });
    expect(await refusalOf(await endReason(standing))).toEqual({
      status: 409,
      code: 'ALREADY_ENDED',
    });
  });

  it('is refused a second time, and recorded', async () => {
    const handle = await found('นายสมมติ จบซ้ำ');
    expect((await endReason(handle)).status).toBe(200);

    expect(await refusalOf(await endReason(handle))).toEqual({
      status: 409,
      code: 'ALREADY_ENDED',
    });
    expect(await notesOf(handle)).toEqual(['พบ', 'จบเหตุ']);
  });

  it('is refused to a Module that did not give the reason, which still stands', async () => {
    const handle = await found('นางสมมติ เหตุของโมดูลอื่น');
    const before = await refusals(END, 'TEMPORARY_REASON_NOT_FOUND', 'drill');

    expect(await refusalOf(await endReason(handle, { module: DRILL }))).toEqual({
      status: 404,
      code: 'TEMPORARY_REASON_NOT_FOUND',
    });

    expect(await refusals(END, 'TEMPORARY_REASON_NOT_FOUND', 'drill')).toBe(before + 1);
    expect((await endReason(handle)).status).toBe(200);
  });

  it('is refused without a reason', async () => {
    const handle = await found('นายสมมติ ไม่บอกเหตุผล');

    expect(await refusalOf(await endReason(handle, { reason: '  ' }))).toEqual({
      status: 422,
      code: 'REASON_REQUIRED',
    });
    expect(await notesOf(handle)).toEqual(['พบ']);
  });

  it("is refused for a Person outside the caller's scope, as for one who never existed, and the entry names them (BEH-006)", async () => {
    const name = 'นางสมมติ นอกขอบเขต';
    const handle = await found(name, { headers: MOVING });
    await moveToServiceUnit(env.DB, MOVING_STAFF_ID, UNIT_B_ID);

    const response = await endReason(handle, { headers: MOVING });
    await moveToServiceUnit(env.DB, MOVING_STAFF_ID, UNIT_A_ID);

    expect(await refusalOf(response)).toEqual({ status: 404, code: 'PERSON_NOT_FOUND' });
    expect(await auditEntries(END)).toContainEqual(
      expect.objectContaining({
        outcome: 'refused',
        reason: 'PERSON_NOT_FOUND',
        targetReference: await recordedIdOf(env.DB, 'person', name),
      }),
    );
    expect((await endReason(handle, { headers: MOVING })).status).toBe(200);
  });
});

const REQUEST = 'contract.registry.request-membership';

/** Asks the registry, through the rescue Module, to place a Person in a Vulnerability Group. */
const requestMembership = (
  handle: string,
  group: string,
  { headers = UNIT_A, note = 'ขอกลุ่ม' as string | null, overrides = {}, bindings = env } = {},
) =>
  send(
    `${RESCUE}/people/${handle}/membership-requests`,
    headers,
    { group, note },
    overrides,
    bindings,
  );

describe('requesting a membership (ADR-0002, ADR-0005; #114)', () => {
  it('is granted when the Current Assessment places the Person in the group, and the membership begins', async () => {
    const name = 'นางสมมติ กลุ่มที่จบไป';
    const handle = await found(name, {
      more: { adl: { totalScore: 3, carriedOutOn: '2026-12-11' } },
    });
    // As a death since corrected leaves it: ended, though the assessment still counts (#21).
    await recordMembership(env.DB, name, {
      group: 'bed_bound',
      state: 'ended',
      effectiveFrom: '2026-12-12',
    });

    const response = await requestMembership(handle, 'bed_bound');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ outcome: 'granted' });
    expect((await personPage(handle)).memberships.current).toMatchObject([
      { vulnerabilityGroup: 'bed_bound', since: '2026-12-14' },
    ]);
    expect(await notesOf(handle)).toEqual(['พบ', 'ขอกลุ่ม granted']);
  });

  it('is granted to a Person already in the group, whose membership stays as it began', async () => {
    const handle = await found('นายสมมติ อยู่ในกลุ่มแล้ว', {
      more: { adl: { totalScore: 3, carriedOutOn: '2026-12-11' } },
    });

    const response = await requestMembership(handle, 'bed_bound');

    expect(await response.json()).toEqual({ outcome: 'granted' });
    expect((await personPage(handle)).memberships.current).toMatchObject([
      { vulnerabilityGroup: 'bed_bound', since: '2026-12-11' },
    ]);
  });

  it.each([
    ['a Person Not Assessed', 'นางสมมติ ขอโดยไม่ประเมิน', {}, []],
    [
      'a Person whose Current Assessment places them in another group',
      'นางสมมติ ขอผิดกลุ่ม',
      { adl: { totalScore: 8, carriedOutOn: '2026-12-11' } },
      [{ vulnerabilityGroup: 'home_bound', since: '2026-12-11' }],
    ],
  ])('is declined for %s, and no membership changes', async (_who, name, more, memberships) => {
    const handle = await found(name, { more });

    const response = await requestMembership(handle, 'bed_bound');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ outcome: 'declined' });
    expect((await personPage(handle)).memberships.current).toMatchObject(memberships);
    expect((await personPage(handle)).memberships.current).toHaveLength(memberships.length);
    expect(await notesOf(handle)).toEqual(['พบ', 'ขอกลุ่ม declined']);
  });

  it('is refused for a Deceased Person, and the entry does not say why (BEH-014, BEH-050)', async () => {
    const name = 'นายสมมติ ขอหลังเสียชีวิต';
    const handle = await found(name);
    await recordStatus(env.DB, name, { kind: 'vital', status: 'deceased' });
    const before = await refusals(REQUEST, 'STATUS_FORBIDS');

    expect(await refusalOf(await requestMembership(handle, 'bed_bound'))).toEqual({
      status: 409,
      code: 'PERSON_DECEASED',
    });
    expect(await refusals(REQUEST, 'STATUS_FORBIDS')).toBe(before + 1);
    expect(await notesOf(handle)).toEqual(['พบ']);
  });

  it('is refused once the Data Disposition of the Person started, as ending a reason is (BEH-016)', async () => {
    const name = 'นางสมมติ กำลังกำจัดข้อมูล';
    const handle = await found(name);
    const refused = { status: 409, code: 'DISPOSITION_STARTED' };
    const bindings = overtakenBy(() => startDisposition(env.DB, name));

    expect(await refusalOf(await requestMembership(handle, 'bed_bound', { bindings }))).toEqual(
      refused,
    );
    expect(await refusalOf(await requestMembership(handle, 'bed_bound'))).toEqual(refused);
    expect(await refusalOf(await endReason(handle))).toEqual(refused);
    expect(await notesOf(handle)).toEqual(['พบ']);
  });

  it('is refused for a Person who is not Active, also when they leave while it is saved (#22)', async () => {
    const name = 'นายสมมติ ขอหลังย้ายออก';
    const handle = await found(name, {
      more: { adl: { totalScore: 3, carriedOutOn: '2026-12-11' } },
    });
    const leaving = () => recordStatus(env.DB, name, { kind: 'registration', status: 'moved_out' });
    const refused = { status: 409, code: 'PERSON_NOT_ACTIVE' };

    expect(
      await refusalOf(
        await requestMembership(handle, 'bed_bound', { bindings: overtakenBy(leaving) }),
      ),
    ).toEqual(refused);
    expect(await refusalOf(await requestMembership(handle, 'bed_bound'))).toEqual(refused);
    expect(await notesOf(handle)).toEqual(['พบ']);
  });

  it('goes by the assessment that counts when it is saved, not by one just superseded (ADR-0005)', async () => {
    const handle = await found('นายสมมติ ประเมินแทรก', {
      more: { adl: { totalScore: 3, carriedOutOn: '2026-12-11' } },
    });
    const bindings = overtakenBy(async () => {
      const recorded = await send(`${REGISTRY}/people/${handle}/adl-assessments`, UNIT_A, {
        totalScore: 20,
        carriedOutOn: '2026-12-13',
        assessor: { kind: 'account' },
        dataSource: 'home_visit',
        criteriaVersion: 'adl-provisional-1',
      });
      expect(recorded.status).toBe(201);
    });

    const response = await requestMembership(handle, 'bed_bound', { bindings });

    expect(await response.json()).toEqual({ outcome: 'declined' });
    expect((await personPage(handle)).memberships.current).toEqual([]);
    expect(await notesOf(handle)).toEqual(['พบ', 'ขอกลุ่ม declined']);
  });

  it('is refused when the death is confirmed while it is being saved (BEH-014)', async () => {
    const name = 'นางสมมติ เสียชีวิตแทรก';
    const handle = await found(name, {
      more: { adl: { totalScore: 3, carriedOutOn: '2026-12-11' } },
    });
    const bindings = overtakenBy(() =>
      recordStatus(env.DB, name, { kind: 'vital', status: 'deceased' }),
    );

    expect(await refusalOf(await requestMembership(handle, 'bed_bound', { bindings }))).toEqual({
      status: 409,
      code: 'PERSON_DECEASED',
    });
    expect(await notesOf(handle)).toEqual(['พบ']);
  });

  it('grants both of two requests made at the same time, and begins one membership', async () => {
    const name = 'นายสมมติ ขอพร้อมกัน';
    const handle = await found(name, {
      more: { adl: { totalScore: 3, carriedOutOn: '2026-12-11' } },
    });
    await recordMembership(env.DB, name, {
      group: 'bed_bound',
      state: 'ended',
      effectiveFrom: '2026-12-12',
    });
    const bindings = overtakenBy(() => requestMembership(handle, 'bed_bound', { note: 'อีกคำขอ' }));

    const response = await requestMembership(handle, 'bed_bound', { bindings });

    expect(await response.json()).toEqual({ outcome: 'granted' });
    expect((await personPage(handle)).memberships.current).toMatchObject([
      { vulnerabilityGroup: 'bed_bound', since: '2026-12-14' },
    ]);
    expect(await notesOf(handle)).toEqual(['พบ', 'อีกคำขอ granted', 'ขอกลุ่ม granted']);
  });

  it("is refused for a Person outside the caller's scope, and recorded", async () => {
    const handle = await found('นางสมมติ ไกลหน่วยเดิม', { headers: MOVING });
    await moveToServiceUnit(env.DB, MOVING_STAFF_ID, UNIT_B_ID);
    const before = await refusals(REQUEST, 'PERSON_NOT_FOUND');

    const response = await requestMembership(handle, 'bed_bound', { headers: MOVING });
    await moveToServiceUnit(env.DB, MOVING_STAFF_ID, UNIT_A_ID);

    expect(await refusalOf(response)).toEqual({ status: 404, code: 'PERSON_NOT_FOUND' });
    expect(await refusals(REQUEST, 'PERSON_NOT_FOUND')).toBe(before + 1);
    expect(await notesOf(handle, MOVING)).toEqual(['พบ']);
  });
});

const brokenSink: AppDependencies = {
  auditSink: {
    statementFor: (db: D1Database) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
  },
};

/** The ways a save fails: in the Module's own change, or because the Audit Log cannot be written. */
const FAILING_SAVES = [
  ["when the Module's own change fails", { note: null }, 'SAVE_FAILED'],
  ['when the Audit Log cannot be written', { overrides: brokenSink }, 'AUDIT_UNAVAILABLE'],
] as const;

// Characterization: each command commits through commitChange, the Module's change in its batch.
describe('a command is saved whole, with the Module’s own change, or not at all (BEH-047, BEH-048)', () => {
  it.each(FAILING_SAVES)('registers nobody %s', async (_when, failing, code) => {
    const name = `นางสมมติ ลงไม่สำเร็จ ${code}`;

    const response = await find(foundPerson(name), failing);

    expect(await refusalOf(response)).toEqual({ status: 503, code });
    expect(await listed(name)).toBe(0);
  });

  it.each(FAILING_SAVES)(
    'leaves the temporary reason standing %s',
    async (_when, failing, code) => {
      const handle = await found(`นายสมมติ จบไม่สำเร็จ ${code}`);

      expect(await refusalOf(await endReason(handle, failing))).toEqual({ status: 503, code });

      expect(await notesOf(handle)).toEqual(['พบ']);
      expect(await (await endReason(handle)).json()).toEqual({ underRegistrationReview: true });
    },
  );

  it.each(FAILING_SAVES)('begins no membership %s', async (_when, failing, code) => {
    const name = `นายสมมติ กลุ่มไม่เริ่ม ${code}`;
    const handle = await found(name, {
      more: { adl: { totalScore: 3, carriedOutOn: '2026-12-11' } },
    });
    await recordMembership(env.DB, name, {
      group: 'bed_bound',
      state: 'ended',
      effectiveFrom: '2026-12-12',
    });

    const response = await requestMembership(handle, 'bed_bound', failing);

    expect(await refusalOf(response)).toEqual({ status: 503, code });
    expect((await personPage(handle)).memberships.current).toEqual([]);
    expect(await notesOf(handle)).toEqual(['พบ']);
  });
});

/** The Domain Events the commands write, as a test-only Module hears them (OI-40). */
const COMMAND_EVENTS = [
  'registry.person-registered',
  'registry.temporary-reason-ended',
  'registry.membership-request-decided',
  'registry.membership-started',
];
const listener: typeof drill = {
  ...drill,
  moduleId: moduleIdSchema.parse('command-listener'),
  ownedTables: { prefix: 'command_listener_', tables: ['command_listener_heard'] },
  permissions: { namespace: 'command-listener', actions: [] },
  routes: undefined,
  eventSubscriptions: COMMAND_EVENTS.map((eventType) => ({
    eventType,
    handle: async (event) => [
      {
        sql: 'INSERT INTO command_listener_heard (aggregate_id, heard) VALUES (?, ?)',
        binds: [
          event.aggregateId,
          `${event.eventType} v${event.aggregateVersion} ${JSON.stringify(event.payload)}`,
        ],
      },
    ],
  })),
};

/** What subscribing Modules heard, once every event so far is delivered: a run delivers at most 50. */
async function heard() {
  for (let run = 0; run < 5; run += 1) {
    await createScheduledHandler({ ...dependencies, modules: [...modules, listener] })(
      createScheduledController(),
      env,
      createExecutionContext(),
    );
  }
  const { results } = await env.DB.prepare(
    'SELECT aggregate_id AS aggregateId, heard FROM command_listener_heard',
  ).all<{ aggregateId: string; heard: string }>();
  return results;
}

describe('what a command records and announces (BEH-006, BEH-048, BEH-063)', () => {
  beforeAll(async () => {
    await env.DB.prepare(
      'CREATE TABLE command_listener_heard (aggregate_id TEXT, heard TEXT)',
    ).run();
    await activateModule(
      env.DB,
      listener.moduleId,
      listener.processingDeclaration.version,
      ADMIN_ID,
    );
  });

  it('writes one entry under the calling Module beside the Module’s own, and events that say nothing of the Person', async () => {
    const name = 'นางสมมติ ประกาศคำสั่ง';
    const handle = await found(name);
    const personId = await recordedIdOf(env.DB, 'person', name);
    expect((await requestMembership(handle, 'bed_bound')).status).toBe(200);
    expect((await endReason(handle)).status).toBe(200);

    for (const [action, reason] of [
      [REGISTER, null],
      [REQUEST, null],
      [END, 'ปิดเหตุการณ์สมมติ'],
    ] as const) {
      expect(await auditEntries(action, 'rescue', personId)).toEqual([
        expect.objectContaining({ outcome: 'granted', reason, actorId: UNIT_A_STAFF_ID }),
      ]);
    }
    const own = await auditEntries('command', 'rescue', personId);
    expect(own).toHaveLength(3);

    const events = await heard();
    const aboutThem = events.filter(({ aggregateId }) => aggregateId === personId);
    expect(aboutThem.map((event) => event.heard).sort()).toEqual([
      'registry.person-registered v1 {}',
      'registry.temporary-reason-ended v1 {}',
    ]);
    // The decision is filed under the request, so that it does not say whose it is.
    expect(events.map((event) => event.heard)).toContain(
      'registry.membership-request-decided v1 {"outcome":"declined"}',
    );
  });
});

describe('a command a Module may not give', () => {
  it('is refused when it names no event to stand as the reason', async () => {
    const name = 'นายสมมติ ไม่มีเหตุการณ์';

    const response = await find(foundPerson(name), { event: ' ' });

    expect(await refusalOf(response)).toEqual({ status: 400, code: 'INVALID_CONTRACT_QUERY' });
    expect(await refusals(REGISTER, 'INVALID_CONTRACT_QUERY')).toBe(1);
    expect(await listed(name)).toBe(0);
  });

  // Characterization: every path of a Module passes the activation gate first (BEH-008, #10).
  it('is refused, and recorded, while the Module is not Activated', async () => {
    const name = 'นางสมมติ โมดูลไม่เปิด';
    const before = await refusals('module.request', 'MODULE_NOT_ACTIVATED');
    const suspended: AppDependencies = {
      moduleStatuses: recordedStatuses(modules, [
        ['registry', 'activated'],
        ['rescue', 'suspended'],
      ]),
    };

    const response = await find(foundPerson(name), { overrides: suspended });

    expect(await refusalOf(response)).toEqual({ status: 403, code: 'MODULE_NOT_ACTIVATED' });
    expect(await refusals('module.request', 'MODULE_NOT_ACTIVATED')).toBe(before + 1);
    expect(await listed(name)).toBe(0);
  });

  it('is refused, and recorded, where a Module may only read, as for the open-event strip', async () => {
    const name = 'นายสมมติ อ่านอย่างเดียว';
    const handle = await found(name);
    const personId = await recordedIdOf(env.DB, 'person', name);
    const writesWhileReporting: typeof rescue = {
      ...rescue,
      openEvents: async ({ reachFor }) => {
        const reach = reachFor('command', ['identity', 'health']);
        if (reach) {
          await registryContractFrom(reach.contracts).endTemporaryReason(reach.context, {
            personId,
            eventReference: EVENT,
            reason: 'เขียนขณะรายงาน',
          });
        }
        return [];
      },
    };

    const response = await createApp({
      ...dependencies,
      modules: [...MODULES, writesWhileReporting],
    }).request(`${BASE}/api/open-events`, { headers: UNIT_A }, env);

    expect(await response.json()).toMatchObject({ incomplete: true });
    expect(await refusals(END, 'INVALID_CONTRACT_QUERY')).toBe(1);
    expect((await endReason(handle)).status).toBe(200);
  });
});
