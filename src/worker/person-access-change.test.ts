import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import type { RoleAssignment } from '@shared/schemas/access';
import type { ModuleActivationStatus } from '@shared/schemas/modules';
import { createApp, type AppDependencies } from './app';
import { seedAccount } from './test/accounts';
import { registeringAnyway } from './test/registry';

/**
 * Who reaches a Person as an account's access changes (9GotStory/care-map#101), through the
 * Worker HTTP API against Local D1: a System Administrator only by a grant the Audit Log holds
 * (BEH-004), and nobody by a Permission that was taken away (BEH-005). Every change of access
 * goes through account management, as a System Administrator makes it. Synthetic Data only
 * (ADR-0018): every name and code is made up.
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const ACCOUNTS = `${BASE}/api/accounts`;
const NOW = Date.parse('2026-12-22T03:00:00.000Z');

type Headers = Record<string, string>;

/** Who is asking, always in the one sign-in session: nobody signs out in these tests. */
const as = (subject: string): Headers => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': 'session-1',
});

const GRANTER_ID = '0b9f6a2e-0000-4000-8000-0000000101a1';
const GRANTED_ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000101a2';
const OWN_ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000101a3';
const LEAVING_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000101b3';
const STEWARD_ID = '0b9f6a2e-0000-4000-8000-0000000101b4';
const GRANTER = as('access-granter');
const GRANTED_ADMIN = as('access-granted-admin');
const OWN_ADMIN = as('access-own-admin');
const UNIT_A = as('access-unit-a');
const UNIT_B = as('access-unit-b');
const LEAVING_STAFF = as('access-leaving-staff');
const STEWARD = as('access-steward');
const AUDITOR = as('access-auditor');

const UNIT_A_ID = 'SU-T101-A';
const UNIT_B_ID = 'SU-T101-B';
const SUBDISTRICT = '990180';
const VILLAGE = '99018001';

const SYSTEM_ADMINISTRATOR: RoleAssignment = { role: 'system_administrator' };
const OFFICE_STAFF: RoleAssignment = { role: 'district_health_office_staff' };
const staffOf = (serviceUnitId: string): RoleAssignment => ({
  role: 'service_unit_staff',
  serviceUnitId,
});

const dependencies: AppDependencies = {
  now: () => NOW,
  moduleStatuses: {
    read: async () => new Map<string, ModuleActivationStatus>([['registry', 'activated']]),
  },
};

const read = (url: string, headers: Headers) =>
  createApp(dependencies).request(url, { headers }, env);

