import type { DistrictHealthOffice } from '@shared/schemas/district-health-office';
import { parseIdentity } from './authentication/test-adapter';
import type { VerifiedIdentity } from './authentication/verified-identity';
import {
  readSubdistrictBoundaries,
  type SubdistrictBoundaries,
} from './geography/subdistrict-boundaries';

/** What the mock air-quality provider can be told to play (#41); a local run or a test chooses. */
export const MOCK_SCRIPTS = [
  'current',
  'partial',
  'absent',
  'invalid',
  'future',
  'zero',
  'repeated',
  'failure',
  'old',
  'rising',
  'falling',
] as const;
export type MockScript = (typeof MOCK_SCRIPTS)[number];

export type AuthConfiguration =
  | { mode: 'test'; defaultIdentity?: VerifiedIdentity }
  | { mode: 'access'; teamDomain: string; audience: string };

/** The province and district one Deployment serves (ADR-0032), as their administrative codes. */
export interface GeographicScope {
  /** Two digits. */
  province: string;
  /** Four digits, starting with the province's code. */
  district: string;
}

export interface PlatformConfiguration {
  appEnv: string;
  auth: AuthConfiguration;
  geographicScope: GeographicScope;
  /** What the shell and the stamps call the office, never written in code (DEC-020). */
  districtHealthOffice: DistrictHealthOffice;
  /** The boundary of each subdistrict of the Geographic Scope, a village is checked against (#17). */
  subdistrictBoundaries: SubdistrictBoundaries;
  /** The secret session-bound handles are sealed with (#12); a deployment secret, never a var. */
  handleSecret: string;
  /** On unless a production deployment past the Real-Data Gate turns it off (ADR-0039, BEH-071). */
  syntheticDataLabel: boolean;
  /** What the mock air-quality provider plays (#41): current readings, unless a local run says otherwise. */
  airQualityMockScript: MockScript;
  /**
   * Whether criteria versions (#43) and retention policies (#25) marked synthetic may be in
   * force: off unless a local run or staging turns them on, and never in production (OI-26, in
   * the manner of BEH-038).
   */
  syntheticCriteria: boolean;
}

/** The subdistricts of the Geographic Scope, by code: those the deployment states a boundary for. */
export const subdistrictsOf = (configuration: PlatformConfiguration): string[] =>
  Object.keys(configuration.subdistrictBoundaries).sort();

/** The shortest handle secret accepted: handles must not be forgeable (BEH-051). */
const MIN_HANDLE_SECRET_LENGTH = 32;

/** Reads deployment configuration. Anything missing or contradictory is a problem, never a default. */
export function readConfiguration(
  env: Record<string, unknown>,
): { configuration: PlatformConfiguration } | { problem: string } {
  const appEnv = text(env.APP_ENV);
  if (!appEnv) return { problem: 'APP_ENV is not set' };
  const label = readSyntheticDataLabel(appEnv, env);
  if ('problem' in label) return label;
  const { syntheticDataLabel } = label;
  const scope = readGeographicScope(env);
  if ('problem' in scope) return scope;
  const { geographicScope } = scope;
  const office = readDistrictHealthOffice(env);
  if ('problem' in office) return office;
  const { districtHealthOffice } = office;
  const boundaries = readSubdistrictBoundaries(
    env.SUBDISTRICT_BOUNDARIES,
    geographicScope.district,
  );
  if ('problem' in boundaries) return boundaries;
  const { subdistrictBoundaries } = boundaries;
  const handleSecret = text(env.HANDLE_SECRET);
  if (!handleSecret || handleSecret.length < MIN_HANDLE_SECRET_LENGTH) {
    return {
      problem: `HANDLE_SECRET must be set, at least ${MIN_HANDLE_SECRET_LENGTH} characters`,
    };
  }
  const mock = readAirQualityMockScript(appEnv, env);
  if ('problem' in mock) return mock;
  const { airQualityMockScript } = mock;
  const criteria = readSyntheticCriteria(appEnv, env);
  if ('problem' in criteria) return criteria;
  const { syntheticCriteria } = criteria;

  if (env.AUTH_MODE === 'test') {
    // The test adapter exists for local runs and tests only (ADR-0020, BEH-027).
    if (appEnv !== 'local')
      return { problem: `the test authentication adapter is enabled in ${appEnv}` };
    return {
      configuration: {
        appEnv,
        syntheticDataLabel,
        geographicScope,
        districtHealthOffice,
        subdistrictBoundaries,
        handleSecret,
        airQualityMockScript,
        syntheticCriteria,
        auth: { mode: 'test', defaultIdentity: parseIdentity(text(env.TEST_IDENTITY)) },
      },
    };
  }
  if (env.AUTH_MODE === 'access') {
    const teamDomain = configured(env.ACCESS_TEAM_DOMAIN);
    const audience = configured(env.ACCESS_AUD);
    if (!teamDomain || !audience) {
      return { problem: 'ACCESS_TEAM_DOMAIN and ACCESS_AUD must be set for Cloudflare Access' };
    }
    return {
      configuration: {
        appEnv,
        syntheticDataLabel,
        geographicScope,
        districtHealthOffice,
        subdistrictBoundaries,
        handleSecret,
        airQualityMockScript,
        syntheticCriteria,
        auth: { mode: 'access', teamDomain, audience },
      },
    };
  }
  return { problem: 'AUTH_MODE must be "access" or "test"' };
}

/**
 * The label is on unless a production deployment past the Real-Data Gate sets it off.
 * Off anywhere else, or without a complete declaration, is a problem (ADR-0039, BEH-071).
 */
