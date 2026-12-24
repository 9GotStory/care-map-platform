import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { moduleIdSchema } from '@shared/schemas/modules';
import { createApp, type AppDependencies } from './app';
import { MODULES } from './modules';
import { seedAccount } from './test/accounts';
import { exampleModule, setExampleOpenEvents } from './test/example-module';
import { activateModule } from './test/modules';
import type { BackendModuleManifest } from './platform/modules/manifest';
import type { OpenEventViewer } from './platform/modules/open-events';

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
const OTHER_UNIT_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000026a5';
const BOTH_ROLES_ID = '0b9f6a2e-0000-4000-8000-0000000026a6';
const UNIT_COORDINATOR_ID = '0b9f6a2e-0000-4000-8000-0000000026a7';

const as = (subject: string) => ({ 'X-Test-Identity': `test|${subject}`, 'X-Test-Session': 's1' });
const DHO = as('strip-dho');
const COORDINATOR = as('strip-coordinator');
const UNIT_STAFF = as('strip-unit');
const ADMIN = as('strip-admin');
const OTHER_UNIT_STAFF = as('strip-other-unit');
const BOTH_ROLES = as('strip-both-roles');
const UNIT_COORDINATOR = as('strip-unit-coordinator');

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
  moduleId: moduleIdSchema.parse('dormant'),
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
  moduleId: moduleIdSchema.parse('failing'),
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
  await seedAccount(env.DB, {
    userId: OTHER_UNIT_STAFF_ID,
    displayName: 'เจ้าหน้าที่หน่วยอื่น แถบเหตุการณ์',
    status: 'approved',
    issuer: 'test',
    subject: 'strip-other-unit',
    roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-T26-B' }],
  });
  await seedAccount(env.DB, {
    userId: BOTH_ROLES_ID,
    displayName: 'เจ้าหน้าที่สองบทบาท แถบเหตุการณ์',
    status: 'approved',
    issuer: 'test',
    subject: 'strip-both-roles',
    roles: [
      { role: 'district_health_office_staff' },
      { role: 'service_unit_staff', serviceUnitId: 'SU-T26-A' },
    ],
  });
  // Event Coordinator is held by District Health Office accounts (OI-52); this one is seeded
  // with a unit role as well so that a proposed event reaches someone whose home could give way.
  await seedAccount(env.DB, {
    userId: UNIT_COORDINATOR_ID,
    displayName: 'ผู้ประสานหน่วย แถบเหตุการณ์',
    status: 'approved',
    issuer: 'test',
    subject: 'strip-unit-coordinator',
    roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-T26-A' }],
    permissionSets: ['event_coordinator'],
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
          becomesHome: false,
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

describe("the home an open event's list becomes (#1 story 57, information architecture §2)", () => {
  /** The example Module's event holds people of unit SU-T26-A, and of no other unit. */
  const eventOfUnitA = (viewer: OpenEventViewer) => [
    {
      ...OPEN_EVENT,
      becomesHome: viewer.roles.some(
        (held) => held.role === 'service_unit_staff' && held.serviceUnitId === 'SU-T26-A',
      ),
    },
  ];
  const becomesHomeFor = async (headers: Record<string, string>) =>
    ((await (await openEvents(headers)).json()) as { entries: { becomesHome?: boolean }[] })
      .entries[0]?.becomesHome;

  it("becomes the home of Service Unit Staff whose unit's people it holds", async () => {
    setExampleOpenEvents(eventOfUnitA);

    expect(await becomesHomeFor(UNIT_STAFF)).toBe(true);
  });

  it('leaves the home of Service Unit Staff of another unit as it is', async () => {
    setExampleOpenEvents(eventOfUnitA);

    expect(await becomesHomeFor(OTHER_UNIT_STAFF)).toBe(false);
  });

  // The Module says yes to everyone here: only a home that is a unit's people list gives way.
  it.each([
    ['District Health Office Staff', DHO],
    ['someone who is also District Health Office Staff, whose home is the overview', BOTH_ROLES],
  ])('leaves the home of %s as it is', async (_who, headers) => {
    setExampleOpenEvents([{ ...OPEN_EVENT, becomesHome: true }]);

    expect(await becomesHomeFor(headers)).toBe(false);
  });

  it('leaves the home as it is when the Module cannot tell, and says the list may be incomplete', async () => {
    setExampleOpenEvents([{ ...OPEN_EVENT, becomesHome: 'unknown' }]);

    expect(await (await openEvents(UNIT_STAFF)).json()).toMatchObject({
      entries: [{ key: 'event-1', becomesHome: false }],
      incomplete: true,
    });
  });

  it('never gives the home to a proposed event', async () => {
    setExampleOpenEvents([{ ...PROPOSED_EVENT, becomesHome: true }]);

    const response = await openEvents(UNIT_COORDINATOR);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ entries: [{ becomesHome: false }] });
  });
});
