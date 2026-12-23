import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import type { RoleAssignment } from '@shared/schemas/access';
import { createApp, type AppDependencies } from './app';
import { MODULES } from './modules';
import type { RegistryContract } from './modules/registry/public-contract';
import { seedAccount } from './test/accounts';
import { asDeclaredEarlier, recordedStatuses } from './test/modules';

/**
 * A Service Unit Staff role names a Service Unit of registry master data (9GotStory/care-map#97),
 * checked by account management through the registry's Public Contract: the Worker HTTP API
 * against Local D1. Synthetic Data only (ADR-0018): every name and code is made up.
 */

const BASE = 'https://caremap.test';
const ACCOUNTS = '/api/accounts';
const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000097a1';
const ADMIN = 'test|unit-role-admin';
const AUDITOR = 'test|unit-role-auditor';

const UNIT = 'SU-T97-A';
const UNIT_NAME = 'รพ.สต.สมมติเก้าเจ็ด';
const UNKNOWN_UNIT = 'SU-T97-MISSPELT';

const OFFICE_STAFF: RoleAssignment = { role: 'district_health_office_staff' };
const staffOf = (serviceUnitId: string): RoleAssignment => ({
  role: 'service_unit_staff',
  serviceUnitId,
});

const registryIn = (status: unknown): AppDependencies => ({
  moduleStatuses: recordedStatuses(MODULES, [['registry', status]]),
});
const ACTIVATED = registryIn('activated');

function call(
  identity: string,
  method: string,
  path: string,
  body?: unknown,
  dependencies: AppDependencies = ACTIVATED,
) {
  return createApp(dependencies).request(
    `${BASE}${path}`,
    {
      method,
      headers: {
        'X-Test-Identity': identity,
        Origin: BASE,
        'X-Care-Map-Request': '1',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env,
  );
}

async function errorCode(response: Response): Promise<string> {
  return ((await response.json()) as { error: { code: string } }).error.code;
}

/** Someone not yet approved signs in, and reads their sign-in reference off the page. */
async function referenceOf(identity: string): Promise<string> {
  const response = await call(identity, 'GET', '/api/me');
  expect(response.status).toBe(403);
  return ((await response.json()) as { error: { details: { signInReference: string } } }).error
    .details.signInReference;
}

/** Asks for a new account with this role, for someone who has just signed in. */
async function addAccount(
  subject: string,
  role: RoleAssignment,
  dependencies: AppDependencies = ACTIVATED,
) {
  const email = `${subject}@example.test`;
  const identity = `test|${subject}|${email}`;
  const signInReference = await referenceOf(identity);
  const response = await call(
    ADMIN,
    'POST',
    ACCOUNTS,
    {
      displayName: 'ผู้ใช้ใหม่ สมมติ',
      signInReference,
      email,
      roles: [role],
      permissionSets: [],
      reason: 'เริ่มงานตามคำสั่งสมมติ',
    },
    dependencies,
  );
  return { identity, response };
}

/** An approved account whose role is as it was recorded, whatever master data holds. */
async function seedHolding(role: RoleAssignment, permissionSets: string[] = []) {
  const userId = crypto.randomUUID();
  await seedAccount(env.DB, {
    userId,
    displayName: 'เจ้าหน้าที่ สมมติ',
    status: 'approved',
    issuer: 'test',
    subject: `unit-role-${userId}`,
    roles: [role],
    permissionSets,
  });
  return { userId, identity: `test|unit-role-${userId}` };
}

const changeAccess = (
  userId: string,
  roles: RoleAssignment[],
  dependencies: AppDependencies = ACTIVATED,
) =>
  call(
    ADMIN,
    'PUT',
    `${ACCOUNTS}/${userId}/access`,
    { roles, permissionSets: [], reason: 'ย้ายหน่วยตามคำสั่งสมมติ' },
    dependencies,
  );

/** What the account holds now, as its own user is told it. */
async function accessOf(identity: string) {
  const response = await call(identity, 'GET', '/api/me');
  expect(response.status).toBe(200);
  const { roles, permissionSets } = (await response.json()) as {
    roles: RoleAssignment[];
    permissionSets: string[];
  };
  return { roles, permissionSets };
}

/** The refusals in the Audit Log of this action for this reason, by the target each names. */
async function refusedTargets(action: string, reason: string) {
  const response = await call(AUDITOR, 'POST', '/api/audit/search', {
    filters: { action, outcome: 'refused', actorId: ADMIN_ID },
  });
  expect(response.status).toBe(200);
  const { entries } = (await response.json()) as {
    entries: { reason: string | null; targetReference: string | null }[];
  };
  return entries.filter((entry) => entry.reason === reason).map((entry) => entry.targetReference);
}

beforeAll(async () => {
  await seedAccount(env.DB, {
    userId: ADMIN_ID,
    displayName: 'ผู้ดูแลระบบ สมมติ',
    status: 'approved',
    issuer: 'test',
    subject: 'unit-role-admin',
    roles: [{ role: 'system_administrator' }],
  });
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000097a2',
    displayName: 'ผู้ตรวจสอบ สมมติ',
    status: 'approved',
    issuer: 'test',
    subject: 'unit-role-auditor',
    permissionSets: ['audit_viewer'],
  });
  const added = await call(ADMIN, 'POST', '/api/modules/registry/master-data/service-units', {
    serviceUnitId: UNIT,
    name: UNIT_NAME,
    kind: 'health_promoting_hospital',
  });
  expect(added.status).toBe(201);
});

