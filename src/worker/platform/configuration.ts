import { parseIdentity } from './authentication/test-adapter';
import type { VerifiedIdentity } from './authentication/verified-identity';

export type AuthConfiguration =
  | { mode: 'test'; defaultIdentity?: VerifiedIdentity }
  | { mode: 'access'; teamDomain: string; audience: string };

export interface PlatformConfiguration {
  appEnv: string;
  auth: AuthConfiguration;
  /** On unless the deployment explicitly turns it off (the Synthetic Label Rule). */
  syntheticDataLabel: boolean;
}

/** Reads deployment configuration. Anything missing or contradictory is a problem, never a default. */
export function readConfiguration(
  env: Record<string, unknown>,
): { configuration: PlatformConfiguration } | { problem: string } {
  const appEnv = text(env.APP_ENV);
  if (!appEnv) return { problem: 'APP_ENV is not set' };
  const syntheticDataLabel = env.SYNTHETIC_DATA_LABEL !== 'off';

  if (env.AUTH_MODE === 'test') {
    // The test adapter exists for local runs and tests only (ADR-0020, BEH-027).
    if (appEnv !== 'local')
      return { problem: `the test authentication adapter is enabled in ${appEnv}` };
    return {
      configuration: {
        appEnv,
        syntheticDataLabel,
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
      configuration: { appEnv, syntheticDataLabel, auth: { mode: 'access', teamDomain, audience } },
    };
  }
  return { problem: 'AUTH_MODE must be "access" or "test"' };
}

/** A value that is set and is not one of the REPLACE_WITH_* placeholders in wrangler.jsonc. */
function configured(value: unknown): string | undefined {
  const set = text(value);
  return set && !set.startsWith('REPLACE_WITH_') ? set : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}
