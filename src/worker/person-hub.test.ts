import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { CURRENT_ADL_CRITERIA } from '@shared/modules/adl-criteria';
import { createApp, type AppDependencies } from './app';
import { registryModule } from './modules/registry/manifest';
import { moveToServiceUnit, seedAccount } from './test/accounts';
import { exampleModule } from './test/example-module';
import { activateModule } from './test/modules';
import { named, recordStatus, recordSupportingCareUnit, registeringAnyway } from './test/registry';

/**
 * The person page as hub (#20; #1 stories 93, 95, 96), through the Worker HTTP API
 * against Local D1: each section's state, last confirmation and history, the open
 * items, the Supporting Care Units and the Transfer request. Synthetic Data only
 * (ADR-0018): every name, number and code is made up.
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
/** 10:00 on 15 December 2026 in Thailand. */
const NOW = Date.parse('2026-12-15T03:00:00.000Z');
const LATER = Date.parse('2026-12-16T03:00:00.000Z');

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000020a1';
const UNIT_A_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000020a2';
const UNIT_B_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000020a3';
const DHO_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000020a4';
const MOVING_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000020a6';
const AUDITOR_ID = '0b9f6a2e-0000-4000-8000-0000000020a5';

const as = (subject: string, session = 'session-1') => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': session,
});
const ADMIN = as('hub-admin');
const UNIT_A = as('hub-unit-a');
const DHO = as('hub-dho');
const MOVING = as('hub-moving');
const AUDITOR = as('hub-auditor');

const UNIT_A_ID = 'SU-T20-A';
const UNIT_B_ID = 'SU-T20-B';
const UNIT_C_ID = 'SU-T20-C';
const SUBDISTRICT = '990120';
const VILLAGE = '99012001';
const BY_UNIT_A = 'เจ้าหน้าที่ hub-unit-a';

const at = (now: number): AppDependencies => ({ now: () => now });