describe("a Service Unit Staff role's Service Unit is in registry master data (#97)", () => {
  it('refuses a new account for an unknown unit, records it and creates nothing', async () => {
    const { identity, response } = await addAccount('unit-role-new-unknown', staffOf(UNKNOWN_UNIT));

    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe('UNKNOWN_SERVICE_UNIT');
    expect(await refusedTargets('account.create', 'UNKNOWN_SERVICE_UNIT')).toEqual([null]);
    // Still without an account, and the sign-in reference is not used up.
    await referenceOf(identity);
  });

  it('creates an account for a unit in master data', async () => {
    const { identity, response } = await addAccount('unit-role-new-known', staffOf(UNIT));

    expect(response.status).toBe(201);
    expect(await accessOf(identity)).toEqual({ roles: [staffOf(UNIT)], permissionSets: [] });
  });

  it('refuses a change of access to an unknown unit, records it and changes nothing', async () => {
    const { userId, identity } = await seedHolding(OFFICE_STAFF, ['registry_steward']);

    const response = await changeAccess(userId, [staffOf(UNKNOWN_UNIT)]);

    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe('UNKNOWN_SERVICE_UNIT');
    expect(await refusedTargets('account.access.change', 'UNKNOWN_SERVICE_UNIT')).toContain(userId);
    expect(await accessOf(identity)).toEqual({
      roles: [OFFICE_STAFF],
      permissionSets: ['registry_steward'],
    });
  });

  it('changes access to a unit in master data', async () => {
    const { userId, identity } = await seedHolding(OFFICE_STAFF);

    expect((await changeAccess(userId, [staffOf(UNIT)])).status).toBe(200);
    expect(await accessOf(identity)).toEqual({ roles: [staffOf(UNIT)], permissionSets: [] });
  });
});

describe('a Service Unit Staff role while the registry is not Activated (#97)', () => {
  /** Whatever keeps the registry from being served: there is nothing to check a unit against. */
  const NOT_SERVED: [string, AppDependencies][] = [
    ['never Activated', { moduleStatuses: recordedStatuses(MODULES, []) }],
    ['Suspended', registryIn('suspended')],
    [
      'Awaiting Re-approval',
      {
        moduleStatuses: recordedStatuses(MODULES.map(asDeclaredEarlier), [
          ['registry', 'activated'],
        ]),
      },
    ],
    ['of a status nobody can tell', registryIn('mystery')],
    ['not registered at all', { modules: [] }],
  ];

  it.each(NOT_SERVED)(
    'refuses it, for a unit master data holds, when the registry is %s',
    async (_label, dependencies) => {
      const { userId, identity } = await seedHolding(OFFICE_STAFF);

      const response = await changeAccess(userId, [staffOf(UNIT)], dependencies);

      expect(response.status).toBe(409);
      expect(await errorCode(response)).toBe('REGISTRY_NOT_ACTIVATED');
      expect(await refusedTargets('account.access.change', 'REGISTRY_NOT_ACTIVATED')).toContain(
        userId,
      );
      expect(await accessOf(identity)).toEqual({ roles: [OFFICE_STAFF], permissionSets: [] });
    },
  );

  it('refuses a new account with it, records it and creates nothing', async () => {
    const { identity, response } = await addAccount(
      'unit-role-new-inactive',
      staffOf(UNIT),
      registryIn('not_activated'),
    );

    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe('REGISTRY_NOT_ACTIVATED');
    expect(await refusedTargets('account.create', 'REGISTRY_NOT_ACTIVATED')).toEqual([null]);
    await referenceOf(identity);
  });

  // Product Owner, 2026-12-23: a change that names the role is checked, though it keeps it as it is.
  it('refuses a change that keeps the role an account already holds, and lets it be taken away', async () => {
    const { userId, identity } = await seedHolding(staffOf(UNIT), ['identifier_reveal']);
    const inactive = registryIn('suspended');

    expect((await changeAccess(userId, [staffOf(UNIT)], inactive)).status).toBe(409);
    expect(await accessOf(identity)).toEqual({
      roles: [staffOf(UNIT)],
      permissionSets: ['identifier_reveal'],
    });
    expect((await changeAccess(userId, [OFFICE_STAFF], inactive)).status).toBe(200);
    expect(await accessOf(identity)).toEqual({ roles: [OFFICE_STAFF], permissionSets: [] });
  });

  it('gives a District Health Office Staff role as before', async () => {
    const { identity, response } = await addAccount(
      'unit-role-new-office',
      OFFICE_STAFF,
      registryIn('not_activated'),
    );

    expect(response.status).toBe(201);
    expect(await accessOf(identity)).toEqual({ roles: [OFFICE_STAFF], permissionSets: [] });
  });
});