function readSyntheticDataLabel(
  appEnv: string,
  env: Record<string, unknown>,
): { syntheticDataLabel: boolean } | { problem: string } {
  if (env.SYNTHETIC_DATA_LABEL !== 'off') return { syntheticDataLabel: true };
  if (appEnv !== 'production') {
    return { problem: `SYNTHETIC_DATA_LABEL=off is refused in ${appEnv}` };
  }
  const problem = gateProblem(env.REAL_DATA_GATE);
  if (problem) return { problem: `SYNTHETIC_DATA_LABEL=off is refused: ${problem}` };
  return { syntheticDataLabel: false };
}

/** A local run may choose what the mock provider plays; anywhere else, setting it is a problem. */
function readAirQualityMockScript(
  appEnv: string,
  env: Record<string, unknown>,
): { airQualityMockScript: MockScript } | { problem: string } {
  const chosen = text(env.AIR_QUALITY_MOCK_SCRIPT);
  if (chosen === undefined) return { airQualityMockScript: 'current' };
  if (appEnv !== 'local') return { problem: `AIR_QUALITY_MOCK_SCRIPT is refused in ${appEnv}` };
  const script = MOCK_SCRIPTS.find((known) => known === chosen);
  if (script === undefined) {
    return { problem: `AIR_QUALITY_MOCK_SCRIPT must be one of ${MOCK_SCRIPTS.join(', ')}` };
  }
  return { airQualityMockScript: script };
}

/** Where made-up criteria may be in force: nowhere a decision could touch a real person. */
const SYNTHETIC_CRITERIA_ENVIRONMENTS = ['local', 'staging'];

/** Criteria marked synthetic are for local runs and staging; a production deployment is refused with them. */
function readSyntheticCriteria(
  appEnv: string,
  env: Record<string, unknown>,
): { syntheticCriteria: boolean } | { problem: string } {
  const set = text(env.SYNTHETIC_CRITERIA) ?? 'off';
  if (set === 'off') return { syntheticCriteria: false };
  if (set !== 'on') return { problem: 'SYNTHETIC_CRITERIA must be "on" or "off"' };
  if (!SYNTHETIC_CRITERIA_ENVIRONMENTS.includes(appEnv)) {
    return { problem: `SYNTHETIC_CRITERIA=on is refused in ${appEnv}` };
  }
  return { syntheticCriteria: true };
}

/**
 * The Geographic Scope is stated once, in the deployment configuration, and never
 * defaulted (ADR-0032, BEH-058).
 */
function readGeographicScope(
  env: Record<string, unknown>,
): { geographicScope: GeographicScope } | { problem: string } {
  const province = text(env.GEOGRAPHIC_SCOPE_PROVINCE);
  const district = text(env.GEOGRAPHIC_SCOPE_DISTRICT);
  if (!province || !district) {
    return { problem: 'GEOGRAPHIC_SCOPE_PROVINCE and GEOGRAPHIC_SCOPE_DISTRICT must be set' };
  }
  if (!/^\d{2}$/.test(province)) {
    return { problem: 'GEOGRAPHIC_SCOPE_PROVINCE must be a two-digit province code' };
  }
  if (!/^\d{4}$/.test(district) || !district.startsWith(province)) {
    return {
      problem: `GEOGRAPHIC_SCOPE_DISTRICT must be a four-digit district code in province ${province}`,
    };
  }
  return { geographicScope: { province, district } };
}

/** The office's names are stated beside the Geographic Scope, and never defaulted either (DEC-020). */
function readDistrictHealthOffice(
  env: Record<string, unknown>,
): { districtHealthOffice: DistrictHealthOffice } | { problem: string } {
  const name = configured(env.DISTRICT_HEALTH_OFFICE_NAME);
  const shortName = configured(env.DISTRICT_HEALTH_OFFICE_SHORT_NAME);
  if (!name || !shortName) {
    return {
      problem: 'DISTRICT_HEALTH_OFFICE_NAME and DISTRICT_HEALTH_OFFICE_SHORT_NAME must be set',
    };
  }
  return { districtHealthOffice: { name, shortName } };
}

/** The approvals ADR-0034 requires before real data, each named in REAL_DATA_GATE by its record. */
const GATE_APPROVALS = ['legal-and-privacy', 'production-readiness'] as const;
type RealDataGateApproval = (typeof GATE_APPROVALS)[number];

/** Whether a name in REAL_DATA_GATE is one of the gate's approvals, not a misspelt or invented one. */
function isRealDataGateApproval(name: string): name is RealDataGateApproval {
  return (GATE_APPROVALS as readonly string[]).includes(name);
}

/** What is wrong with a REAL_DATA_GATE declaration, or nothing when it names every approval. */
function gateProblem(value: unknown): string | undefined {
  const seen = new Set<RealDataGateApproval>();
  const named = new Set<RealDataGateApproval>();
  for (const entry of (text(value) ?? '').split(';')) {
    if (!entry.trim()) continue;
    const parts = entry.split('=').map((part) => part.trim());
    if (parts.length !== 2 || !parts[0]) {
      return `REAL_DATA_GATE has "${entry.trim()}", which is not approval=record`;
    }
    const [name, record] = parts as [string, string];
    if (!isRealDataGateApproval(name)) {
      return `REAL_DATA_GATE names ${name}, which is not an approval of the Real-Data Gate`;
    }
    if (seen.has(name)) return `REAL_DATA_GATE names ${name} twice`;
    seen.add(name);
    if (configured(record)) named.add(name);
  }
  const missing = GATE_APPROVALS.filter((approval) => !named.has(approval));
  return missing.length > 0 ? `REAL_DATA_GATE does not name ${missing.join(' and ')}` : undefined;
}

/** A value that is set and is not one of the REPLACE_WITH_* placeholders in wrangler.jsonc. */
function configured(value: unknown): string | undefined {
  const set = text(value);
  return set && !set.startsWith('REPLACE_WITH_') ? set : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}