function send(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  dependencies: AppDependencies = at(NOW),
) {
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

const read = (url: string, headers: Record<string, string>, now = NOW) =>
  createApp(at(now)).request(url, { headers }, env);

/** The minimum registration (ADL 5/20, Home-bound), with what a test changes. */
async function register(fullName: string, change: object = {}, headers = UNIT_A) {
  const response = await registeringAnyway((body) => send(`${REGISTRY}/people`, headers, body), {
    ...named(fullName),
    sex: 'female',
    dateOfBirth: { precision: 'year', year: 1940 },
    dwelling: { houseNumber: '20', villageCode: VILLAGE },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 5, carriedOutOn: '2026-12-10' },
    ...change,
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

const post = (handle: string, path: string, body: unknown = {}, headers = UNIT_A, now = NOW) =>
  send(`${REGISTRY}/people/${handle}/${path}`, headers, body, at(now));

interface Stamp {
  at: string;
  by: string | null;
}
interface OpenItem {
  kind: string;
  opened: Stamp;
  [detail: string]: unknown;
}
interface PersonPage {
  openItems: OpenItem[];
  recorded: Record<string, Stamp | null>;
  canRequestTransfer: boolean;
  supportingUnits: unknown;
  caregivers: { handle: string; name: string; contactNumbers: { handle: string }[] }[];
  contactNumbers: { handle: string }[];
  contactNumberHistory: unknown;
  dwelling: { handle: string };
  residenceHistory: unknown;
  careNetworkHistory: unknown;
  deviceHistory: unknown;
  memberships: unknown;
  primaryCaregiverHistory: unknown;
  noCaregiverHistory: unknown;
  noDeviceHistory: unknown;
  responsibleUnit: { kind: string; serviceUnitId?: string };
  sections: Record<string, { parts: { part: string; state: string }[]; confirmed: Stamp | null }>;
  devices: { state: string; entries?: { handle: string; device: string }[] };
}

async function personPage(handle: string, headers: Record<string, string> = UNIT_A) {
  const response = await read(`${REGISTRY}/people/${handle}`, headers);
  expect(response.status).toBe(200);
  return ((await response.json()) as { person: PersonPage }).person;
}

interface AuditEntry {
  actorId: string;
  outcome: string;
  reason: string | null;
  targetReference: string | null;
}

async function auditEntries(action: string): Promise<AuditEntry[]> {
  const response = await send(`${BASE}/api/audit/search`, AUDITOR, {
    filters: { moduleId: 'registry', action },
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as { entries: AuditEntry[] }).entries;
}

async function refusalOf(response: Response) {
  return { status: response.status, ...((await response.json()) as { error: { code: string } }) };
}

/** The District Health Office's own handle for the Person of this name, from its list. */
const officeHandleOf = async (fullName: string) => (await handleIn(fullName, DHO))!;

/** The handle this caller's own people list gives for the Person of this name, if they are on it. */
async function handleIn(fullName: string, headers: Record<string, string>) {
  const response = await read(`${REGISTRY}/people`, headers);
  expect(response.status).toBe(200);
  const { people, hasMore } = (await response.json()) as {
    people: { handle: string; fullName: string }[];
    hasMore: boolean;
  };
  // One page holds every Person this file registers, so absent means not on the list.
  expect(hasMore).toBe(false);
  return people.find((person) => person.fullName === fullName)?.handle;
}

/** Records an ADL Assessment carried out on the day of `now`. */
async function assess(handle: string, totalScore: number, now: number) {
  const body = {
    totalScore,
    carriedOutOn: new Date(now).toISOString().slice(0, 10),
    assessor: { kind: 'account' },
    dataSource: 'home_visit',
    criteriaVersion: CURRENT_ADL_CRITERIA.version,
  };
  expect((await post(handle, 'adl-assessments', body, UNIT_A, now)).status).toBe(201);
}

/** A section's parts as `part: state`, to read at a glance. */
const partsOf = (page: PersonPage, section: string) =>
  Object.fromEntries(page.sections[section]!.parts.map(({ part, state }) => [part, state]));

beforeAll(async () => {
  for (const [userId, subject, roles, permissionSets] of [
    [ADMIN_ID, 'hub-admin', [{ role: 'system_administrator' }], []],
    [UNIT_A_STAFF_ID, 'hub-unit-a', [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }], []],
    [UNIT_B_STAFF_ID, 'hub-unit-b', [{ role: 'service_unit_staff', serviceUnitId: UNIT_B_ID }], []],
    [MOVING_STAFF_ID, 'hub-moving', [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }], []],
    [DHO_STAFF_ID, 'hub-dho', [{ role: 'district_health_office_staff' }], []],
    [AUDITOR_ID, 'hub-auditor', [], ['audit_viewer']],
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
  const masterData = `${REGISTRY}/master-data`;
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ตำบลฮับสมมติ' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านฮับหนึ่ง' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_A_ID, name: 'รพ.สต.ฮับเอ', kind: 'health_promoting_hospital' },
    ],
    [
      '/service-units',
      { serviceUnitId: UNIT_B_ID, name: 'สสช.ฮับบี', kind: 'community_health_station' },
    ],
    [
      '/service-units',
      { serviceUnitId: UNIT_C_ID, name: 'รพ.สต.ฮับซี', kind: 'health_promoting_hospital' },
    ],
  ] as const) {
    expect((await send(`${masterData}${path}`, ADMIN, body)).status).toBe(201);
  }
});

describe('each registry section says what is recorded, not recorded or unknown (#1 story 93)', () => {
  it('tells the three states apart, part by part, right after the minimum registration', async () => {
    const handle = await register('นางทดสอบ สถานะแต่ละส่วน', {
      sex: 'unknown',
      dateOfBirth: { precision: 'unknown' },
      nationalId: { answer: 'reason', reason: 'not_yet_known' },
    });

    const page = await personPage(handle);

    expect(partsOf(page, 'identity')).toEqual({
      name: 'recorded',
      sex: 'unknown',
      date_of_birth: 'unknown',
      national_id: 'unknown',
      contact_numbers: 'not_recorded',
    });
    expect(partsOf(page, 'residence')).toEqual({
      address: 'recorded',
      dwelling_location: 'not_recorded',
    });
    expect(partsOf(page, 'care_network')).toEqual({ caregiver: 'not_recorded' });
    expect(partsOf(page, 'health')).toEqual({
      adl: 'recorded',
      medical_device_dependency: 'not_recorded',
    });
    expect(partsOf(page, 'memberships')).toEqual({ memberships: 'recorded' });
    expect(partsOf(page, 'responsible_units')).toEqual({ responsible_unit: 'recorded' });
  });
});

