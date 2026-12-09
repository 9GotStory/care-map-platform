import { describe, expect, it } from 'vitest';
import { verifyArchitecture } from '../harness.ts';
import { noDeployableTestAdapter } from './dec-025.ts';

function violationsFor(wrangler: string) {
  return verifyArchitecture({
    project: { 'wrangler.jsonc': wrangler },
    rules: [noDeployableTestAdapter],
    exceptions: [],
    today: '2026-12-09',
  }).violations.map((v) => v.message);
}

describe('DEC-025: no deployable Worker configuration enables the test adapter', () => {
  it('passes a configuration that uses Access or leaves authentication unset', () => {
    expect(
      violationsFor(`{
        "vars": { "APP_ENV": "unconfigured" },
        "env": { "staging": { "vars": { "AUTH_MODE": "access" } } },
      }`),
    ).toEqual([]);
  });

  it.each([
    ['test mode at the top level', `{ "vars": { "AUTH_MODE": "test" } }`],
    [
      'test mode in an environment',
      `{ "env": { "staging": { "vars": { "AUTH_MODE" : 'test' } } } }`,
    ],
    ['a default test identity', `{ "vars": { "TEST_IDENTITY": "test|someone" } }`],
  ])('rejects %s', (_case, wrangler) => {
    expect(violationsFor(wrangler)).toHaveLength(1);
  });
});
