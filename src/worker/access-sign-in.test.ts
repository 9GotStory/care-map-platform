import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { generateTestKey, signToken, type TestKey } from './test/access-tokens';
import { seedAccount } from './test/accounts';

const BASE = 'https://caremap.test';
const TEAM = 'caremap-test.cloudflareaccess.com';
const ISSUER = `https://${TEAM}`;
const AUD = 'synthetic-audience-0001';
const NOW = Date.UTC(2026, 11, 9, 8, 0, 0);
const accessEnv = {
  ...env,
  APP_ENV: 'staging',
  AUTH_MODE: 'access',
  ACCESS_TEAM_DOMAIN: TEAM,
  ACCESS_AUD: AUD,
};

let key: TestKey;
let otherKey: TestKey;

beforeAll(async () => {
  key = await generateTestKey('key-1');
  otherKey = await generateTestKey('key-1');
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-000000000010',
    displayName: 'นางบัวเรียน สมมุติ',
    status: 'approved',
    issuer: ISSUER,
    subject: 'access-subject-0001',
  });
});

function app() {
  return createApp({ accessKeys: async () => [key.publicJwk], now: () => NOW });
}

function claims(overrides: Record<string, unknown> = {}) {
  return {
    iss: ISSUER,
    aud: [AUD],
    sub: 'access-subject-0001',
    iat: NOW / 1000 - 60,
    exp: NOW / 1000 + 3600,
    ...overrides,
  };
}

async function meWith(token: string | undefined) {
  const headers: Record<string, string> = token ? { 'Cf-Access-Jwt-Assertion': token } : {};
  const response = await app().request(`${BASE}/api/me`, { headers }, accessEnv);
  const body = (await response.json()) as { error?: { code: string } };
  return { status: response.status, code: body.error?.code };
}

describe('sign-in through Cloudflare Access (BEH-024)', () => {
  it('admits a valid token whose identity has an approved User Account', async () => {
    const response = await app().request(
      `${BASE}/api/me`,
      { headers: { 'Cf-Access-Jwt-Assertion': await signToken(key, claims()) } },
      accessEnv,
    );
    expect(response.status).toBe(200);
    expect(((await response.json()) as { user: { displayName: string } }).user.displayName).toBe(
      'นางบัวเรียน สมมุติ',
    );
  });

  it('refuses a request with no token', async () => {
    expect(await meWith(undefined)).toEqual({ status: 401, code: 'UNAUTHENTICATED' });
  });

  it('refuses a token signed by another key', async () => {
    expect(await meWith(await signToken(otherKey, claims()))).toEqual({
      status: 401,
      code: 'UNAUTHENTICATED',
    });
  });

  it('refuses a token issued for another audience', async () => {
    expect(await meWith(await signToken(key, claims({ aud: ['another-application'] })))).toEqual({
      status: 401,
      code: 'UNAUTHENTICATED',
    });
  });

  it('refuses a token from another issuer', async () => {
    const token = await signToken(key, claims({ iss: 'https://elsewhere.cloudflareaccess.com' }));
    expect(await meWith(token)).toEqual({ status: 401, code: 'UNAUTHENTICATED' });
  });

  it('reports an expired token as an expired session', async () => {
    const token = await signToken(key, claims({ exp: NOW / 1000 - 1 }));
    expect(await meWith(token)).toEqual({ status: 401, code: 'SESSION_EXPIRED' });
  });

  it('refuses a token that names no signing algorithm it can check', async () => {
    const token = await signToken(key, claims(), { alg: 'none' });
    expect(await meWith(token)).toEqual({ status: 401, code: 'UNAUTHENTICATED' });
  });

  it('refuses a malformed token', async () => {
    expect(await meWith('not-a-token')).toEqual({ status: 401, code: 'UNAUTHENTICATED' });
  });

  it('ignores the test identity header when Access is configured', async () => {
    const response = await app().request(
      `${BASE}/api/me`,
      { headers: { 'X-Test-Identity': `${ISSUER}|access-subject-0001` } },
      accessEnv,
    );
    expect(response.status).toBe(401);
  });

  it('fails closed when the signing keys cannot be fetched', async () => {
    const broken = createApp({
      accessKeys: async () => {
        throw new Error('certs endpoint unreachable');
      },
      now: () => NOW,
    });
    const response = await broken.request(
      `${BASE}/api/me`,
      { headers: { 'Cf-Access-Jwt-Assertion': await signToken(key, claims()) } },
      accessEnv,
    );
    expect(response.status).toBe(401);
  });

  it('refuses every request while Access is configured with placeholder values', async () => {
    const response = await app().request(
      `${BASE}/api/me`,
      { headers: { 'Cf-Access-Jwt-Assertion': await signToken(key, claims()) } },
      { ...accessEnv, ACCESS_AUD: 'REPLACE_WITH_STAGING_ACCESS_AUD' },
    );
    expect(response.status).toBe(503);
  });
});