describe('each registry section says when and by whom it was last confirmed (#1 story 93)', () => {
  it('names the last thing recorded in the section, an end included, and nobody while nothing is', async () => {
    const handle = await register('นางทดสอบ ยืนยันล่าสุด');
    const atRegistration = { at: new Date(NOW).toISOString(), by: BY_UNIT_A };
    const before = await personPage(handle);
    expect(before.sections.identity!.confirmed).toEqual(atRegistration);
    expect(before.sections.residence!.confirmed).toEqual(atRegistration);
    expect(before.sections.health!.confirmed).toEqual(atRegistration);
    expect(before.sections.memberships!.confirmed).toEqual(atRegistration);
    expect(before.sections.responsible_units!.confirmed).toEqual(atRegistration);
    expect(before.sections.care_network!.confirmed).toBeNull();

    const added = await post(handle, 'devices', { device: 'air_mattress' });
    expect(added.status).toBe(201);
    const device = (await personPage(handle)).devices.entries![0]!;
    // The office's handle for the same Person comes from its own list.
    const office = await officeHandleOf('นางทดสอบ ยืนยันล่าสุด');
    const officeDevice = (await personPage(office, DHO)).devices.entries![0]!;
    expect(officeDevice.device).toBe(device.device);
    expect((await post(office, `devices/${officeDevice.handle}/end`, {}, DHO, LATER)).status).toBe(
      200,
    );
    expect(
      (
        await post(
          office,
          'contact-numbers',
          { owner: { kind: 'person' }, number: '0810000020' },
          DHO,
          LATER,
        )
      ).status,
    ).toBe(201);
    expect((await post(office, 'no-caregiver', {}, DHO, LATER)).status).toBe(201);

    const after = await personPage(handle);
    const byTheOffice = { at: new Date(LATER).toISOString(), by: 'เจ้าหน้าที่ hub-dho' };
    expect(after.sections.identity!.confirmed).toEqual(byTheOffice);
    expect(after.sections.health!.confirmed).toEqual(byTheOffice);
    expect(after.sections.care_network!.confirmed).toEqual(byTheOffice);
    expect(after.sections.residence!.confirmed).toEqual(atRegistration);
  });
});

const brokenSink = {
  statementFor: (db: D1Database) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
};
const REQUEST = { receivingUnitId: UNIT_B_ID, reason: 'ย้ายไปอยู่กับลูก' };

describe('a Vulnerability Membership is confirmed by each new assessment (#1 story 93)', () => {
  it('moves on when an assessment finds the same Dependency Level again', async () => {
    const handle = await register('นางทดสอบ ยืนยันระดับเดิม');

    await assess(handle, 6, LATER);

    expect((await personPage(handle)).sections.memberships!.confirmed).toEqual({
      at: new Date(LATER).toISOString(),
      by: BY_UNIT_A,
    });
  });
});