const send = (method: 'POST' | 'PUT', url: string, headers: Headers, body: unknown) =>
  createApp(dependencies).request(
    url,
    {
      method,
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

/** Registers a Person with the minimum a Service Unit Staff member records (#1 story 75). */
async function register(headers: Headers, fullName: string): Promise<string> {
  const response = await registeringAnyway(
    (body) => send('POST', `${REGISTRY}/people`, headers, body),
    {
      fullName,
      sex: 'female',
      dateOfBirth: { precision: 'year', year: 1948 },
      dwelling: { houseNumber: '101/1', villageCode: VILLAGE },
      nationalId: { answer: 'reason', reason: 'no_card' },
      adl: { totalScore: 3, carriedOutOn: '2026-12-21' },
    },
  );
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

/** The people list as this account is given it, each Person with a handle of this session. */
async function myPeople(headers: Headers) {
  const response = await read(`${REGISTRY}/people`, headers);
  expect(response.status).toBe(200);
  return ((await response.json()) as { people: { handle: string; fullName: string }[] }).people;
}

const personPage = (handle: string, headers: Headers) =>
  read(`${REGISTRY}/people/${handle}`, headers);

/** Changes an account's roles and permission sets, as account management does. */
const changeAccess = (
  by: Headers,
  userId: string,
  access: { roles: RoleAssignment[]; permissionSets: string[]; reason: string },
) => send('PUT', `${ACCOUNTS}/${userId}/access`, by, access);

interface Entry {
  actorId: string;
  action: string;
  moduleId: string;
  targetReference: string | null;
  outcome: string;
  reason: string | null;
  /** The roles and permission sets the actor held as the entry was written. */
  authorizationContext: { roles: RoleAssignment[]; permissionSets: string[] } | null;
}

/** Audit Log entries, read through the Audit Viewer. */
async function auditEntries(filters: Record<string, string>): Promise<Entry[]> {
  const response = await send('POST', `${BASE}/api/audit/search`, AUDITOR, { filters });
  expect(response.status).toBe(200);
  return ((await response.json()) as { entries: Entry[] }).entries;
}

/** The changes of access made to this account, as the Audit Log has them: by whom and why. */
async function accessChangesTo(userId: string) {
  const entries = await auditEntries({ targetReference: userId });
  return entries.map(({ actorId, moduleId, action, outcome, reason }) => ({
    actorId,
    moduleId,
    action,
    outcome,
    reason,
  }));
}

/** A change of access that took effect, as account management records it. */
const accessChanged = (actorId: string, reason: string) => ({
  actorId,
  moduleId: 'platform',
  action: 'account.access.change',
  outcome: 'granted',
  reason,
});

/** What this account did in the registry, as the Audit Log has it: the action, how it ended and under which roles. */
async function registryRecordOf(userId: string) {
  const entries = await auditEntries({ actorId: userId, moduleId: 'registry' });
  return entries.map(({ action, outcome, authorizationContext }) => ({
    action,
    outcome,
    roles: authorizationContext?.roles,
  }));
}

beforeAll(async () => {
  for (const [userId, subject] of [
    [GRANTER_ID, 'access-granter'],
    [GRANTED_ADMIN_ID, 'access-granted-admin'],
    [OWN_ADMIN_ID, 'access-own-admin'],
  ] as const) {
    await seedAccount(env.DB, {
      userId,
      displayName: `ผู้ดูแลระบบ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [SYSTEM_ADMINISTRATOR],
    });
  }
  for (const [userId, subject, unit] of [
    ['0b9f6a2e-0000-4000-8000-0000000101b1', 'access-unit-a', UNIT_A_ID],
    ['0b9f6a2e-0000-4000-8000-0000000101b2', 'access-unit-b', UNIT_B_ID],
    [LEAVING_STAFF_ID, 'access-leaving-staff', UNIT_A_ID],
  ] as const) {
    await seedAccount(env.DB, {
      userId,
      displayName: `เจ้าหน้าที่ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [staffOf(unit)],
    });
  }
  await seedAccount(env.DB, {
    userId: STEWARD_ID,
    displayName: 'นายทะเบียน การเปลี่ยนสิทธิ์',
    status: 'approved',
    issuer: 'test',
    subject: 'access-steward',
    roles: [OFFICE_STAFF],
    permissionSets: ['registry_steward'],
  });
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000101c1',
    displayName: 'ผู้ตรวจสอบ การเปลี่ยนสิทธิ์',
    status: 'approved',
    issuer: 'test',
    subject: 'access-auditor',
    permissionSets: ['audit_viewer'],
  });
  // Master data through the registry's own service, as a System Administrator keeps it (#9).
  const masterData = `${REGISTRY}/master-data`;
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ตำบลเปลี่ยนสิทธิ์' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านเปลี่ยนสิทธิ์' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_A_ID, name: 'รพ.สต.สมมติเอ', kind: 'health_promoting_hospital' },
    ],
    [
      '/service-units',
      { serviceUnitId: UNIT_B_ID, name: 'สสช.สมมติบี', kind: 'community_health_station' },
    ],
  ] as const) {
    expect((await send('POST', `${masterData}${path}`, GRANTER, body)).status).toBe(201);
  }
});

