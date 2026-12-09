import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { app } from './app';
import { seedAccount } from './test/accounts';

const signedIn = { headers: { 'X-Test-Identity': 'test|health-reader' } };

beforeAll(async () => {
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000000aa',
    displayName: 'ผู้ทดสอบ ระบบ',
    status: 'approved',
    issuer: 'test',
    subject: 'health-reader',
  });
});

describe('Worker API + D1 integration', () => {
  it('returns ok and database connected on GET /api/health', async () => {
    const response = await app.request('/api/health', signedIn, env);
    expect(response.status).toBe(200);

    const body = await response.json();
    expect(body).toEqual({
      status: 'ok',
      environment: 'local',
      database: 'connected',
    });
  });

  it('returns JSON 404 envelope for unknown /api/* routes', async () => {
    const response = await app.request('/api/does-not-exist', signedIn, env);
    expect(response.status).toBe(404);

    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('NOT_FOUND');
  });
});
