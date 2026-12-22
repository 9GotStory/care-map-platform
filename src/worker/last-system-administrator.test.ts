import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { seedAccount } from './test/accounts';

const BASE = 'https://caremap.test';
const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000000c1';
const ADMIN = 'test|last-admin';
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

async function me(identity: string) {
  return (await (await call(identity, 'GET', '/api/me')).json()) as {
    roles: { role: string }[];
    permissionSets: string[];
  };
}

beforeAll(async () => {
  await seedAccount(env.DB, {
    userId: ADMIN_ID,
    displayName: 'ผู้ดูแลระบบคนเดียว ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: 'last-admin',
    roles: [{ role: 'system_administrator' }],
  });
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
    const response = await call(ADMIN, 'PUT', `/api/accounts/${ADMIN_ID}/access`, {
      roles: [{ role: 'district_health_office_staff' }],
      permissionSets: ['registry_steward'],
      reason: 'ย้ายไปทำงานทะเบียน',
    });
    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe('LAST_SYSTEM_ADMINISTRATOR');

    expect(await me(ADMIN)).toEqual(
      expect.objectContaining({ roles: [{ role: 'system_administrator' }], permissionSets: [] }),
    );
    expect(
      await auditEntries({ targetReference: ADMIN_ID, action: 'account.access.change' }),
    ).toEqual([
      expect.objectContaining({
        actorId: ADMIN_ID,
        outcome: 'refused',
        reason: 'LAST_SYSTEM_ADMINISTRATOR',
      }),
    ]);
  });

  it('refuses to suspend the only approved System Administrator, on the record, and changes nothing', async () => {
    const response = await call(ADMIN, 'PUT', `/api/accounts/${ADMIN_ID}/status`, {
      status: 'suspended',
      reason: 'ลาออก',
    });
    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe('LAST_SYSTEM_ADMINISTRATOR');

    expect((await call(ADMIN, 'GET', '/api/accounts')).status).toBe(200);
    expect(await auditEntries({ targetReference: ADMIN_ID, action: 'account.suspend' })).toEqual([
      expect.objectContaining({
        actorId: ADMIN_ID,
        outcome: 'refused',
        reason: 'LAST_SYSTEM_ADMINISTRATOR',
      }),
    ]);
  });

  it('lets one of two approved System Administrators lose the role', async () => {
    const secondId = '0b9f6a2e-0000-4000-8000-0000000000c4';
    const second = 'test|last-admin-second';
    await seedSystemAdministrator(secondId, 'last-admin-second');

    const removed = await call(ADMIN, 'PUT', `/api/accounts/${secondId}/access`, {
      roles: [{ role: 'district_health_office_staff' }],
      permissionSets: [],
      reason: 'ย้ายไปทำงานอื่น',
    });
    expect(removed.status).toBe(200);
    expect((await call(second, 'GET', '/api/accounts')).status).toBe(403);
    expect((await call(ADMIN, 'GET', '/api/accounts')).status).toBe(200);
  });

  it('leaves exactly one when the last two System Administrators each take the role from the other at once', async () => {
    const otherId = '0b9f6a2e-0000-4000-8000-0000000000c5';
    const other = 'test|last-admin-other';
    await seedSystemAdministrator(otherId, 'last-admin-other');
    const remove = (who: string, targetId: string) =>
      call(who, 'PUT', `/api/accounts/${targetId}/access`, {
        roles: [{ role: 'district_health_office_staff' }],
        permissionSets: [],
        reason: 'ถอนบทบาทผู้ดูแลระบบ',
      });

    const responses = await Promise.all([remove(ADMIN, otherId), remove(other, ADMIN_ID)]);

    await expectExactlyOneWon(responses);
    const stillManage = await Promise.all(
      [ADMIN, other].map(async (who) => (await call(who, 'GET', '/api/accounts')).status === 200),
    );
    expect(stillManage.filter(Boolean)).toHaveLength(1);
  });

  it('leaves exactly one when the last two System Administrators each suspend the other at once', async () => {
    // Whoever the race above left standing, and one more.
    const standing = await standingAdministrator([
      [ADMIN, ADMIN_ID],
      ['test|last-admin-other', '0b9f6a2e-0000-4000-8000-0000000000c5'],
    ]);
    const rival = ['test|last-admin-rival', '0b9f6a2e-0000-4000-8000-0000000000c6'] as const;
    await seedSystemAdministrator(rival[1], 'last-admin-rival');
    const suspend = (who: string, targetId: string) =>
      call(who, 'PUT', `/api/accounts/${targetId}/status`, {
        status: 'suspended',
        reason: 'ระงับบัญชีผู้ดูแลระบบ',
      });

    const responses = await Promise.all([
      suspend(standing[0], rival[1]),
      suspend(rival[0], standing[1]),
    ]);

    await expectExactlyOneWon(responses);
    const stillManage = await Promise.all(
      [standing[0], rival[0]].map(
        async (who) => (await call(who, 'GET', '/api/accounts')).status === 200,
      ),
    );
    expect(stillManage.filter(Boolean)).toHaveLength(1);
  });
});

async function seedSystemAdministrator(userId: string, subject: string) {
  await seedAccount(env.DB, {
    userId,
    displayName: 'ผู้ดูแลระบบอีกคน ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject,
    roles: [{ role: 'system_administrator' }],
  });
}

/**
 * One change took effect. The other was refused: by the database when both were
 * let in before either saved, or as no longer a System Administrator otherwise.
 */
async function expectExactlyOneWon(responses: Response[]) {
  expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
  const refused = responses.find((response) => response.status !== 200);
  expect(['LAST_SYSTEM_ADMINISTRATOR', 'FORBIDDEN']).toContain(await errorCode(refused!));
}

/** Which of these still manages accounts. */
async function standingAdministrator(candidates: [identity: string, userId: string][]) {
  for (const candidate of candidates) {
    if ((await call(candidate[0], 'GET', '/api/accounts')).status === 200) return candidate;
  }
  throw new Error('No System Administrator is left');
}
