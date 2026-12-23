import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { createApp } from './app';
import { accessDeployment } from './test/access-deployment';
import { seedAccount } from './test/accounts';

const BASE = 'https://caremap.test';
const accessEnv = { ...env, ...accessDeployment };

let errorLog: MockInstance<typeof console.error>;

beforeEach(() => {
  errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  errorLog.mockRestore();
});

/** The Operational Log entries written for configuration refusals. */
function configurationEntries() {
  return errorLog.mock.calls
    .map(([entry]) => entry as unknown)
    .filter(
      (entry): entry is Record<string, unknown> =>
        typeof entry === 'object' &&
        entry !== null &&
        (entry as { code?: unknown }).code === 'CONFIGURATION_ERROR',
    );
}

function meIn(deployment: Record<string, unknown>) {
  return createApp({ newId: () => 'correlation-0001' }).request(`${BASE}/api/me`, {}, deployment);
}

describe('a configuration refusal in the Operational Log (ADR-0029, ADR-0039)', () => {
  it('writes the reason for a staging deployment that sets the label off', async () => {
    const response = await meIn({ ...accessEnv, SYNTHETIC_DATA_LABEL: 'off' });

    expect(response.status).toBe(503);
    expect(configurationEntries()).toEqual([
      {
        level: 'error',
        code: 'CONFIGURATION_ERROR',
        message: 'SYNTHETIC_DATA_LABEL=off is refused in staging',
        correlationId: 'correlation-0001',
      },
    ]);
  });

  it('gives the browser the correlation ID of the entry, so the Operator can find it', async () => {
    const response = await meIn({ ...accessEnv, SYNTHETIC_DATA_LABEL: 'off' });

    expect(response.headers.get('X-Correlation-Id')).toBe('correlation-0001');
  });

  it('writes the reason for a production deployment that sets the label off without the whole Real-Data Gate (characterization)', async () => {
    const response = await meIn({
      ...accessEnv,
      APP_ENV: 'production',
      SYNTHETIC_DATA_LABEL: 'off',
      REAL_DATA_GATE: 'legal-and-privacy=ADR-0035',
    });

    expect(response.status).toBe(503);
    expect(configurationEntries()).toEqual([
      {
        level: 'error',
        code: 'CONFIGURATION_ERROR',
        message:
          'SYNTHETIC_DATA_LABEL=off is refused: REAL_DATA_GATE does not name production-readiness',
        correlationId: 'correlation-0001',
      },
    ]);
  });

  it('keeps the reason out of the browser, which sees the generic message (characterization)', async () => {
    const response = await meIn({ ...accessEnv, SYNTHETIC_DATA_LABEL: 'off' });

    const body = await response.text();
    expect(JSON.parse(body)).toEqual({
      error: { code: 'CONFIGURATION_ERROR', message: 'Care Map is not configured correctly' },
    });
    expect(body).not.toContain('SYNTHETIC_DATA_LABEL');
  });

  it('never writes the value of a secret the deployment holds (BEH-051, characterization)', async () => {
    // The refusal is about the very binding that holds the secret.
    const secret = 'synthetic-secret-token-7f3k9q';
    const response = await meIn({ ...accessEnv, ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: secret });

    expect(response.status).toBe(503);
    expect(configurationEntries()).toEqual([
      expect.objectContaining({
        message: 'ACCESS_TEAM_DOMAIN and ACCESS_AUD must be set for Cloudflare Access',
      }),
    ]);
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain(secret);
  });

  it.each([
    ['full name', { DISTRICT_HEALTH_OFFICE_NAME: undefined }],
    ['short name', { DISTRICT_HEALTH_OFFICE_SHORT_NAME: undefined }],
    ['full name but a blank', { DISTRICT_HEALTH_OFFICE_NAME: ' ' }],
    [
      'short name but a placeholder',
      { DISTRICT_HEALTH_OFFICE_SHORT_NAME: 'REPLACE_WITH_DISTRICT_HEALTH_OFFICE_SHORT_NAME' },
    ],
  ])('refuses a deployment that states no %s of the office (DEC-020)', async (_, names) => {
    const response = await meIn({ ...env, ...names });

    expect(response.status).toBe(503);
    expect(configurationEntries()).toEqual([
      {
        level: 'error',
        code: 'CONFIGURATION_ERROR',
        message: 'DISTRICT_HEALTH_OFFICE_NAME and DISTRICT_HEALTH_OFFICE_SHORT_NAME must be set',
        correlationId: 'correlation-0001',
      },
    ]);
  });

  it('writes an entry for every refused request, not once per isolate (characterization)', async () => {
    const app = createApp();
    const deployment = { ...accessEnv, SYNTHETIC_DATA_LABEL: 'off' };

    await app.request(`${BASE}/api/me`, {}, deployment);
    await app.request(`${BASE}/api/me`, {}, deployment);

    expect(configurationEntries()).toHaveLength(2);
  });

  it('writes no entry for a request that passes configuration (characterization)', async () => {
    await seedAccount(env.DB, {
      userId: '0b9f6a2e-0000-4000-8000-000000000065',
      displayName: 'นายสมมุติ ทดสอบ',
      status: 'approved',
      issuer: 'test',
      subject: 'staff-configured',
    });

    const response = await createApp().request(
      `${BASE}/api/me`,
      { headers: { 'X-Test-Identity': 'test|staff-configured' } },
      env,
    );

    expect(response.status).toBe(200);
    expect(configurationEntries()).toEqual([]);
  });
});
