import { describe, expect, it } from 'vitest';
import { verifyArchitecture } from '../harness.ts';
import { noDeployableTestAdapter } from './dec-025.ts';

function violationsFor(path: string, configuration: string) {
  return verifyArchitecture({
    project: { [path]: configuration },
    rules: [noDeployableTestAdapter],
    exceptions: [],
    today: '2026-12-09',
  }).violations.map(({ path, message }) => ({ path, message }));
}

describe('DEC-025: no deployable Worker configuration enables the test adapter', () => {
  it('passes a configuration that uses Access or leaves authentication unset', () => {
    expect(
      violationsFor(
        'wrangler.jsonc',
        `{
        "vars": { "APP_ENV": "unconfigured" },
        "env": { "staging": { "vars": { "APP_ENV": "staging", "AUTH_MODE": "access" } } },
      }`,
      ),
    ).toEqual([]);
  });

  it.each([
    ['test mode at the top level', `{ "vars": { "AUTH_MODE": "test" } }`, 'sets AUTH_MODE to test'],
    [
      'test mode in an environment',
      `{ "env": { "staging": { "vars": { "AUTH_MODE" : 'test' } } } }`,
      'sets AUTH_MODE to test',
    ],
    [
      'a default test identity',
      `{ "vars": { "TEST_IDENTITY": "test|someone" } }`,
      'sets a default TEST_IDENTITY',
    ],
    [
      'the local environment, under which a test mode set elsewhere would be accepted',
      `{ "vars": { "APP_ENV": "local" } }`,
      'sets APP_ENV to local',
    ],
  ])('rejects %s', (_case, configuration, message) => {
    expect(violationsFor('wrangler.jsonc', configuration)).toEqual([
      { path: 'wrangler.jsonc', message },
    ]);
  });

  it.each([
    ['wrangler.json', `{ "vars": { "AUTH_MODE": "test" } }`],
    ['wrangler.toml', `[vars]\nAUTH_MODE = "test"\n`],
  ])('checks %s as well', (path, configuration) => {
    expect(violationsFor(path, configuration)).toEqual([
      { path, message: 'sets AUTH_MODE to test' },
    ]);
  });
});
