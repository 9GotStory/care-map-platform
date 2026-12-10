import { describe, expect, it } from 'vitest';
import { readConfiguration } from './configuration';

/** A remote deployment's settings, as wrangler.jsonc gives them, with the label setting to vary. */
function remote(appEnv: string, vars: Record<string, string> = {}) {
  return {
    APP_ENV: appEnv,
    AUTH_MODE: 'access',
    ACCESS_TEAM_DOMAIN: 'caremap-synthetic.cloudflareaccess.test',
    ACCESS_AUD: 'synthetic-audience',
    ...vars,
  };
}

/** A local run's settings, with the test authentication adapter. */
const local = (vars: Record<string, string> = {}) => ({
  APP_ENV: 'local',
  AUTH_MODE: 'test',
  ...vars,
});

describe('the Synthetic Data label', () => {
  it('refuses SYNTHETIC_DATA_LABEL=off in staging', () => {
    expect(readConfiguration(remote('staging', { SYNTHETIC_DATA_LABEL: 'off' }))).toEqual({
      problem: expect.stringContaining('SYNTHETIC_DATA_LABEL'),
    });
  });

  it('turns off in production that declares both approvals of the real-data gate', () => {
    const read = readConfiguration(
      remote('production', {
        SYNTHETIC_DATA_LABEL: 'off',
        REAL_DATA_GATE: 'legal-and-privacy=ADR-0035; production-readiness=PRS-001',
      }),
    );
    expect(read).toMatchObject({ configuration: { syntheticDataLabel: false } });
  });

  it('refuses off in production when the gate leaves out an approval', () => {
    const read = readConfiguration(
      remote('production', {
        SYNTHETIC_DATA_LABEL: 'off',
        REAL_DATA_GATE: 'legal-and-privacy=ADR-0035',
      }),
    );
    expect(read).toEqual({ problem: expect.stringContaining('production-readiness') });
  });

  it('refuses off in production when an approval is still a placeholder', () => {
    const read = readConfiguration(
      remote('production', {
        SYNTHETIC_DATA_LABEL: 'off',
        REAL_DATA_GATE:
          'legal-and-privacy=ADR-0035; production-readiness=REPLACE_WITH_PRODUCTION_READINESS_RECORD',
      }),
    );
    expect(read).toEqual({ problem: expect.stringContaining('production-readiness') });
  });

  it('refuses off in production when the gate names an approval it does not know', () => {
    const read = readConfiguration(
      remote('production', {
        SYNTHETIC_DATA_LABEL: 'off',
        REAL_DATA_GATE:
          'legal-and-privacy=ADR-0035; production-readiness=PRS-001; legal-and-privacy-waiver=PO',
      }),
    );
    expect(read).toEqual({ problem: expect.stringContaining('legal-and-privacy-waiver') });
  });

  it('refuses off in production when the gate names an approval twice', () => {
    const read = readConfiguration(
      remote('production', {
        SYNTHETIC_DATA_LABEL: 'off',
        REAL_DATA_GATE:
          'legal-and-privacy=ADR-0035; production-readiness=PRS-001; production-readiness=PRS-002',
      }),
    );
    expect(read).toEqual({ problem: expect.stringContaining('production-readiness') });
  });

  describe('characterization', () => {
    it('refuses SYNTHETIC_DATA_LABEL=off in a local run, even with a gate declared', () => {
      const read = readConfiguration(
        local({
          SYNTHETIC_DATA_LABEL: 'off',
          REAL_DATA_GATE: 'legal-and-privacy=ADR-0035; production-readiness=PRS-001',
        }),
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
        remote('production', {
          REAL_DATA_GATE: 'legal-and-privacy=ADR-0035; production-readiness=PRS-001',
          ...vars,
        }),
      );
      expect(read).toMatchObject({ configuration: { syntheticDataLabel: true } });
    });
  });
});