describe('a Transfer is requested from the person page (#1 story 96; #4 story 107)', () => {
  it('lands as a pending request with its reason, and the Primary Responsible Unit stays', async () => {
    const handle = await register('นางทดสอบ ขอโอน');

    const response = await post(handle, 'transfer-request', {
      receivingUnitId: UNIT_B_ID,
      reason: 'ย้ายไปอยู่กับลูกในเขต สสช.ฮับบี',
    });

    expect(response.status).toBe(201);
    const page = await personPage(handle);
    expect(page.openItems).toEqual([
      {
        kind: 'transfer_request',
        requestingUnit: { serviceUnitId: UNIT_A_ID, name: 'รพ.สต.ฮับเอ' },
        receivingUnit: { serviceUnitId: UNIT_B_ID, name: 'สสช.ฮับบี' },
        reason: 'ย้ายไปอยู่กับลูกในเขต สสช.ฮับบี',
        opened: { at: new Date(NOW).toISOString(), by: BY_UNIT_A },
        // Only whoever decides it opens the request itself (#59).
        handle: null,
        // The unit that asked may withdraw it.
        withdrawal: expect.any(String),
      },
    ]);
    expect(page.responsibleUnit).toMatchObject({ kind: 'unit', serviceUnitId: UNIT_A_ID });
  });

  it.each([
    ['no reason', { reason: '   ' }, 422, 'REASON_REQUIRED'],
    ['the current unit as the receiving unit', { receivingUnitId: UNIT_A_ID }, 422, 'SAME_UNIT'],
    [
      'a unit not in master data',
      { receivingUnitId: 'SU-T20-NONE' },
      422,
      'SERVICE_UNIT_NOT_FOUND',
    ],
  ])('is refused with %s, and no request waits', async (_case, change, status, code) => {
    const handle = await register('นางทดสอบ ขอโอนไม่ได้');

    const response = await post(handle, 'transfer-request', { ...REQUEST, ...change });

    expect(await refusalOf(response)).toMatchObject({ status, error: { code } });
    expect((await personPage(handle)).openItems.map((item) => item.kind)).not.toContain(
      'transfer_request',
    );
  });

  it('is refused while another request is pending, also when two are sent at once, and keeps the first', async () => {
    const handle = await register('นางทดสอบ ขอโอนซ้ำ');
    const responses = await Promise.all([
      post(handle, 'transfer-request', REQUEST),
      post(handle, 'transfer-request', REQUEST),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);

    const third = await post(handle, 'transfer-request', { ...REQUEST, reason: 'ขออีกครั้ง' });

    expect(await refusalOf(third)).toMatchObject({
      status: 409,
      error: { code: 'TRANSFER_PENDING' },
    });
    expect((await personPage(handle)).openItems).toEqual([
      expect.objectContaining({ kind: 'transfer_request', reason: REQUEST.reason }),
    ]);
  });

  it.each([
    ['Deceased', { kind: 'vital', status: 'deceased' }],
    ['Registered in Error', { kind: 'registration', status: 'registered_in_error' }],
  ] as const)('is refused for a Person who is %s', async (state, change) => {
    const fullName = `นางทดสอบ ${state}`;
    const handle = await register(fullName);
    await recordStatus(env.DB, fullName, change);

    const response = await post(handle, 'transfer-request', REQUEST);

    expect(await refusalOf(response)).toMatchObject({
      status: 409,
      error: { code: 'NOTHING_TO_TRANSFER' },
    });
  });

  it('is offered to the Primary Responsible Unit while nothing is pending, never to the District Health Office', async () => {
    const fullName = 'นางทดสอบ ใครขอโอนได้';
    const handle = await register(fullName);
    const office = await officeHandleOf(fullName);
    expect((await personPage(handle)).canRequestTransfer).toBe(true);
    expect((await personPage(office, DHO)).canRequestTransfer).toBe(false);

    await post(handle, 'transfer-request', REQUEST);

    expect((await personPage(handle)).canRequestTransfer).toBe(false);
  });

  // Characterization: the action is granted to Service Unit Staff alone, and every refusal is recorded.
  it('is refused to the District Health Office, which transfers directly instead, and the refusal is recorded', async () => {
    const fullName = 'นางทดสอบ สสอ ขอโอน';
    await register(fullName);
    const office = await officeHandleOf(fullName);

    const response = await post(office, 'transfer-request', REQUEST, DHO);

    expect(response.status).toBe(403);
    expect((await personPage(office, DHO)).openItems).toEqual([]);
    expect(await auditEntries('transfer.request')).toContainEqual(
      expect.objectContaining({ actorId: DHO_STAFF_ID, outcome: 'refused' }),
    );
  });

  // Characterization: the entry names the reason, never the units before or after.
  it('is recorded in the Audit Log with its reason, and is not saved when the Audit Log cannot be written', async () => {
    const handle = await register('นางทดสอบ ขอโอนมีหลักฐาน');
    const unsaved = await send(`${REGISTRY}/people/${handle}/transfer-request`, UNIT_A, REQUEST, {
      ...at(NOW),
      auditSink: brokenSink,
    });
    expect(unsaved.status).toBe(503);
    expect((await personPage(handle)).openItems).toEqual([]);

    const reason = 'เหตุผลเฉพาะของคำขอนี้';
    expect((await post(handle, 'transfer-request', { ...REQUEST, reason })).status).toBe(201);

    const entry = (await auditEntries('transfer.request')).find((e) => e.reason === reason);
    expect(entry).toMatchObject({ actorId: UNIT_A_STAFF_ID, outcome: 'granted' });
    expect(JSON.stringify(entry)).not.toContain(UNIT_B_ID);
  });
});

describe('the open items about the Person are listed (#1 story 95)', () => {
  it('lists a question about where they live and a pending Transfer, the one opened first first, each with when and by whom', async () => {
    const handle = await register('นางทดสอบ เรื่องค้าง', {
      dwelling: {
        houseNumber: '21',
        villageCode: VILLAGE,
        // Falls in no configured subdistrict boundary, so the village is questioned.
        location: { state: 'unverified', latitude: 10, longitude: 10 },
      },
    });
    await post(handle, 'transfer-request', REQUEST, UNIT_A, LATER);

    const { openItems } = await personPage(handle);

    expect(openItems).toEqual([
      {
        kind: 'data_quality_review',
        ownerModuleId: 'registry',
        itemType: 'village_location_mismatch',
        subjectKind: 'dwelling',
        origin: 'automatic_check',
        opened: { at: new Date(NOW).toISOString(), by: BY_UNIT_A },
        // Only the District Health Office opens one (#55).
        handle: null,
      },
      expect.objectContaining({
        kind: 'transfer_request',
        opened: { at: new Date(LATER).toISOString(), by: BY_UNIT_A },
      }),
    ]);
  });

  it('lists a Person who waits for a unit, and no longer once they are Deceased', async () => {
    const fullName = 'นางทดสอบ รอหน่วย';
    const handle = await register(fullName, { responsibleUnit: { kind: 'unassigned' } }, DHO);
    expect((await personPage(handle, DHO)).openItems).toEqual([
      {
        kind: 'unassigned',
        opened: { at: new Date(NOW).toISOString(), by: 'เจ้าหน้าที่ hub-dho' },
      },
    ]);

    await recordStatus(env.DB, fullName, { kind: 'vital', status: 'deceased' });

    expect((await personPage(handle, DHO)).openItems).toEqual([]);
  });
});

describe('Supporting Care Units are shown, and open no access (#1 story 96; ADR-0009)', () => {
  it('shows the units that support the Person now and those that did, beside the Primary Responsible Unit', async () => {
    const fullName = 'นางทดสอบ มีหน่วยร่วมดูแล';
    const handle = await register(fullName);
    expect((await personPage(handle)).supportingUnits).toEqual({ current: [], earlier: [] });
    const by = UNIT_A_STAFF_ID;
    await recordSupportingCareUnit(env.DB, fullName, {
      serviceUnitId: UNIT_C_ID,
      from: '2026-12-01T03:00:00.000Z',
      to: '2026-12-08T03:00:00.000Z',
      by,
    });
    await recordSupportingCareUnit(env.DB, fullName, {
      serviceUnitId: UNIT_B_ID,
      from: '2026-12-09T03:00:00.000Z',
      by,
    });

    const page = await personPage(handle);

    expect(page.supportingUnits).toEqual({
      current: [
        {
          serviceUnitId: UNIT_B_ID,
          name: 'สสช.ฮับบี',
          from: '2026-12-09',
          recorded: { at: '2026-12-09T03:00:00.000Z', by: BY_UNIT_A },
        },
      ],
      earlier: [
        {
          serviceUnitId: UNIT_C_ID,
          name: 'รพ.สต.ฮับซี',
          from: '2026-12-01',
          to: '2026-12-08',
          recorded: { at: '2026-12-01T03:00:00.000Z', by: BY_UNIT_A },
          ended: { at: '2026-12-08T03:00:00.000Z', by: BY_UNIT_A },
        },
      ],
    });
    expect(page.responsibleUnit).toMatchObject({ kind: 'unit', serviceUnitId: UNIT_A_ID });
  });

  // Characterization: Organization Scope reaches a Person only through the Primary
  // Responsible Unit, inside the query (ADR-0009, BEH-002; 9GotStory/care-map#103).
  it('keeps the Person off the supporting unit’s list and refuses its staff by handle, and the refusal is audited', async () => {
    const fullName = 'นางทดสอบ หน่วยร่วมเข้าไม่ถึง';
    await register(fullName);
    await recordSupportingCareUnit(env.DB, fullName, {
      serviceUnitId: UNIT_B_ID,
      from: '2026-12-09T03:00:00.000Z',
      by: UNIT_A_STAFF_ID,
    });
    // A handle given while the Person was in this member of staff's reach.
    await moveToServiceUnit(env.DB, MOVING_STAFF_ID, UNIT_A_ID);
    const handle = await handleIn(fullName, MOVING);
    expect((await read(`${REGISTRY}/people/${handle}`, MOVING)).status).toBe(200);
    await moveToServiceUnit(env.DB, MOVING_STAFF_ID, UNIT_B_ID);

    const refused = await read(`${REGISTRY}/people/${handle}`, MOVING);

    expect(await refusalOf(refused)).toMatchObject({
      status: 404,
      error: { code: 'PERSON_NOT_FOUND' },
    });
    expect((await refusalOf(await post(handle!, 'transfer-request', REQUEST, MOVING))).status).toBe(
      404,
    );
    expect(await handleIn(fullName, MOVING)).toBeUndefined();
    const [registered] = (await auditEntries('person.read')).filter(
      (entry) => entry.actorId === MOVING_STAFF_ID && entry.outcome === 'granted',
    );
    expect(registered!.targetReference).not.toBeNull();
    expect(await auditEntries('person.read')).toContainEqual(
      expect.objectContaining({
        actorId: MOVING_STAFF_ID,
        outcome: 'refused',
        reason: 'PERSON_NOT_FOUND',
        targetReference: registered!.targetReference,
      }),
    );
  });
});

describe('each registry section shows its history (#1 story 93; 9GotStory/care-map#182)', () => {
  const addCaregiver = (handle: string, name: string, effectiveDate: string, primary = false) =>
    post(handle, 'caregivers', { who: { name }, role: 'child', primary, effectiveDate });
  const caregiverNamed = async (handle: string, name: string) =>
    (await personPage(handle)).caregivers.find((caregiver) => caregiver.name === name)!.handle;

  it('shows who was Primary Caregiver from when to when, whether another took over or they left', async () => {
    const handle = await register('นางทดสอบ ผู้ดูแลหลักเปลี่ยน');
    await addCaregiver(handle, 'นายสมมุติ คนแรก', '2026-12-01', true);
    await addCaregiver(handle, 'นางสมมุติ คนสอง', '2026-12-05', true);
    expect((await personPage(handle)).caregivers).toEqual([
      expect.objectContaining({ name: 'นายสมมุติ คนแรก', primary: false, primarySince: null }),
      expect.objectContaining({
        name: 'นางสมมุติ คนสอง',
        primary: true,
        primarySince: '2026-12-05',
      }),
    ]);

    const second = await caregiverNamed(handle, 'นางสมมุติ คนสอง');
    await post(handle, `caregivers/${second}/end`, { effectiveDate: '2026-12-10' });

    const recorded = { at: new Date(NOW).toISOString(), by: BY_UNIT_A };
    expect((await personPage(handle)).primaryCaregiverHistory).toEqual([
      { name: 'นางสมมุติ คนสอง', from: '2026-12-05', to: '2026-12-10', recorded },
      { name: 'นายสมมุติ คนแรก', from: '2026-12-01', to: '2026-12-05', recorded },
    ]);
  });

  it('shows when No Caregiver and No Device were in effect before, and who recorded what ended them', async () => {
    const handle = await register('นางทดสอบ เคยไม่มีผู้ดูแล');
    await post(handle, 'no-caregiver', { effectiveDate: '2026-12-01' });
    await post(handle, 'no-device', { effectiveDate: '2026-12-02' });
    const before = await personPage(handle);
    expect([before.noCaregiverHistory, before.noDeviceHistory]).toEqual([[], []]);

    await addCaregiver(handle, 'นายสมมุติ มาดูแล', '2026-12-06');
    await post(handle, 'devices', { device: 'air_mattress', effectiveDate: '2026-12-07' });

    const recorded = { at: new Date(NOW).toISOString(), by: BY_UNIT_A };
    const page = await personPage(handle);
    expect(page.noCaregiverHistory).toEqual([{ from: '2026-12-01', to: '2026-12-06', recorded }]);
    expect(page.noDeviceHistory).toEqual([{ from: '2026-12-02', to: '2026-12-07', recorded }]);
  });

  /** A Dwelling Correction of where the Person lives now, to this house number. */
  async function correctDwelling(handle: string, houseNumber: string, now = NOW) {
    const url = `${REGISTRY}/dwellings/${(await personPage(handle)).dwelling.handle}`;
    const { dwelling } = (await (await read(url, UNIT_A)).json()) as {
      dwelling: { residentsSeen: string };
    };
    return send(
      `${url}/correction`,
      UNIT_A,
      { houseNumber, villageCode: VILLAGE, residentsSeen: dwelling.residentsSeen },
      at(now),
    );
  }

  it('says who recorded that the Person lives there apart from who recorded the address', async () => {
    const handle = await register('นางทดสอบ แก้ที่อยู่ภายหลัง', {
      dwelling: { houseNumber: '60', villageCode: VILLAGE },
    });
    expect((await correctDwelling(handle, '60/1', LATER)).status).toBe(200);

    expect((await personPage(handle)).recorded).toMatchObject({
      residence: { at: new Date(NOW).toISOString(), by: BY_UNIT_A },
      dwelling: { at: new Date(LATER).toISOString(), by: BY_UNIT_A },
    });
  });

  it('keeps what a Dwelling Correction replaced after the Person moves on, and none made before they moved in', async () => {
    const housemate = await register('นางทดสอบ อยู่บ้านนี้ก่อน', {
      dwelling: { houseNumber: '40', villageCode: VILLAGE },
    });
    const handle = await register('นางทดสอบ ย้ายเข้าทีหลัง', {
      dwelling: { houseNumber: '50', villageCode: VILLAGE },
    });
    expect((await correctDwelling(housemate, '40/1')).status).toBe(200);
    expect((await correctDwelling(handle, '50/1')).status).toBe(200);
    const { dwelling } = await personPage(housemate);

    const moved = await post(
      handle,
      'relocation',
      { dwelling: { handle: dwelling.handle }, effectiveDate: '2026-12-16' },
      UNIT_A,
      LATER,
    );
    expect(moved.status).toBe(200);

    expect((await personPage(handle)).residenceHistory).toEqual({
      earlier: [
        expect.objectContaining({ address: expect.objectContaining({ houseNumber: '50/1' }) }),
      ],
      corrections: [
        {
          before: expect.objectContaining({ houseNumber: '50' }),
          recorded: { at: new Date(NOW).toISOString(), by: BY_UNIT_A },
        },
      ],
    });
  });

  it('keeps a Primary Caregiver period that ended on the day it began', async () => {
    const handle = await register('นางทดสอบ ผู้ดูแลหลักวันเดียว');
    await addCaregiver(handle, 'นายสมมุติ หลักวันเดียว', '2026-12-01');
    const caregiver = await caregiverNamed(handle, 'นายสมมุติ หลักวันเดียว');
    await post(handle, `caregivers/${caregiver}/primary`);

    // Recorded the day after, as having ended the day they became primary.
    const body = { effectiveDate: '2026-12-15' };
    const ended = await post(handle, `caregivers/${caregiver}/end`, body, UNIT_A, LATER);
    expect(ended.status).toBe(200);

    expect((await personPage(handle)).primaryCaregiverHistory).toEqual([
      expect.objectContaining({ from: '2026-12-15', to: '2026-12-15' }),
    ]);
  });

  it('says who recorded the end of each Caregiver, device and Vulnerability Membership, and who recorded the one in effect', async () => {
    const handle = await register('นางทดสอบ ใครบันทึกสิ้นสุด');
    await addCaregiver(handle, 'นายสมมุติ เลิกดูแล', '2026-12-01');
    await post(handle, 'devices', { device: 'air_mattress', effectiveDate: '2026-12-01' });
    const page = await personPage(handle);
    await post(handle, `caregivers/${page.caregivers[0]!.handle}/end`, {}, UNIT_A, LATER);
    await post(handle, `devices/${page.devices.entries![0]!.handle}/end`, {}, UNIT_A, LATER);
    await assess(handle, 3, LATER);

    const recorded = { at: new Date(LATER).toISOString(), by: BY_UNIT_A };
    const after = await personPage(handle);
    expect(after.careNetworkHistory).toEqual([expect.objectContaining({ recorded })]);
    expect(after.deviceHistory).toEqual([expect.objectContaining({ recorded })]);
    expect(after.memberships).toEqual({
      current: [expect.objectContaining({ vulnerabilityGroup: 'bed_bound', recorded })],
      earlier: [expect.objectContaining({ vulnerabilityGroup: 'home_bound', recorded })],
    });
  });

  // Characterization: a later record decides, so a period it dates from before never took effect.
  it('keeps no Primary Caregiver period that a later record dates from before it began', async () => {
    const handle = await register('นางทดสอบ ผู้ดูแลหลักย้อนหลัง');
    await addCaregiver(handle, 'นายสมมุติ ดูแลก่อน', '2026-12-01');
    await addCaregiver(handle, 'นางสมมุติ ดูแลทีหลัง', '2026-12-10', true);
    const first = await caregiverNamed(handle, 'นายสมมุติ ดูแลก่อน');

    await post(handle, `caregivers/${first}/primary`, { effectiveDate: '2026-12-05' });

    expect((await personPage(handle)).primaryCaregiverHistory).toEqual([]);
  });

  it('shows where the Person lived before and what a Dwelling Correction replaced, with who recorded each', async () => {
    const handle = await register('นางทดสอบ ย้ายแล้วแก้เลข', {
      dwelling: { houseNumber: '30', villageCode: VILLAGE },
    });
    expect((await personPage(handle)).residenceHistory).toEqual({ earlier: [], corrections: [] });
    const moved = await post(
      handle,
      'relocation',
      { dwelling: { houseNumber: '31', villageCode: VILLAGE }, effectiveDate: '2026-12-16' },
      UNIT_A,
      LATER,
    );
    expect(moved.status).toBe(200);
    const corrected = await correctDwelling(handle, '31/1', LATER);
    expect(corrected.status).toBe(200);

    const recorded = { at: new Date(LATER).toISOString(), by: BY_UNIT_A };
    expect((await personPage(handle)).residenceHistory).toEqual({
      earlier: [
        {
          address: expect.objectContaining({
            houseNumber: '30',
            village: { code: VILLAGE, villageNumber: 1, name: 'บ้านฮับหนึ่ง' },
          }),
          from: '2026-12-15',
          to: '2026-12-16',
          recorded,
        },
      ],
      corrections: [{ before: expect.objectContaining({ houseNumber: '31' }), recorded }],
    });
  });

  it('shows the numbers no longer in use, the Person’s own and a Caregiver’s, with from when to when', async () => {
    const handle = await register('นางทดสอบ เบอร์เก่า');
    await addCaregiver(handle, 'นายสมมุติ เปลี่ยนเบอร์', '2026-12-01');
    const caregiver = await caregiverNamed(handle, 'นายสมมุติ เปลี่ยนเบอร์');
    for (const [owner, number] of [
      [{ kind: 'person' }, '0810000021'],
      [{ kind: 'member', handle: caregiver }, '0810000022'],
    ] as const) {
      const body = { owner, number, effectiveDate: '2026-12-02' };
      expect((await post(handle, 'contact-numbers', body)).status).toBe(201);
    }
    const page = await personPage(handle);
    const end = (number: { handle: string }, effectiveDate: string) =>
      post(handle, `contact-numbers/${number.handle}/end`, { effectiveDate });
    await end(page.contactNumbers[0]!, '2026-12-08');
    await end(page.caregivers[0]!.contactNumbers[0]!, '2026-12-09');

    const recorded = { at: new Date(NOW).toISOString(), by: BY_UNIT_A };
    expect((await personPage(handle)).contactNumberHistory).toEqual([
      {
        memberName: 'นายสมมุติ เปลี่ยนเบอร์',
        number: '0810000022',
        from: '2026-12-02',
        to: '2026-12-09',
        recorded,
      },
      { memberName: null, number: '0810000021', from: '2026-12-02', to: '2026-12-08', recorded },
    ]);
  });
});

describe('an Activated Module adds its own section for a Person enrolled in it (#1 story 94; ADR-0013)', () => {
  const EXAMPLE = `${BASE}/api/modules/example`;
  const withExample = { ...at(NOW), modules: [registryModule, exampleModule] };
  const section = (handle: string, headers: Record<string, string>) =>
    createApp(withExample).request(`${EXAMPLE}/people/${handle}/section`, { headers }, env);

  beforeAll(async () => {
    await activateModule(
      env.DB,
      exampleModule.moduleId,
      exampleModule.processingDeclaration.version,
      ADMIN_ID,
    );
  });

  it('answers with the section by the page’s own handle, and with none for a Person not enrolled', async () => {
    const enrolled = await register('นางทดสอบ อยู่ในโมดูล');
    const other = await register('นางทดสอบ ไม่อยู่ในโมดูล');
    const enrolment = { note: 'ติดตามทุกเดือน' };
    expect(
      (await send(`${EXAMPLE}/people/${enrolled}/enrolment`, UNIT_A, enrolment, withExample))
        .status,
    ).toBe(201);

    expect(await (await section(enrolled, UNIT_A)).json()).toEqual({ section: enrolment });
    expect(await (await section(other, UNIT_A)).json()).toEqual({ section: null });
  });

  it('refuses it outside the reader’s reach, and to a role the Module grants nothing', async () => {
    const fullName = 'นางทดสอบ โมดูลนอกขอบเขต';
    await register(fullName);
    await moveToServiceUnit(env.DB, MOVING_STAFF_ID, UNIT_A_ID);
    const handle = (await handleIn(fullName, MOVING))!;
    expect((await section(handle, MOVING)).status).toBe(200);
    await moveToServiceUnit(env.DB, MOVING_STAFF_ID, UNIT_B_ID);

    expect(await refusalOf(await section(handle, MOVING))).toMatchObject({
      status: 404,
      error: { code: 'PERSON_NOT_FOUND' },
    });
    expect(await refusalOf(await section(handle, ADMIN))).toMatchObject({
      status: 403,
      error: { code: 'FORBIDDEN' },
    });
  });
});