/** The roles of this account, as the accounts list and its own page each show them. */
async function shownRoles(userId: string, dependencies: AppDependencies = ACTIVATED) {
  const list = await call(ADMIN, 'GET', ACCOUNTS, undefined, dependencies);
  const page = await call(ADMIN, 'GET', `${ACCOUNTS}/${userId}`, undefined, dependencies);
  expect([list.status, page.status]).toEqual([200, 200]);
  const { accounts } = (await list.json()) as { accounts: { userId: string; roles: unknown }[] };
  const { account } = (await page.json()) as { account: { roles: unknown } };
  return {
    list: accounts.find((listed) => listed.userId === userId)?.roles,
    page: account.roles,
  };
}

describe('what account management says of the Service Unit a role names (#97)', () => {
  it.each([
    [
      'its name now, for a unit in master data',
      UNIT,
      ACTIVATED,
      { state: 'known', name: UNIT_NAME },
    ],
    ['that master data does not hold it', UNKNOWN_UNIT, ACTIVATED, { state: 'unknown' }],
    [
      'that it cannot be checked, while the registry is not Activated',
      UNKNOWN_UNIT,
      registryIn('suspended'),
      { state: 'unchecked' },
    ],
  ])('says %s', async (_label, serviceUnitId, dependencies, serviceUnit) => {
    const { userId } = await seedHolding(staffOf(serviceUnitId));
    const roles = [{ role: 'service_unit_staff', serviceUnitId, serviceUnit }];

    expect(await shownRoles(userId, dependencies)).toEqual({ list: roles, page: roles });
  });

  it('leaves the account signing in as before, and its role as it was recorded', async () => {
    const { userId, identity } = await seedHolding(staffOf(UNKNOWN_UNIT));
    await shownRoles(userId);

    expect(await accessOf(identity)).toEqual({
      roles: [staffOf(UNKNOWN_UNIT)],
      permissionSets: [],
    });
  });
});

describe('the Service Units the role editor offers (#97)', () => {
  const UNITS = `${ACCOUNTS}/service-units`;

  it('offers those of master data by name', async () => {
    const response = await call(ADMIN, 'GET', UNITS);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      serviceUnits: [{ serviceUnitId: UNIT, name: UNIT_NAME }],
    });
  });

  it('says there are none to offer yet while the registry is not Activated, not an empty list', async () => {
    const response = await call(ADMIN, 'GET', UNITS, undefined, registryIn('not_activated'));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ serviceUnits: null });
  });

  it('refuses anyone who is not a System Administrator, and records it', async () => {
    const { userId, identity } = await seedHolding(OFFICE_STAFF);

    expect((await call(identity, 'GET', UNITS)).status).toBe(403);

    const audit = await call(AUDITOR, 'POST', '/api/audit/search', {
      filters: { actorId: userId },
    });
    const { entries } = (await audit.json()) as { entries: object[] };
    expect(entries).toEqual([
      expect.objectContaining({
        moduleId: 'platform',
        action: 'account.service-units.read',
        outcome: 'refused',
        reason: 'FORBIDDEN',
      }),
    ]);
  });
});

describe('what account management reaches through the Public Contract of the registry (#97)', () => {
  /** The registry, its unit names answered only after `probe` tried something else on the context. */
  const probed = (
    probe: (
      ...args: [RegistryContract, Parameters<RegistryContract['serviceUnitNames']>[0]]
    ) => unknown,
  ): AppDependencies => ({
    ...ACTIVATED,
    modules: MODULES.map((manifest) => ({
      ...manifest,
      publicContracts: manifest.publicContracts.map((offer) => ({
        ...offer,
        provide: (request: Parameters<typeof offer.provide>[0]) => {
          const contract = offer.provide(request) as RegistryContract;
          return {
            ...contract,
            serviceUnitNames: async (context) => {
              await probe(contract, context);
              return contract.serviceUnitNames(context);
            },
          } satisfies RegistryContract;
        },
      })),
    })),
  });

  // A System Administrator reaches no Person (BEH-004), by no field and by no unit or village.
  it('is no Person: the context covers no field and its scope is nobody', async () => {
    const scopes: unknown[] = [];
    const reads = probed((_contract, context) => {
      scopes.push(context.organizationScope, context.fields);
    });

    expect((await call(ADMIN, 'GET', ACCOUNTS, undefined, reads)).status).toBe(200);
    expect(scopes).toEqual([{ kind: 'service-units', serviceUnitIds: [], villageCodes: [] }, []]);
  });

  it('refuses a query about Persons on that context', async () => {
    const reads = probed((contract, context) =>
      contract.personStates(context, { personIds: [crypto.randomUUID()] }),
    );

    expect((await call(ADMIN, 'GET', ACCOUNTS, undefined, reads)).status).toBe(403);
  });
});
