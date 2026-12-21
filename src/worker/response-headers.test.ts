import { env } from 'cloudflare:workers';
import { beforeAll, expect, it } from 'vitest';
import { createApp } from './app';
import { seedAccount } from './test/accounts';

/**
 * The headers of whatever the Worker answers (#32; ADR-0031, BEH-055). Pages and static
 * assets get theirs from public/_headers, tested in scripts/architecture/page-headers.test.ts.
 */

const BASE = 'https://caremap.test';
const SIGNED_IN = { 'X-Test-Identity': 'test|headers-dho', 'X-Test-Session': 's1' };

beforeAll(async () => {
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000032c1',
    displayName: 'ผู้ใช้สมมติ headers-dho',
    status: 'approved',
    issuer: 'test',
    subject: 'headers-dho',
    roles: [{ role: 'district_health_office_staff' }],
    permissionSets: [],
  });
});

it.each([
  ['an answer', '/api/me', SIGNED_IN, 200],
  ['a refusal', '/api/me', {}, 403],
  ['an unknown route of the API', '/api/nowhere', SIGNED_IN, 404],
  // A missing file is asked of the Worker once no static asset answers for it.
  ['a path outside the API', '/missing.js', {}, 404],
])('lets %s load nothing, and sends no address on from it', async (_, path, headers, status) => {
  const response = await createApp().request(`${BASE}${path}`, { headers }, env);

  expect(response.status).toBe(status);
  expect(response.headers.get('Content-Security-Policy')).toBe(
    "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  );
  expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
  expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
});
