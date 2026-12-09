import type { Rule, RuleViolation } from '../harness.ts';

const CONFIGURATION = 'wrangler.jsonc';

const ENABLES_TEST_ADAPTER: ReadonlyArray<[pattern: RegExp, what: string]> = [
  [/["']AUTH_MODE["']\s*:\s*["']test["']/, 'sets AUTH_MODE to test'],
  [/["']TEST_IDENTITY["']\s*:/, 'sets a default TEST_IDENTITY'],
];

/**
 * The test authentication adapter is for local runs and tests only (ADR-0020,
 * BEH-027). Any configuration in wrangler.jsonc can be deployed, so none of it
 * may switch the adapter on; local runs set it in the untracked `.dev.vars`.
 */
export const noDeployableTestAdapter: Rule = {
  id: 'DEC-025',
  adr: '0020',
  description:
    'No deployable Worker configuration enables the test authentication adapter; it is set only in local, untracked variables.',
  check(project) {
    if (!project.paths.includes(CONFIGURATION)) return [];
    const text = project.read(CONFIGURATION);
    const violations: RuleViolation[] = [];
    for (const [pattern, what] of ENABLES_TEST_ADAPTER) {
      if (pattern.test(text)) violations.push({ path: CONFIGURATION, message: what });
    }
    return violations;
  },
  examples: {
    valid: { [CONFIGURATION]: '{ "vars": { "AUTH_MODE": "access" } }' },
    violation: { [CONFIGURATION]: '{ "vars": { "AUTH_MODE": "test" } }' },
  },
};