describe('a System Administrator reaches a Person only by a grant the Audit Log holds (BEH-004)', () => {
  // Characterization: account management records every change of access (#8, #77), and the
  // central authorization service reads the account afresh on each request (#12).
  it('refuses one who is not Service Unit Staff, records that role as another System Administrator gives it, and then shows them that unit alone', async () => {
    const ofUnitA = 'นางสมมติ หน่วยเอ ก่อนให้สิทธิ์';
    const ofUnitB = 'นายสมมติ หน่วยบี ก่อนให้สิทธิ์';
    const handleOfUnitA = await register(UNIT_A, ofUnitA);
    await register(UNIT_B, ofUnitB);

    const before = [
      await read(`${REGISTRY}/people`, GRANTED_ADMIN),
      await personPage(handleOfUnitA, GRANTED_ADMIN),
    ];
    expect(before.map((response) => response.status)).toEqual([403, 403]);

    const grant = {
      roles: [staffOf(UNIT_A_ID), SYSTEM_ADMINISTRATOR],
      permissionSets: [],
      reason: 'ช่วยงานทะเบียนของหน่วยเอ ตามคำสั่งสมมติที่ 3/2569',
    };
    expect((await changeAccess(GRANTER, GRANTED_ADMIN_ID, grant)).status).toBe(200);

    // Who granted, to whom, and why.
    expect(await accessChangesTo(GRANTED_ADMIN_ID)).toEqual([
      accessChanged(GRANTER_ID, grant.reason),
    ]);

    const people = await myPeople(GRANTED_ADMIN);
    const names = people.map((person) => person.fullName);
    expect(names).toContain(ofUnitA);
    expect(names).not.toContain(ofUnitB);
    const reached = people.find((person) => person.fullName === ofUnitA);
    const opened = await personPage(String(reached?.handle), GRANTED_ADMIN);
    expect(opened.status).toBe(200);
    expect(await opened.text()).toContain(ofUnitA);

    // What was granted: each read is recorded with the roles it was decided under.
    expect(await registryRecordOf(GRANTED_ADMIN_ID)).toEqual(
      expect.arrayContaining([
        { action: 'person.list', outcome: 'refused', roles: [SYSTEM_ADMINISTRATOR] },
        { action: 'person.read', outcome: 'refused', roles: [SYSTEM_ADMINISTRATOR] },
        { action: 'person.list', outcome: 'granted', roles: grant.roles },
        { action: 'person.read', outcome: 'granted', roles: grant.roles },
      ]),
    );
  });

  // Characterization: a System Administrator changes their own account since #77 (ADR-0041).
  it('finds one who makes their own account Service Unit Staff as both who granted and to whom, and then shows them that unit alone', async () => {
    const ofUnitA = 'นายสมมติ หน่วยเอ ให้สิทธิ์ตนเอง';
    const ofUnitB = 'นางสมมติ หน่วยบี ให้สิทธิ์ตนเอง';
    await register(UNIT_A, ofUnitA);
    await register(UNIT_B, ofUnitB);
    expect((await read(`${REGISTRY}/people`, OWN_ADMIN)).status).toBe(403);

    const grant = {
      roles: [staffOf(UNIT_B_ID), SYSTEM_ADMINISTRATOR],
      permissionSets: [],
      reason: 'ผู้ดูแลระบบคนเดียวของสำนักงานสมมติทำงานทะเบียนของหน่วยบีด้วย',
    };
    expect((await changeAccess(OWN_ADMIN, OWN_ADMIN_ID, grant)).status).toBe(200);

    expect(await accessChangesTo(OWN_ADMIN_ID)).toEqual([
      accessChanged(OWN_ADMIN_ID, grant.reason),
    ]);

    const people = await myPeople(OWN_ADMIN);
    const names = people.map((person) => person.fullName);
    expect(names).toContain(ofUnitB);
    expect(names).not.toContain(ofUnitA);
    const reached = people.find((person) => person.fullName === ofUnitB);
    expect((await personPage(String(reached?.handle), OWN_ADMIN)).status).toBe(200);
    expect(await registryRecordOf(OWN_ADMIN_ID)).toEqual(
      expect.arrayContaining([
        { action: 'person.list', outcome: 'refused', roles: [SYSTEM_ADMINISTRATOR] },
        { action: 'person.list', outcome: 'granted', roles: grant.roles },
        { action: 'person.read', outcome: 'granted', roles: grant.roles },
      ]),
    );
  });
});

