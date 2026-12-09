import { describe, expect, it } from 'vitest';
import { verifyArchitecture } from '../harness.ts';
import { noInlineSuppression } from './dec-011.ts';

function violationsFor(path: string, source: string) {
  return verifyArchitecture({
    project: { [path]: source },
    rules: [noInlineSuppression],
    exceptions: [],
    today: '2026-12-09',
  }).violations.map(({ path, message }) => ({ path, message }));
}

describe('DEC-011: no inline suppression of an architecture rule', () => {
  it.each([
    [
      'a line suppression',
      "// eslint-disable-next-line no-restricted-imports\nimport x from 'y';\n",
    ],
    ['a block suppression', '/* eslint-disable no-restricted-imports */\n'],
    ['a suppression of every rule', '/* eslint-disable */\n'],
    [
      'a suppression listed among others',
      '// eslint-disable-line react-refresh/only-export-components, no-restricted-imports\n',
    ],
  ])('catches %s', (_label, source) => {
    expect(violationsFor('src/client/a.tsx', source)).toEqual([
      { path: 'src/client/a.tsx', message: 'suppresses an architecture rule inline' },
    ]);
  });

  it('allows a targeted suppression of a rule that is not an architecture rule', () => {
    const source = '// eslint-disable-next-line react-hooks/exhaustive-deps\nuseEffect(f, []);\n';
    expect(violationsFor('src/client/a.tsx', source)).toEqual([]);
  });

  it('ignores the same words inside a string, as in a test fixture', () => {
    const source = "const fixture = '/* eslint-disable */';\n";
    expect(violationsFor('scripts/architecture/rules/x.test.ts', source)).toEqual([]);
  });

  it('does not apply to the Worker types file that wrangler generates', () => {
    expect(violationsFor('worker-configuration.d.ts', '/* eslint-disable */\n')).toEqual([]);
  });
});
