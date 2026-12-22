import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { seedAccount } from './test/accounts';

const BASE = 'https://caremap.test';
const AUDITOR = 'test|last-admin-auditor';

function call(identity: string, method: string, path: string, body?: unknown) {
  return createApp().request(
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

interface Entry {
  action: string;
  actorId: string;
  outcome: string;
  reason: string | null;
}

async function auditEntries(filters: Record<string, string>): Promise<Entry[]> {
  const response = await call(AUDITOR, 'POST', '/api/audit/search', { filters });
  expect(response.status).toBe(200);
  return ((await response.json()) as { entries: Entry[] }).entries;
}

interface Administrator {
  identity: string;
  userId: string;
}

/** A new approved System Administrator, as the Operator's seed would make one. */
async function seedSystemAdministrator(): Promise<Administrator> {
  const userId = crypto.randomUUID();
  await seedAccount(env.DB, {
    userId,
    displayName: 'ผู้ดูแลระบบ ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: `last-admin-${userId}`,
    roles: [{ role: 'system_administrator' }],
  });
  return { identity: `test|last-admin-${userId}`, userId };
}

const withoutTheRole = {
  roles: [{ role: 'district_health_office_staff' }],
  permissionSets: [],
  reason: 'ถอนบทบาทผู้ดูแลระบบ',
};
const suspended = { status: 'suspended', reason: 'ระงับบัญชีผู้ดูแลระบบ' };

/**
 * New System Administrators who are the only approved ones: the first takes the
 * role from every other, so a test starts from its own state whatever ran before.
 */
async function theOnlySystemAdministrators(count: 1 | 2): Promise<Administrator[]> {
  const kept: Administrator[] = [];
  for (let seeded = 0; seeded < count; seeded += 1) kept.push(await seedSystemAdministrator());
  const { accounts } = (await (await call(kept[0]!.identity, 'GET', '/api/accounts')).json()) as {
    accounts: { userId: string; status: string; roles: { role: string }[] }[];
  };
  for (const account of accounts) {
    const another =
      account.status === 'approved' &&
      account.roles.some((held) => held.role === 'system_administrator') &&
      !kept.some((administrator) => administrator.userId === account.userId);
    if (!another) continue;
    const removed = await call(
      kept[0]!.identity,
      'PUT',
      `/api/accounts/${account.userId}/access`,
      withoutTheRole,
    );
    expect(removed.status).toBe(200);
  }
  return kept;
}

const managesAccounts = async ({ identity }: Administrator) =>
  (await call(identity, 'GET', '/api/accounts')).status === 200;

/**
 * Of two changes sent at once, one took effect and one System Administrator is
 * left. The other change was refused: by the database when both were let in
 * before either saved, or as no longer a System Administrator otherwise.
 */
async function expectExactlyOneLeft(responses: Response[], pair: Administrator[]) {
  expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
  const refused = responses.find((response) => response.status !== 200);
  expect(['LAST_SYSTEM_ADMINISTRATOR', 'FORBIDDEN']).toContain(await errorCode(refused!));
  expect((await Promise.all(pair.map(managesAccounts))).filter(Boolean)).toHaveLength(1);
}

beforeAll(async () => {
  // A suspended System Administrator is no one to fall back on.
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000000c2',
    displayName: 'ผู้ดูแลระบบที่ถูกระงับ ทดสอบ',
    status: 'suspended',
    issuer: 'test',
    subject: 'last-admin-suspended',
    roles: [{ role: 'system_administrator' }],
  });
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000000c3',
    displayName: 'ผู้ตรวจสอบ ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: 'last-admin-auditor',
    permissionSets: ['audit_viewer'],
  });
});

describe('the last System Administrator is kept (ADR-0041, BEH-073)', () => {
  it('refuses to take the role from the only approved System Administrator, on the record, and changes nothing', async () => {
    const [sole] = await theOnlySystemAdministrators(1);

    const response = await call(sole!.identity, 'PUT', `/api/accounts/${sole!.userId}/access`, {
      roles: [{ role: 'district_health_office_staff' }],
      permissionSets: ['registry_steward'],
      reason: 'ย้ายไปทำงานทะเบียน',
    });
    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe('LAST_SYSTEM_ADMINISTRATOR');

    expect(await (await call(sole!.identity, 'GET', '/api/me')).json()).toEqual(
      expect.objectContaining({ roles: [{ role: 'system_administrator' }], permissionSets: [] }),
    );
    expect(
      await auditEntries({ targetReference: sole!.userId, action: 'account.access.change' }),
    ).toEqual([
      expect.objectContaining({
        actorId: sole!.userId,
        outcome: 'refused',
        reason: 'LAST_SYSTEM_ADMINISTRATOR',
      }),
    ]);
  });

  it('refuses to suspend the only approved System Administrator, on the record, and changes nothing', async () => {
    const [sole] = await theOnlySystemAdministrators(1);

    const response = await call(
      sole!.identity,
      'PUT',
      `/api/accounts/${sole!.userId}/status`,
      suspended,
    );
    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe('LAST_SYSTEM_ADMINISTRATOR');

    expect(await managesAccounts(sole!)).toBe(true);
    expect(
      await auditEntries({ targetReference: sole!.userId, action: 'account.suspend' }),
    ).toEqual([
      expect.objectContaining({
        actorId: sole!.userId,
        outcome: 'refused',
        reason: 'LAST_SYSTEM_ADMINISTRATOR',
      }),
    ]);
  });

  it('lets one of two approved System Administrators lose the role', async () => {
    const [first, second] = await theOnlySystemAdministrators(2);

    const removed = await call(
      first!.identity,
      'PUT',
      `/api/accounts/${second!.userId}/access`,
      withoutTheRole,
    );
    expect(removed.status).toBe(200);
    expect(await managesAccounts(second!)).toBe(false);
    expect(await managesAccounts(first!)).toBe(true);
  });

  it('leaves exactly one when the last two System Administrators each take the role from the other at once', async () => {
    const pair = await theOnlySystemAdministrators(2);
    const [first, second] = pair;

    const responses = await Promise.all([
      call(first!.identity, 'PUT', `/api/accounts/${second!.userId}/access`, withoutTheRole),
      call(second!.identity, 'PUT', `/api/accounts/${first!.userId}/access`, withoutTheRole),
    ]);

    await expectExactlyOneLeft(responses, pair);
  });

  it('leaves exactly one when the last two System Administrators each suspend the other at once', async () => {
    const pair = await theOnlySystemAdministrators(2);
    const [first, second] = pair;

    const responses = await Promise.all([
      call(first!.identity, 'PUT', `/api/accounts/${second!.userId}/status`, suspended),
      call(second!.identity, 'PUT', `/api/accounts/${first!.userId}/status`, suspended),
    ]);

    await expectExactlyOneLeft(responses, pair);
  });

  // No route changes a role where it stands. The guard is the database's own, so this
  // is written as any later path might (an Operator's SQL, a new repository).
  it('refuses in the database a role changed in place on the only approved System Administrator', async () => {
    const [sole] = await theOnlySystemAdministrators(1);

    await expect(
      env.DB.prepare(
        `UPDATE platform_role_assignment SET role = 'district_health_office_staff'
          WHERE user_id = ? AND role = 'system_administrator'`,
      )
        .bind(sole!.userId)
        .run(),
    ).rejects.toThrow(/last system administrator/);
    expect(await managesAccounts(sole!)).toBe(true);
  });
});
