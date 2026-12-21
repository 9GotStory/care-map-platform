import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ModuleActivationStatus } from '@shared/schemas/modules';
import { createApp } from './app';
import { seedAccount } from './test/accounts';

/**
 * The self-hosted boundaries every map is drawn on (#32; ADR-0031, ADR-0032), through the
 * Worker HTTP API. The squares are in open sea, in a synthetic district (ADR-0018, BEH-058).
 */

const BASE = 'https://caremap.test';
const BOUNDARIES = `${BASE}/api/modules/registry/boundaries`;
const as = (subject: string) => ({ 'X-Test-Identity': `test|${subject}`, 'X-Test-Session': 's1' });

const app = createApp({
  moduleStatuses: {
    read: async () => new Map<string, ModuleActivationStatus>([['registry', 'activated']]),
  },
});
const read = (subject: string) => app.request(BOUNDARIES, { headers: as(subject) }, env);

beforeAll(async () => {
  for (const [index, subject, roles] of [
    [1, 'boundary-unit', [{ role: 'service_unit_staff', serviceUnitId: 'SU-T32B-A' }]],
    [2, 'boundary-dho', [{ role: 'district_health_office_staff' }]],
    [3, 'boundary-admin', [{ role: 'system_administrator' }]],
  ] as const) {
    await seedAccount(env.DB, {
      userId: `0b9f6a2e-0000-4000-8000-0000000032b${index}`,
      displayName: `ผู้ใช้สมมติ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [...roles],
      permissionSets: [],
    });
  }
  const added = await app.request(
    `${BASE}/api/modules/registry/master-data/subdistricts`,
    {
      method: 'POST',
      headers: {
        ...as('boundary-admin'),
        Origin: BASE,
        'X-Care-Map-Request': '1',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ code: '990170', name: 'ทดสอบขอบเขต' }),
    },
    env,
  );
  expect(added.status).toBe(201);
});

const square = (west: number) => [
  [
    [
      [west, 0],
      [west + 0.1, 0],
      [west + 0.1, 0.1],
      [west, 0.1],
      [west, 0],
    ],
  ],
];

describe('the subdistrict boundaries a map is drawn on (Spec #2 story 64)', () => {
  it.each(['boundary-unit', 'boundary-dho'])(
    'gives %s every boundary the deployment states, named by master data where it has a name',
    async (subject) => {
      const response = await read(subject);

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        subdistricts: [
          { code: '990170', name: 'ทดสอบขอบเขต', boundary: square(0) },
          { code: '990171', name: null, boundary: square(0.1) },
        ],
      });
    },
  );

  it('is refused to a System Administrator, who has no map of people to draw', async () => {
    const response = await read('boundary-admin');

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: 'FORBIDDEN' } });
  });
});

describe('the Content Security Policy of the API (BEH-055, ADR-0031)', () => {
  it.each([
    ['an answer', 'boundary-dho', BOUNDARIES],
    ['a refusal', 'boundary-admin', BOUNDARIES],
    ['an unknown route', 'boundary-dho', `${BASE}/api/nowhere`],
    ['a request nobody signed in for', 'nobody|', `${BASE}/api/me`],
  ])('is on %s, and lets it load nothing', async (_, subject, url) => {
    const response = await app.request(url, { headers: as(subject) }, env);

    expect(response.headers.get('Content-Security-Policy')).toBe(
      "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    );
    expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
  });
});
