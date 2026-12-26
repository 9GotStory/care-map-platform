import { apiErrorSchema } from '@shared/schemas/api-error';
import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import { sourceUpdateRoutes, syntheticThaiPhc } from './synthetic-thaiphc';
import { testIdentity } from './test-identity';
import { enterAccount } from './test/accounts';

/** Care Map as an isolate that has just started finds it. */
const freshWorker = () => createApp(testIdentity, sourceUpdateRoutes(syntheticThaiPhc));

/** As when the database of another district is restored: nothing in Care Map puts it there. */
async function holdSubdistrict(code: string): Promise<void> {
  await env.DB.prepare('INSERT INTO subdistrict (code, name) VALUES (?, ?)')
    .bind(code, 'สมมติ')
    .run();
}

afterEach(async () => {
  vi.restoreAllMocks();
  await env.DB.prepare('DELETE FROM subdistrict').run();
});

describe('The Geographic Scope of a Deployment', () => {
  it.each<[string, string, unknown?]>([
    ['GET', '/api/health'],
    ['GET', '/api/session'],
    ['DELETE', '/api/session'],
    ['GET', '/api/user-accounts'],
    ['POST', '/api/test-identity/sign-in', { email: 'in-scope@example.com' }],
    ['POST', '/api/synthetic-source/update'],
  ])('refuses %s %s when a subdistrict of another district is held', async (method, path, body) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await holdSubdistrict('980101');

    const response = await freshWorker().request(
      path,
      {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      env,
    );

    expect(response.status).toBe(500);
    const { code, message } = apiErrorSchema.parse(await response.json()).error;
    expect(code).toBe('INTERNAL_SERVER_ERROR');
    // The browser is told nothing of the cause but a reference, by which the log is found.
    expect(message).not.toMatch(/9801|9901/);
    const [reference = 'none'] = /[0-9a-f-]{36}/.exec(message) ?? [];
    expect(log).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(reference));
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/9901.*980101/));
  });

  it('serves while nothing is held, and while all that is held is in the district', async () => {
    await enterAccount({ email: 'in-scope@example.com' });
    const signIn = () =>
      freshWorker().request(
        '/api/test-identity/sign-in',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'in-scope@example.com' }),
        },
        env,
      );

    expect((await signIn()).status).toBe(204);
    await holdSubdistrict('990101');
    expect((await signIn()).status).toBe(204);
  });

  it('serves again once the right database is back', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const worker = freshWorker();
    await holdSubdistrict('980101');
    expect((await worker.request('/api/health', {}, env)).status).toBe(500);

    await env.DB.prepare('DELETE FROM subdistrict').run();

    expect((await worker.request('/api/health', {}, env)).status).toBe(200);
  });
});
