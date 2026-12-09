import type { Rule, RuleViolation } from '../harness.ts';

/** Every file wrangler reads its deployable configuration from. */
const CONFIGURATIONS = ['wrangler.jsonc', 'wrangler.json', 'wrangler.toml'];

/** A key set to a value, as JSON(C) (`"KEY": "value"`) or TOML (`KEY = "value"`) writes it. */
const setting = (key: string, value = '[^"\']*') =>
  new RegExp(`["']?${key}["']?\\s*[:=]\\s*["']${value}["']`);

const ENABLES_TEST_ADAPTER: ReadonlyArray<[pattern: RegExp, what: string]> = [
  [setting('AUTH_MODE', 'test'), 'sets AUTH_MODE to test'],
  [setting('TEST_IDENTITY'), 'sets a default TEST_IDENTITY'],
  // The Worker accepts the test adapter only when APP_ENV is local, so a deployable
  // configuration that says local would let a test mode set anywhere else take effect.
  [setting('APP_ENV', 'local'), 'sets APP_ENV to local'],
];

/**
 * The test authentication adapter is for local runs and tests only (ADR-0020,
 * BEH-027). Any configuration wrangler reads can be deployed, so none of it may
 * switch the adapter on; local runs set it in the untracked `.dev.vars`.
 * Text-based: it reads the configuration files, not variables set in a dashboard.
 */
export const noDeployableTestAdapter: Rule = {
  id: 'DEC-025',
  adr: '0020',
  description:
    'No deployable Worker configuration enables the test authentication adapter; it is set only in local, untracked variables.',
  check(project) {
    const violations: RuleViolation[] = [];
    for (const path of CONFIGURATIONS.filter((file) => project.paths.includes(file))) {
      const text = project.read(path);
      for (const [pattern, what] of ENABLES_TEST_ADAPTER) {
        if (pattern.test(text)) violations.push({ path, message: what });
      }
    }
    return violations;
  },
  examples: {
    valid: { 'wrangler.jsonc': '{ "vars": { "APP_ENV": "unconfigured" } }' },
    violation: { 'wrangler.jsonc': '{ "vars": { "AUTH_MODE": "test" } }' },
  },
};