describe('binding and last sign-in through Cloudflare Access', () => {
  const ADMIN_ID = '0b9f6a2e-0000-4000-8000-000000000011';

  beforeAll(async () => {
    await seedAccount(env.DB, {
      userId: ADMIN_ID,
      displayName: 'ผู้ดูแลระบบ สมมุติ',
      status: 'approved',
      issuer: ISSUER,
      subject: 'access-admin',
      roles: [{ role: 'system_administrator' }],
    });
  });

  async function as(subject: string, method: string, path: string, body?: unknown) {
    const token = await signToken(key, claims({ sub: subject, email: `${subject}@example.test` }));
    return app().request(
      `${BASE}${path}`,
      {
        method,
        headers: {
          'Cf-Access-Jwt-Assertion': token,
          Origin: BASE,
          'X-Care-Map-Request': '1',
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      },
      accessEnv,
    );
  }

  it("cross-checks the token's email and records the provider's sign-in time", async () => {
    const refused = await as('access-newcomer', 'GET', '/api/me');
    const { signInReference } = (
      (await refused.json()) as { error: { details: { signInReference: string } } }
    ).error.details;
    const account = {
      displayName: 'นายนิด สมมุติ',
      signInReference,
      roles: [{ role: 'district_health_office_staff' }],
      permissionSets: [],
      reason: 'เริ่มงาน',
    };

    const mismatch = await as('access-admin', 'POST', '/api/accounts', {
      ...account,
      email: 'someone-else@example.test',
    });
    expect(((await mismatch.json()) as { error: { code: string } }).error.code).toBe(
      'EMAIL_MISMATCH',
    );
    const created = await as('access-admin', 'POST', '/api/accounts', {
      ...account,
      email: 'access-newcomer@example.test',
    });
    expect(created.status).toBe(201);
    const { userId } = (await created.json()) as { userId: string };

    expect((await as('access-newcomer', 'GET', '/api/me')).status).toBe(200);
    const list = (await (await as('access-admin', 'GET', '/api/accounts')).json()) as {
      accounts: { userId: string; lastSignInAt: string | null }[];
    };
    expect(list.accounts.find((entry) => entry.userId === userId)?.lastSignInAt).toBe(
      new Date(NOW - 60_000).toISOString(),
    );
  });
});

describe('the Synthetic Data label behind Cloudflare Access (BEH-071, characterization)', () => {
  const GATE_PASSED = 'legal-and-privacy=ADR-0035; production-readiness=PRS-SYNTHETIC-001';

  async function meIn(deployment: Record<string, string>) {
    return app().request(
      `${BASE}/api/me`,
      { headers: { 'Cf-Access-Jwt-Assertion': await signToken(key, claims()) } },
      { ...accessEnv, ...deployment },
    );
  }

  it('refuses every request in staging that sets the label off', async () => {
    const response = await meIn({ SYNTHETIC_DATA_LABEL: 'off', REAL_DATA_GATE: GATE_PASSED });
    expect(response.status).toBe(503);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'CONFIGURATION_ERROR',
    );
  });

  it('refuses every request in production that sets the label off without the Real-Data Gate', async () => {
    const response = await meIn({ APP_ENV: 'production', SYNTHETIC_DATA_LABEL: 'off' });
    expect(response.status).toBe(503);
  });

  it('turns the label off in production past the Real-Data Gate', async () => {
    const response = await meIn({
      APP_ENV: 'production',
      SYNTHETIC_DATA_LABEL: 'off',
      REAL_DATA_GATE: GATE_PASSED,
    });
    expect(response.status).toBe(200);
    expect(((await response.json()) as { syntheticDataLabel: boolean }).syntheticDataLabel).toBe(
      false,
    );
  });
});
