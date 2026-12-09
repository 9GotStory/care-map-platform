import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { app } from './app';

describe('Worker API + D1 integration', () => {
  it('returns ok and database connected on GET /api/health', async () => {
    const response = await app.request('/api/health', {}, env);
    expect(response.status).toBe(200);

    const body = await response.json();
    expect(body).toEqual({
      status: 'ok',
      environment: 'local',
      database: 'connected',
    });
  });

  it('returns JSON 404 envelope for unknown /api/* routes', async () => {
    const response = await app.request('/api/does-not-exist', {}, env);
    expect(response.status).toBe(404);

    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('NOT_FOUND');
  });
});
