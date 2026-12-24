import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import { generateTestKey, signToken, type TestKey } from './test/access-tokens';
import { seedAccount } from './test/accounts';
import { AUDIENCE, TEAM_DOMAIN, accessDeployment } from './test/access-deployment';

/**
 * One correlation ID ties whatever a request was answered to what the logs hold of it (#69;
 * ADR-0029).
 */

const BASE = 'https://caremap.test';
const NOW = Date.UTC(2026, 11, 24, 8, 0, 0);
const accessEnv = { ...env, ...accessDeployment };

const VIEWER_ID = '0b9f6a2e-0000-4000-8000-000000000069';
const VIEWER = { 'X-Test-Identity': 'test|correlation-viewer', 'X-Test-Session': 's1' };

let key: TestKey;

beforeAll(async () => {
  key = await generateTestKey('key-1');
  await seedAccount(env.DB, {
    userId: VIEWER_ID,
    displayName: 'ผู้ตรวจสอบ สมมุติ',
    status: 'approved',
    issuer: 'test',
    subject: 'correlation-viewer',
    permissionSets: ['audit_viewer'],
  });
});

/** An app whose first ID is `id-1`, the next `id-2`, and so on. */
function countingApp() {
  let made = 0;
  return createApp({
    accessKeys: async () => [key.publicJwk],
    now: () => NOW,
    newId: () => `id-${(made += 1)}`,
  });
}

const expiredToken = () =>
  signToken(key, {
    iss: `https://${TEAM_DOMAIN}`,
    aud: [AUDIENCE],
    sub: 'correlation-expired',
    iat: NOW / 1000 - 3600,
    exp: NOW / 1000 - 1,
  });

/** The viewer's own search of the Audit Log, which is itself recorded there. */
const viewerSearch = (app: ReturnType<typeof createApp>) =>
  app.request(
    `${BASE}/api/audit/search`,
    {
      method: 'POST',
      headers: {
        ...VIEWER,
        Origin: BASE,
        'X-Care-Map-Request': '1',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ filters: { actorId: VIEWER_ID } }),
    },
    env,
  );

async function answerOf(response: Response) {
  const body = (await response.json()) as { error?: { code: string } };
  return {
    status: response.status,
    code: body.error?.code,
    correlationId: response.headers.get('X-Correlation-Id'),
  };
}

describe('the correlation ID of a request refused before sign-in completes', () => {
  it.each([
    {
      code: 'ACCESS_BYPASS',
      status: 403,
      send: () =>
        countingApp().request('https://care-map.synthetic-team.workers.dev/api/me', {}, env),
    },
    {
      code: 'CSRF_REJECTED',
      status: 403,
      send: () => countingApp().request(`${BASE}/api/anything`, { method: 'POST' }, env),
    },
    {
      code: 'UNAUTHENTICATED',
      status: 401,
      send: () => countingApp().request(`${BASE}/api/me`, {}, accessEnv),
    },
    {
      code: 'SESSION_EXPIRED',
      status: 401,
      send: async () =>
        countingApp().request(
          `${BASE}/api/me`,
          { headers: { 'Cf-Access-Jwt-Assertion': await expiredToken() } },
          accessEnv,
        ),
    },
    {
      code: 'NOT_APPROVED',
      status: 403,
      send: () =>
        countingApp().request(
          `${BASE}/api/me`,
          { headers: { 'X-Test-Identity': 'test|correlation-stranger' } },
          env,
        ),
    },
  ])('is sent with $code', async ({ code, status, send }) => {
    expect(await answerOf(await send())).toEqual({ status, code, correlationId: 'id-1' });
  });
});

describe('the correlation ID of a request the logs hold an entry of', () => {
  it("is the one of a configuration refusal's Operational Log entry, and the only ID made", async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const app = countingApp();
      const refusal = async () =>
        answerOf(
          await app.request(`${BASE}/api/me`, {}, { ...accessEnv, SYNTHETIC_DATA_LABEL: 'off' }),
        );
      const refused = { status: 503, code: 'CONFIGURATION_ERROR' };

      expect(await refusal()).toEqual({ ...refused, correlationId: 'id-1' });
      // The very next ID: the first refusal made no other.
      expect(await refusal()).toEqual({ ...refused, correlationId: 'id-2' });
      expect(errorLog.mock.calls).toEqual([
        [expect.objectContaining({ correlationId: 'id-1' })],
        [expect.objectContaining({ correlationId: 'id-2' })],
      ]);
    } finally {
      errorLog.mockRestore();
    }
  });

  it('is the one of its Audit Log entry', async () => {
    const response = await viewerSearch(countingApp());

    expect(await answerOf(response)).toMatchObject({ status: 200, correlationId: 'id-1' });
    const { entries } = await (
      await viewerSearch(createApp())
    ).json<{
      entries: { correlationId: string }[];
    }>();
    expect(entries.map(({ correlationId }) => correlationId)).toEqual(['id-1']);
  });
});

describe('the correlation ID of every other answer', () => {
  it('is sent when the database fails before the User Account is known', async () => {
    const unreadable = {
      prepare: () => {
        throw new Error('synthetic database failure');
      },
    };

    const response = await countingApp().request(
      `${BASE}/api/me`,
      { headers: VIEWER },
      { ...env, DB: unreadable },
    );

    expect(await answerOf(response)).toEqual({
      status: 500,
      code: 'INTERNAL_SERVER_ERROR',
      correlationId: 'id-1',
    });
  });

  it.each([
    ['a signed-in answer', '/api/me', 200],
    ['an unknown route of the API', '/api/nowhere', 404],
  ])('is sent with %s (characterization)', async (_, path, status) => {
    const response = await countingApp().request(`${BASE}${path}`, { headers: VIEWER }, env);

    expect(await answerOf(response)).toMatchObject({ status, correlationId: 'id-1' });
  });

  it('is another one for the next request', async () => {
    const app = countingApp();
    const refused = () => app.request(`${BASE}/api/me`, {}, accessEnv);

    expect((await answerOf(await refused())).correlationId).toBe('id-1');
    expect((await answerOf(await refused())).correlationId).toBe('id-2');
  });

  it('is not sent with an answer outside the API (characterization)', async () => {
    const response = await countingApp().request(`${BASE}/missing.js`, {}, env);

    expect(response.status).toBe(404);
    expect(response.headers.get('X-Correlation-Id')).toBeNull();
  });
});
