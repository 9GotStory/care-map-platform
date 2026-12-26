import { healthStatusSchema } from '@shared/schemas/health';
import { createItemResponseSchema, listItemsResponseSchema } from '@shared/schemas/item';
import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { app } from './app';

function envWithFailingDatabase(error: Error): Cloudflare.Env {
  const DB = {
    prepare: () => {
      throw error;
    },
  } as unknown as D1Database;

  return { ...env, DB };
}

afterEach(() => {
  vi.restoreAllMocks();
});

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

  // The client rejects any response that fails these schemas, so the Worker must satisfy them.
  it('sends success responses that match the shared response schemas', async () => {
    const health = await app.request('/api/health', {}, env);
    expect(healthStatusSchema.safeParse(await health.json()).success).toBe(true);

    const created = await app.request(
      '/api/items',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'a'.repeat(120) }),
      },
      env,
    );
    expect(createItemResponseSchema.safeParse(await created.json()).success).toBe(true);

    const list = await app.request('/api/items', {}, env);
    const parsedList = listItemsResponseSchema.safeParse(await list.json());
    expect(parsedList.success).toBe(true);
    expect(parsedList.data?.items.length).toBeGreaterThan(0);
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

  it('rejects a title containing a NUL with a validation error instead of a D1 failure', async () => {
    const response = await app.request(
      '/api/items',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: '\u0000abc' }),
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

  it('returns 503 and logs the cause on GET /api/health when D1 throws', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const error = new Error('D1 unavailable');

    const response = await app.request('/api/health', {}, envWithFailingDatabase(error));
    expect(response.status).toBe(503);

    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('DATABASE_UNAVAILABLE');
    expect(consoleError).toHaveBeenCalledWith(expect.any(String), error);
  });

  it('logs unexpected errors without leaking details in the 500 response', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const error = new Error('no such table: items');

    const response = await app.request('/api/items', {}, envWithFailingDatabase(error));
    expect(response.status).toBe(500);

    const text = await response.text();
    expect(text).toContain('INTERNAL_SERVER_ERROR');
    expect(text).not.toContain('no such table');
    expect(consoleError).toHaveBeenCalledWith(expect.any(String), error);
  });
});