const errorCode = async (response: Response) =>
  ((await response.json()) as { error: { code: string } }).error.code;

describe('a Permission taken away is gone on the next request (BEH-005)', () => {
  // Characterization: the account is read afresh on every request (#6, #12). Account management
  // leaves every account a role, so this one is taken by leaving one that reaches no Person.
  it('refuses the people list and a Person by handle on the request after the role is taken away, in the same session', async () => {
    const fullName = 'นายสมมติ หน่วยเอ ก่อนถอนสิทธิ์';
    const handle = await register(LEAVING_STAFF, fullName);
    expect((await personPage(handle, LEAVING_STAFF)).status).toBe(200);
    expect((await myPeople(LEAVING_STAFF)).map((person) => person.fullName)).toContain(fullName);

    const revocation = {
      roles: [SYSTEM_ADMINISTRATOR],
      permissionSets: [],
      reason: 'พ้นจากงานทะเบียนของหน่วยเอ ตามคำสั่งสมมติที่ 4/2569',
    };
    expect((await changeAccess(GRANTER, LEAVING_STAFF_ID, revocation)).status).toBe(200);

    const listed = await read(`${REGISTRY}/people`, LEAVING_STAFF);
    const opened = await personPage(handle, LEAVING_STAFF);

    expect([listed.status, opened.status]).toEqual([403, 403]);
    expect(await opened.clone().text()).not.toContain(fullName);
    expect([await errorCode(listed), await errorCode(opened)]).toEqual(['FORBIDDEN', 'FORBIDDEN']);
    const refused = await auditEntries({ actorId: LEAVING_STAFF_ID, outcome: 'refused' });
    expect(
      refused.map(({ action, reason, authorizationContext }) => ({
        action,
        reason,
        roles: authorizationContext?.roles,
      })),
    ).toEqual(
      expect.arrayContaining([
        { action: 'person.list', reason: 'FORBIDDEN', roles: [SYSTEM_ADMINISTRATOR] },
        { action: 'person.read', reason: 'FORBIDDEN', roles: [SYSTEM_ADMINISTRATOR] },
      ]),
    );
    expect(refused).toHaveLength(2);
  });

  // Characterization: the Registered in Error preview asks for the permission set on every
  // request (#22). The role stays, so only what the set opened is refused.
  it('refuses the Registered in Error preview the Registry Steward permission set opened on the request after the set is taken away', async () => {
    const fullName = 'นางสมมติ หน่วยเอ นายทะเบียน';
    await register(UNIT_A, fullName);
    const reached = (await myPeople(STEWARD)).find((person) => person.fullName === fullName);
    const handle = String(reached?.handle);
    const consequences = `${REGISTRY}/people/${handle}/registered-in-error/consequences`;
    expect((await read(consequences, STEWARD)).status).toBe(200);

    const revocation = {
      roles: [OFFICE_STAFF],
      permissionSets: [],
      reason: 'พ้นจากหน้าที่นายทะเบียน ตามคำสั่งสมมติที่ 5/2569',
    };
    expect((await changeAccess(GRANTER, STEWARD_ID, revocation)).status).toBe(200);

    const previewed = await read(consequences, STEWARD);

    expect(previewed.status).toBe(403);
    expect(await errorCode(previewed)).toBe('FORBIDDEN');
    expect((await personPage(handle, STEWARD)).status).toBe(200);
    const refused = await auditEntries({ actorId: STEWARD_ID, outcome: 'refused' });
    expect(refused).toEqual([
      expect.objectContaining({
        action: 'registration-status.preview-registered-in-error',
        reason: 'FORBIDDEN',
        authorizationContext: { roles: [OFFICE_STAFF], permissionSets: [] },
      }),
    ]);
  });
});
