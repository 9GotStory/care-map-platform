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

  it('creates and lists items persisted in D1', async () => {
    const createResponse = await app.request(
      '/api/items',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'First D1 item' }),
      },
      env,
    );

    expect(createResponse.status).toBe(201);
    const createdBody = (await createResponse.json()) as {
      item: { id: number; title: string; createdAt: string };
    };
    expect(createdBody.item.title).toBe('First D1 item');

    const listResponse = await app.request('/api/items', {}, env);
    expect(listResponse.status).toBe(200);
    const listBody = (await listResponse.json()) as {
      items: Array<{ id: number; title: string }>;
    };
    expect(listBody.items.some((item) => item.title === 'First D1 item')).toBe(true);
  });

  it('returns standard validation error envelope on invalid payload', async () => {
    const response = await app.request(
      '/api/items',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: '   ' }),
      },
      env,
    );

    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns JSON 404 envelope for unknown /api/* routes', async () => {
    const response = await app.request('/api/does-not-exist', {}, env);
    expect(response.status).toBe(404);

    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('NOT_FOUND');
  });
});
