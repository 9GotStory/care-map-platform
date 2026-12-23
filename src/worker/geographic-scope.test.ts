import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { createApp } from './app';
import { MODULES } from './modules';
import { registryModule } from './modules/registry/manifest';
import type { BackendModuleManifest } from './platform/modules/manifest';
import { createScheduledHandler } from './scheduled';
import { seedAccount } from './test/accounts';
import { exampleModule } from './test/example-module';
import { withStatuses } from './test/modules';

/**
 * A Deployment's Geographic Scope never changes for the life of its data (#100, ADR-0043,
 * BEH-058). The suite's scope is district 9901; the subdistricts are inserted here because the
 * application refuses to add one outside it. Synthetic Data only (ADR-0018).
 */

const ME = 'https://caremap.test/api/me';
const STAFF = { 'X-Test-Identity': 'test|scope-staff' };
const ADMIN = {
  'X-Test-Identity': 'test|scope-admin',
  Origin: 'https://caremap.test',
  'X-Care-Map-Request': '1',
  'Content-Type': 'application/json',
};

let errorLog: MockInstance<typeof console.error>;

beforeAll(async () => {
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-000000001001',
    displayName: 'นายสมมุติ ขอบเขต',
    status: 'approved',
    issuer: 'test',
    subject: 'scope-staff',
  });
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-000000001002',
    displayName: 'ผู้ดูแลระบบ ขอบเขต',
    status: 'approved',
    issuer: 'test',
    subject: 'scope-admin',
    roles: [{ role: 'system_administrator' }],
  });
});

beforeEach(() => {
  errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  errorLog.mockRestore();
});

const holdSubdistricts = (...codes: string[]) =>
  env.DB.batch(
    codes.flatMap((code) => [
      env.DB.prepare('INSERT INTO registry_subdistrict (code) VALUES (?)').bind(code),
      env.DB.prepare(
        `INSERT INTO registry_subdistrict_version (code, version, name, effective_from, recorded_at, recorded_by)
         VALUES (?, 1, ?, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', 'test')`,
      ).bind(code, `ตำบลทดสอบ ${code}`),
    ]),
  );

/** A System Administrator adds a subdistrict through the registry's own route. */
const addSubdistrict = (code: string) =>
  createApp(withStatuses({ modules: MODULES }, [[registryModule.moduleId, 'activated']])).request(
    'https://caremap.test/api/modules/registry/master-data/subdistricts',
    { method: 'POST', headers: ADMIN, body: JSON.stringify({ code, name: 'ตำบลเพิ่ม' }) },
    env,
  );

const auditEntryCount = () =>
  env.DB.prepare('SELECT COUNT(*) AS entries FROM platform_audit_entry').first<number>('entries');

/** The Operational Log entries, whatever wrote them. */
const logged = () => errorLog.mock.calls.map(([entry]) => entry as unknown);

/** One tick of the scheduler for an Activated Module with one job; answers how often it ran. */
async function tick() {
  let runs = 0;
  const working: BackendModuleManifest = {
    ...exampleModule,
    scheduledJobs: [
      {
        jobId: 'count',
        run: async () => {
          runs += 1;
        },
      },
    ],
  };
  const dependencies = withStatuses({ modules: [working], newId: () => 'correlation-0101' }, [
    [working.moduleId, 'activated'],
  ]);
  await createScheduledHandler(dependencies)(
    createScheduledController(),
    env,
    createExecutionContext(),
  );
  return runs;
}

// Master data is append-only, so the tests run in the order the data arrives in.
describe('while master data holds no subdistrict (BEH-058, characterization)', () => {
  it('serves requests and runs scheduled jobs', async () => {
    expect((await createApp().request(ME, { headers: STAFF }, env)).status).toBe(200);
    expect(await tick()).toBe(1);
    expect(logged()).toEqual([]);
  });
});

describe('while every subdistrict held is in the Geographic Scope (BEH-058, characterization)', () => {
  beforeAll(() => holdSubdistricts('990101', '990102'));

  it('serves requests and runs scheduled jobs', async () => {
    expect((await createApp().request(ME, { headers: STAFF }, env)).status).toBe(200);
    expect(await tick()).toBe(1);
    expect(logged()).toEqual([]);
  });

  it('saves a change', async () => {
    expect((await addSubdistrict('990103')).status).toBe(201);
  });

  it('asks master data once per isolate, not once per request', async () => {
    const prepare = vi.spyOn(env.DB, 'prepare');
    const app = createApp();

    await app.request(ME, { headers: STAFF }, env);
    await app.request(ME, { headers: STAFF }, env);

    const asked = prepare.mock.calls.filter(([sql]) => sql.includes('registry_subdistrict'));
    prepare.mockRestore();
    expect(asked).toHaveLength(1);
  });
});

describe('while master data holds subdistricts of another district (BEH-058)', () => {
  beforeAll(() => holdSubdistricts('980102', '980101'));

  const MISMATCH =
    'GEOGRAPHIC_SCOPE_DISTRICT is 9901, but registry master data holds subdistricts of other districts: 980101, 980102';

  it('refuses a request as misconfigured, and the Operational Log names the mismatch by codes', async () => {
    const response = await createApp({ newId: () => 'correlation-0100' }).request(
      ME,
      { headers: STAFF },
      env,
    );

    expect(response.status).toBe(503);
    expect(response.headers.get('X-Correlation-Id')).toBe('correlation-0100');
    expect(await response.json()).toEqual({
      error: { code: 'CONFIGURATION_ERROR', message: 'Care Map is not configured correctly' },
    });
    expect(logged()).toEqual([
      {
        level: 'error',
        code: 'CONFIGURATION_ERROR',
        message: MISMATCH,
        correlationId: 'correlation-0100',
      },
    ]);
  });

  it('changes nothing for a change it refuses (characterization)', async () => {
    const before = await auditEntryCount();

    expect((await addSubdistrict('990104')).status).toBe(503);

    const { results } = await env.DB.prepare(
      'SELECT code FROM registry_subdistrict ORDER BY code',
    ).all();
    expect(results.map(({ code }) => code)).toEqual([
      '980101',
      '980102',
      '990101',
      '990102',
      '990103',
    ]);
    expect(await auditEntryCount()).toBe(before);
  });

  it('runs no scheduled job, and says why in the Operational Log', async () => {
    expect(await tick()).toBe(0);
    expect(logged()).toEqual([
      {
        level: 'error',
        code: 'CONFIGURATION_ERROR',
        message: MISMATCH,
        correlationId: 'correlation-0101',
      },
    ]);
  });
});
