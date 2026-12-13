import { describe, expect, it } from 'vitest';
import { readConfiguration } from './configuration';

/** A Real-Data Gate declaration that names both approvals ADR-0034 requires. */
const GATE_PASSED = 'legal-and-privacy=ADR-0035; production-readiness=PRS-001';

/** A synthetic Geographic Scope that is not Song district (BEH-058). */
const SCOPE = {
  GEOGRAPHIC_SCOPE_PROVINCE: '99',
  GEOGRAPHIC_SCOPE_DISTRICT: '9901',
  HANDLE_SECRET: 'synthetic-test-handle-secret-not-for-deployment',
};

/** A remote deployment's settings, as wrangler.jsonc gives them, with the label setting to vary. */
function remote(appEnv: string, vars: Record<string, string> = {}) {
  return {
    APP_ENV: appEnv,
    AUTH_MODE: 'access',
    ACCESS_TEAM_DOMAIN: 'caremap-synthetic.cloudflareaccess.test',
    ACCESS_AUD: 'synthetic-audience',
    ...SCOPE,
    ...vars,
  };
}

/** A local run's settings, with the test authentication adapter. */
function local(vars: Record<string, string> = {}) {
  return { APP_ENV: 'local', AUTH_MODE: 'test', ...SCOPE, ...vars };
}

/** Production setting the label off, with the given Real-Data Gate declaration. */
function productionOff(declaration: string) {
  return readConfiguration(
    remote('production', { SYNTHETIC_DATA_LABEL: 'off', REAL_DATA_GATE: declaration }),
  );
}

describe('the Synthetic Data label (BEH-071)', () => {
  it('refuses SYNTHETIC_DATA_LABEL=off in staging', () => {
    expect(readConfiguration(remote('staging', { SYNTHETIC_DATA_LABEL: 'off' }))).toEqual({
      problem: expect.stringContaining('SYNTHETIC_DATA_LABEL'),
    });
  });

  it('turns off in production that declares both approvals of the Real-Data Gate', () => {
    expect(productionOff(GATE_PASSED)).toMatchObject({
      configuration: { syntheticDataLabel: false },
    });
  });

  it.each([
    ['leaves out an approval', 'legal-and-privacy=ADR-0035', 'production-readiness'],
    [
      'still holds a placeholder',
      'legal-and-privacy=ADR-0035; production-readiness=REPLACE_WITH_PRODUCTION_READINESS_RECORD',
      'production-readiness',
    ],
    [
      'names an approval it does not know',
      `${GATE_PASSED}; legal-and-privacy-waiver=PO`,
      'legal-and-privacy-waiver',
    ],
    [
      'names an approval twice',
      `${GATE_PASSED}; production-readiness=PRS-002`,
      'production-readiness',
    ],
    [
      'holds a record with an equals sign',
      'legal-and-privacy=ADR=0035; production-readiness=PRS-001',
      'REAL_DATA_GATE',
    ],
    ['holds a record with no approval', `${GATE_PASSED}; =X`, 'REAL_DATA_GATE'],
  ])('refuses off in production when the gate %s', (_, declaration, named) => {
    expect(productionOff(declaration)).toEqual({ problem: expect.stringContaining(named) });
  });

  describe('characterization', () => {
    it('refuses SYNTHETIC_DATA_LABEL=off in a local run, even with the gate declared', () => {
      const read = readConfiguration(
        local({ SYNTHETIC_DATA_LABEL: 'off', REAL_DATA_GATE: GATE_PASSED }),
      );
      expect(read).toEqual({ problem: expect.stringContaining('SYNTHETIC_DATA_LABEL') });
    });

    it('refuses off in production with no gate declared', () => {
      const read = readConfiguration(remote('production', { SYNTHETIC_DATA_LABEL: 'off' }));
      expect(read).toEqual({ problem: expect.stringContaining('REAL_DATA_GATE') });
    });

    it.each([
      ['on', { SYNTHETIC_DATA_LABEL: 'on' }],
      ['missing', {}],
      ['an unknown value', { SYNTHETIC_DATA_LABEL: 'false' }],
      ['off in another case', { SYNTHETIC_DATA_LABEL: 'OFF' }],
    ])('shows the label in production past the gate when the setting is %s', (_, vars) => {
      const read = readConfiguration(
        remote('production', { REAL_DATA_GATE: GATE_PASSED, ...vars }),
      );
      expect(read).toMatchObject({ configuration: { syntheticDataLabel: true } });
    });
  });
});
