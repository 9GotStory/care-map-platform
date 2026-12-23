import { describe, expect, it } from 'vitest';
import { readConfiguration } from './configuration';

/** A Real-Data Gate declaration that names both approvals ADR-0034 requires. */
const GATE_PASSED = 'legal-and-privacy=ADR-0035; production-readiness=PRS-001';

/** A synthetic square subdistrict in open sea off 0°N 0°E, far from any real place. */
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

/** Synthetic boundaries for two subdistricts of the synthetic district 9901. */
const BOUNDARIES = JSON.stringify({ '990101': square(0), '990102': square(0.1) });

/** A synthetic Geographic Scope that is not Song district (BEH-058). */
const SCOPE = {
  GEOGRAPHIC_SCOPE_PROVINCE: '99',
  GEOGRAPHIC_SCOPE_DISTRICT: '9901',
  DISTRICT_HEALTH_OFFICE_NAME: 'สำนักงานสาธารณสุขอำเภอสมมติ',
  DISTRICT_HEALTH_OFFICE_SHORT_NAME: 'สสอ.สมมติ',
  HANDLE_SECRET: 'synthetic-test-handle-secret-not-for-deployment',
  SUBDISTRICT_BOUNDARIES: BOUNDARIES,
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
function local(vars: Record<string, string | undefined> = {}) {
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

describe('the subdistrict boundaries a village is checked against (#17)', () => {
  it('reads the subdistrict boundaries of the Geographic Scope', () => {
    const read = readConfiguration(local());
    expect(read).toMatchObject({
      configuration: { subdistrictBoundaries: { '990101': square(0), '990102': square(0.1) } },
    });
  });

  it.each([
    ['missing', undefined],
    ['still a placeholder', 'REPLACE_WITH_SUBDISTRICT_BOUNDARIES'],
    ['not JSON', '{"990101": '],
    ['empty', '{}'],
    ['for a subdistrict outside the district', JSON.stringify({ '990201': square(0) })],
    [
      'with a ring that does not close',
      JSON.stringify({
        '990101': [
          [
            [
              [0, 0],
              [0.1, 0],
              [0.1, 0.1],
              [0, 0.1],
            ],
          ],
        ],
      }),
    ],
    [
      'with a latitude past the pole',
      JSON.stringify({
        '990101': [
          [
            [
              [0, 0],
              [0.1, 0],
              [0.1, 91],
              [0, 0],
            ],
          ],
        ],
      }),
    ],
  ])('refuses SUBDISTRICT_BOUNDARIES %s', (_, value) => {
    const read = readConfiguration(local({ SUBDISTRICT_BOUNDARIES: value }));
    expect(read).toEqual({ problem: expect.stringContaining('SUBDISTRICT_BOUNDARIES') });
  });
});

describe('the script the mock air-quality provider plays (#41)', () => {
  it('may be chosen in a local run, and is current readings otherwise', () => {
    expect(readConfiguration(local({ AIR_QUALITY_MOCK_SCRIPT: 'failure' }))).toMatchObject({
      configuration: { airQualityMockScript: 'failure' },
    });
    expect(readConfiguration(local())).toMatchObject({
      configuration: { airQualityMockScript: 'current' },
    });
  });

  it('is refused when it is not one the mock knows', () => {
    expect(readConfiguration(local({ AIR_QUALITY_MOCK_SCRIPT: 'clean-air' }))).toEqual({
      problem: expect.stringContaining('AIR_QUALITY_MOCK_SCRIPT'),
    });
  });

  it.each(['staging', 'production'])('is refused in %s, whatever it is', (appEnv) => {
    expect(readConfiguration(remote(appEnv, { AIR_QUALITY_MOCK_SCRIPT: 'current' }))).toEqual({
      problem: `AIR_QUALITY_MOCK_SCRIPT is refused in ${appEnv}`,
    });
  });
});

describe('the synthetic criteria a deployment may work under (#43)', () => {
  it('are off unless a local run or staging turns them on', () => {
    expect(readConfiguration(local())).toMatchObject({
      configuration: { syntheticCriteria: false },
    });
    expect(readConfiguration(local({ SYNTHETIC_CRITERIA: 'on' }))).toMatchObject({
      configuration: { syntheticCriteria: true },
    });
    expect(readConfiguration(remote('staging', { SYNTHETIC_CRITERIA: 'on' }))).toMatchObject({
      configuration: { syntheticCriteria: true },
    });
  });

  it('are refused in production, which works under approved criteria alone', () => {
    expect(readConfiguration(remote('production', { SYNTHETIC_CRITERIA: 'on' }))).toEqual({
      problem: 'SYNTHETIC_CRITERIA=on is refused in production',
    });
    expect(readConfiguration(remote('production'))).toMatchObject({
      configuration: { syntheticCriteria: false },
    });
  });

  it('are refused when set to anything but on or off', () => {
    expect(readConfiguration(local({ SYNTHETIC_CRITERIA: 'true' }))).toEqual({
      problem: 'SYNTHETIC_CRITERIA must be "on" or "off"',
    });
  });
});
