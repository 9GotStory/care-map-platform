import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp, type AppDependencies } from './app';
import { MODULES } from './modules';
import { seedAccount } from './test/accounts';
import { exampleModule, setExampleOpenEvents } from './test/example-module';
import { activateModule } from './test/modules';
import type { BackendModuleManifest } from './platform/modules/manifest';

/**
 * The open-event strip's entries (#26, information architecture §3), collected
 * from Activated Modules through the Worker HTTP API against Local D1. The
 * test-only example Module supplies them. Synthetic Data only (ADR-0018).
 */

const BASE = 'https://caremap.test';
const NOW = Date.parse('2026-12-14T06:00:00.000Z');

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000026a1';
const DHO_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000026a2';
const COORDINATOR_ID = '0b9f6a2e-0000-4000-8000-0000000026a3';
const UNIT_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000026a4';

const as = (subject: string) => ({ 'X-Test-Identity': `test|${subject}`, 'X-Test-Session': 's1' });
const DHO = as('strip-dho');
const COORDINATOR = as('strip-coordinator');
const UNIT_STAFF = as('strip-unit');
const ADMIN = as('strip-admin');

/** A Flood-like event the example Module reports as open; its work page needs `district.lookup`. */
const OPEN_EVENT = {
  key: 'event-1',
  name: 'เหตุการณ์สมมติ',
  area: 'ต.สมมติเหนือ',
  state: 'open',
  declaredAt: '2026-12-14T01:00:00.000Z',
  opens: { action: 'district.lookup', path: '/example/events/event-1' },
} as const;

/** A PM2.5-like episode the system proposed and nobody has confirmed yet. */
const PROPOSED_EVENT = {
  key: 'episode-1',
  name: 'ฝุ่นสมมติ',
  area: 'ต.สมมติใต้',
  state: 'proposed',
  opens: { action: 'district.lookup', path: '/example/episodes/episode-1' },
} as const;

/** A registered Module that was never Activated, with an event of its own. */
const dormantModule: BackendModuleManifest = {
  ...exampleModule,
  moduleId: 'dormant',
  routes: undefined,
  ownedTables: { prefix: 'dormant_', tables: [] },
  permissions: { ...exampleModule.permissions, namespace: 'dormant' },
  openEvents: () =>
    Promise.resolve([{ ...OPEN_EVENT, key: 'dormant-1', name: 'เหตุการณ์ที่ยังไม่เปิดใช้' }]),
};

/** An Activated Module whose events cannot be read while `failing` is set. */
let failing = false;
const failingModule: BackendModuleManifest = {
  ...dormantModule,
  moduleId: 'failing',
  ownedTables: { prefix: 'failing_', tables: [] },
  permissions: { ...exampleModule.permissions, namespace: 'failing' },
  openEvents: () => (failing ? Promise.reject(new Error('unavailable')) : Promise.resolve([])),
};

const dependencies: AppDependencies = {
  now: () => NOW,
  modules: [...MODULES, exampleModule, dormantModule, failingModule],
};

const openEvents = (headers: Record<string, string>) =>
  createApp(dependencies).request(`${BASE}/api/open-events`, { headers }, env);

beforeAll(async () => {
  await seedAccount(env.DB, {
    userId: ADMIN_ID,
    displayName: 'ผู้ดูแลระบบ แถบเหตุการณ์',
    status: 'approved',
    issuer: 'test',
    subject: 'strip-admin',
    roles: [{ role: 'system_administrator' }],
  });
  await seedAccount(env.DB, {
    userId: DHO_STAFF_ID,
    displayName: 'เจ้าหน้าที่ สสอ. แถบเหตุการณ์',
    status: 'approved',
    issuer: 'test',
    subject: 'strip-dho',
    roles: [{ role: 'district_health_office_staff' }],
  });
  await seedAccount(env.DB, {
    userId: COORDINATOR_ID,
    displayName: 'ผู้ประสานเหตุการณ์ แถบเหตุการณ์',
    status: 'approved',
    issuer: 'test',
    subject: 'strip-coordinator',
    roles: [{ role: 'district_health_office_staff' }],
    permissionSets: ['event_coordinator'],
  });
  await seedAccount(env.DB, {
    userId: UNIT_STAFF_ID,
    displayName: 'เจ้าหน้าที่หน่วย แถบเหตุการณ์',
    status: 'approved',
    issuer: 'test',
    subject: 'strip-unit',
    roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-T26-A' }],
  });
  for (const manifest of [exampleModule, failingModule]) {
    await activateModule(
      env.DB,
      manifest.moduleId,
      manifest.processingDeclaration.version,
      ADMIN_ID,
    );
  }
});

beforeEach(() => {
  failing = false;
  setExampleOpenEvents([]);
});

describe('the open events of Activated Modules (#1 story 60)', () => {
  it('lists each open event by name and area, with the work page a user may open', async () => {
    setExampleOpenEvents([OPEN_EVENT]);

    const response = await openEvents(DHO);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      entries: [
        {
          moduleId: 'example',
          key: 'event-1',
          name: 'เหตุการณ์สมมติ',
          area: 'ต.สมมติเหนือ',
          state: 'open',
          declaredAt: '2026-12-14T01:00:00.000Z',
          link: '/example/events/event-1',
        },
      ],
      incomplete: false,
    });
  });

  it('leaves out the events of a Module that is not Activated', async () => {
    const response = await openEvents(DHO);

    expect(await response.json()).toEqual({ entries: [], incomplete: false });
  });

  it('shows a proposed event only to an Event Coordinator', async () => {
    setExampleOpenEvents([OPEN_EVENT, PROPOSED_EVENT]);
    const keysFor = async (headers: Record<string, string>) =>
      ((await (await openEvents(headers)).json()) as { entries: { key: string }[] }).entries.map(
        (entry) => entry.key,
      );

    expect(await keysFor(DHO)).toEqual(['event-1']);
    expect(await keysFor(COORDINATOR)).toEqual(['event-1', 'episode-1']);
  });

  it.each([
    ['Service Unit Staff without the Module action', UNIT_STAFF],
    ['a System Administrator', ADMIN],
  ])('shows the event to %s, with no link to open it', async (_who, headers) => {
    setExampleOpenEvents([OPEN_EVENT]);

    const response = await openEvents(headers);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      entries: [{ key: 'event-1', name: 'เหตุการณ์สมมติ', area: 'ต.สมมติเหนือ', link: null }],
    });
  });

  it('still lists what it could read when a Module cannot report, and says the list may be incomplete', async () => {
    setExampleOpenEvents([OPEN_EVENT]);
    failing = true;

    const response = await openEvents(DHO);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      entries: [{ moduleId: 'example', key: 'event-1' }],
      incomplete: true,
    });
  });

  // Characterization: every `/api/*` route has required a signed-in, approved account since #6.
  it('answers nobody who is not signed in', async () => {
    setExampleOpenEvents([OPEN_EVENT]);

    const response = await openEvents({});

    expect(response.status).toBe(403);
  });
});
