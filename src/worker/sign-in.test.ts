import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { createApp } from './app';
import { seedAccount, setAccountStatus } from './test/accounts';

const BASE = 'https://caremap.test';

/** The synthetic office the test deployment is configured with (DEC-020). */
const OFFICE = { name: 'สำนักงานสาธารณสุขอำเภอสมมติ', shortName: 'สสอ.สมมติ' };

describe('sign-in with the test authentication adapter', () => {
  it('lets an approved User Account reach its own account summary', async () => {
    await seedAccount(env.DB, {
      userId: '0b9f6a2e-0000-4000-8000-000000000001',
      displayName: 'นางสาวทดสอบ ตัวอย่าง',
      status: 'approved',
      issuer: 'test',
      subject: 'staff-approved',
    });

    const response = await createApp().request(
      `${BASE}/api/me`,
      { headers: { 'X-Test-Identity': 'test|staff-approved' } },
      env,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      user: { userId: expect.any(String), displayName: 'นางสาวทดสอบ ตัวอย่าง' },
      roles: [],
      permissionSets: [],
      syntheticDataLabel: true,
      districtHealthOffice: OFFICE,
      // Every Module, the registry included, starts Not Activated.
      activatedModules: [],
    });
  });

  it('refuses a Verified Identity with no User Account, giving a sign-in reference', async () => {
    const request = () =>
      createApp().request(
        `${BASE}/api/me`,
        { headers: { 'X-Test-Identity': 'test|stranger' } },
        env,
      );

    const first = await request();
    expect(first.status).toBe(403);
    // The uniform error envelope: what the page needs travels in details, nothing beside error.
    const body = (await first.json()) as {
      error: { code: string; message: string; details: { signInReference: string } };
    };
    expect(body).toEqual({
      error: {
        code: 'NOT_APPROVED',
        message: expect.any(String),
        details: {
          signInReference: expect.stringMatching(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/),
          syntheticDataLabel: true,
          districtHealthOffice: OFFICE,
        },
      },
    });

    const again = (await (await request()).json()) as typeof body;
    expect(again.error.details.signInReference).toBe(body.error.details.signInReference);
  });

  it('names the office to contact when the account cannot be read, and says nothing else', async () => {
    const unreadable = {
      prepare: () => {
        throw new Error('synthetic database failure');
      },
    };

    const response = await createApp().request(
      `${BASE}/api/me`,
      { headers: { 'X-Test-Identity': 'test|stranger' } },
      { ...env, DB: unreadable },
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred',
        details: { districtHealthOffice: OFFICE },
      },
    });
  });

  it('gives different identities different sign-in references', async () => {
    const referenceOf = async (subject: string) => {
      const response = await createApp().request(
        `${BASE}/api/me`,
        { headers: { 'X-Test-Identity': `test|${subject}` } },
        env,
      );
      return ((await response.json()) as { error: { details: { signInReference: string } } }).error
        .details.signInReference;
    };
    expect(await referenceOf('stranger-a')).not.toBe(await referenceOf('stranger-b'));
  });

  it('refuses a suspended User Account from the very next request', async () => {
    const userId = '0b9f6a2e-0000-4000-8000-000000000002';
    await seedAccount(env.DB, {
      userId,
      displayName: 'นายสมมุติ ทดสอบ',
      status: 'approved',
      issuer: 'test',
      subject: 'staff-to-suspend',
    });
    const request = () =>
      createApp().request(
        `${BASE}/api/me`,
        { headers: { 'X-Test-Identity': 'test|staff-to-suspend' } },
        env,
      );

    expect((await request()).status).toBe(200);
    await setAccountStatus(env.DB, userId, 'suspended');

    const refused = await request();
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { error: { code: string } }).error.code).toBe('NOT_APPROVED');
  });
});

describe('deployment configuration fails closed', () => {
  const asApproved = { headers: { 'X-Test-Identity': 'test|staff-approved' } };

  it.each(['staging', 'production'])(
    'refuses every request when the test adapter is enabled in %s (BEH-027)',
    async (appEnv) => {
      const response = await createApp().request(`${BASE}/api/me`, asApproved, {
        ...env,
        APP_ENV: appEnv,
        AUTH_MODE: 'test',
      });
      expect(response.status).toBe(503);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
        'CONFIGURATION_ERROR',
      );
    },
  );

  it('refuses every request when no authentication mode is configured', async () => {
    const response = await createApp().request(`${BASE}/api/me`, asApproved, {
      ...env,
      AUTH_MODE: undefined,
    });
    expect(response.status).toBe(503);
  });
});

describe('routes around the access policy and cross-site requests', () => {
  const asApproved = { 'X-Test-Identity': 'test|staff-approved' };

  it.each([
    'https://care-map.synthetic-team.workers.dev',
    'https://4f2a9c1e-care-map.synthetic-team.workers.dev',
  ])('refuses a request that arrives through %s (BEH-026)', async (origin) => {
    const response = await createApp().request(`${origin}/api/me`, { headers: asApproved }, env);
    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'ACCESS_BYPASS',
    );
  });

  it('refuses a state-changing request without the Care Map request header (BEH-028)', async () => {
    const response = await createApp().request(
      `${BASE}/api/anything`,
      { method: 'POST', headers: { ...asApproved, Origin: BASE } },
      env,
    );
    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'CSRF_REJECTED',
    );
  });

  it('refuses a state-changing request from another origin (BEH-028)', async () => {
    const response = await createApp().request(
      `${BASE}/api/anything`,
      {
        method: 'POST',
        headers: { ...asApproved, Origin: 'https://elsewhere.example', 'X-Care-Map-Request': '1' },
      },
      env,
    );
    expect(response.status).toBe(403);
  });

  it('lets a same-origin state-changing request with the header through to routing', async () => {
    const response = await createApp().request(
      `${BASE}/api/anything`,
      { method: 'POST', headers: { ...asApproved, Origin: BASE, 'X-Care-Map-Request': '1' } },
      env,
    );
    expect(response.status).toBe(404);
  });
});
