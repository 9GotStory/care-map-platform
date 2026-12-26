import { apiErrorSchema } from '@shared/schemas/api-error';
import { healthStatusSchema } from '@shared/schemas/health';
import { env } from 'cloudflare:workers';
import { HTTPException } from 'hono/http-exception';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import app from './index';
import localWorker from './index.local';
import { enterAccount } from './test/accounts';
import { chooseTestIdentity, cookieAfter } from './test/sign-in';

function envWithFailingDatabase(error: Error): Cloudflare.Env {
  const DB = {
    prepare: () => {
      throw error;
    },
  } as unknown as D1Database;

  return { ...env, DB };
}

/** An environment that fails outside the database check, where no route expects it. */
function envFailingUnexpectedly(error: Error): Cloudflare.Env {
  return {
    ...env,
    get APP_ENV(): string {
      throw error;
    },
  };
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
    // The client rejects any response that fails this schema, so the Worker must satisfy it.
    expect(healthStatusSchema.safeParse(body).success).toBe(true);
  });

  it('returns JSON 404 envelope for unknown /api/* routes to someone signed in', async () => {
    await enterAccount({ email: 'office@example.com' });
    const cookie = cookieAfter(await chooseTestIdentity('office@example.com'));

    const response = await localWorker.request(
      '/api/does-not-exist',
      { headers: { Cookie: cookie } },
      env,
    );
    expect(response.status).toBe(404);
    expect(apiErrorSchema.parse(await response.json()).error.code).toBe('NOT_FOUND');
  });

  it('returns 503 in Thai and logs the cause on GET /api/health when D1 throws', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const error = new Error('D1 unavailable');

    const response = await createApp().request('/api/health', {}, envWithFailingDatabase(error));
    expect(response.status).toBe(503);

    expect(apiErrorSchema.parse(await response.json()).error).toEqual({
      code: 'DATABASE_UNAVAILABLE',
      message: 'ติดต่อฐานข้อมูลไม่ได้',
    });
    expect(consoleError).toHaveBeenCalledWith(expect.any(String), error);
  });

  it('answers a request the framework refuses in Thai, whatever its own message says', async () => {
    const error = new HTTPException(400, { message: 'Malformed JSON in request body' });

    const response = await app.request('/api/health', {}, envFailingUnexpectedly(error));
    expect(response.status).toBe(400);

    expect(apiErrorSchema.parse(await response.json()).error).toEqual({
      code: 'BAD_REQUEST',
      message: 'คำขอไม่สำเร็จ',
    });
  });

  it('logs unexpected errors without leaking details in the 500 response', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const error = new Error('secret internal detail');

    const response = await app.request('/api/health', {}, envFailingUnexpectedly(error));
    expect(response.status).toBe(500);

    expect(apiErrorSchema.parse(await response.json()).error).toEqual({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'เกิดข้อผิดพลาดที่ไม่คาดคิด',
    });
    expect(consoleError).toHaveBeenCalledWith(expect.any(String), error);
  });
});
