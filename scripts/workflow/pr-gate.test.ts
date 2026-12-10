import { describe, expect, it } from 'vitest';
import { reviewPrCommand, type GateEnvironment } from './pr-gate.ts';

const CWD = '/repo';

/** A repository whose branch changed these files, holding these body files. */
function environment(
  files: Record<string, string> = {},
  changed: string[] | undefined = ['src/worker/app.ts'],
): GateEnvironment {
  return {
    readFile: (path) => files[path],
    changedFiles: () => changed,
  };
}

const COMPLETE = [
  '## Summary',
  'x',
  '## Review',
  '### Standards',
  '- Duplicated Code in the gate [fixed]',
  '### Spec',
  '- No screenshot check [follow-up]',
  '## Merge Danger',
  'x',
].join('\n');

const UI_CHECK = [
  '## Evidence',
  '### UI',
  'impeccable critique: no findings. playwright-cli at 1280 and 390: accounts-desktop.png, accounts-mobile.png',
].join('\n');

const review = (command: string, env = environment()) =>
  reviewPrCommand({ command, cwd: CWD }, env);

describe('the PR gate', () => {
  it('lets every command that opens no pull request through', () => {
    expect(review('git status && pnpm verify')).toBeUndefined();
  });

  it.each([
    'gh pr create --title x',
    'git push&&gh pr create --title x',
    "bash -c 'gh pr create --title x'",
    '/usr/bin/gh pr create --title x',
    'gh pr new --title x',
  ])('asks for a body file when a pull request is opened: %s', (command) => {
    expect(review(command)?.deny).toMatch(/--body-file/);
  });

  it('asks for the code-review reports when the body has no Review section', () => {
    const env = environment({ '/repo/body.md': '## Summary\nx\n' });
    expect(review('gh pr create --body-file body.md', env)?.deny).toMatch(/## Review/);
  });

  it.each([
    ['a missing Spec report', COMPLETE.replace('### Spec', '### Notes'), /### Spec/],
    [
      'a report that is only a heading',
      COMPLETE.replace('- No screenshot check [follow-up]', '#### n'),
      /### Spec/,
    ],
    ['a finding with no outcome', COMPLETE.replace(' [fixed]', ''), /### Standards/],
  ])('refuses %s', (_case, body, expected) => {
    const env = environment({ '/repo/body.md': body });
    expect(review('gh pr create --body-file body.md', env)?.deny).toMatch(expected);
  });

  it('lets a PR through once every finding states what became of it', () => {
    const body = COMPLETE.replace('- Duplicated Code in the gate [fixed]', 'No findings.');
    const env = environment({ '/repo/body.md': body });
    expect(review('gh pr create --body-file body.md', env)).toBeUndefined();
  });

  it('asks no review of a PR that changes documents only', () => {
    const env = environment({ '/repo/body.md': '## Summary\nx\n' }, [
      'docs/adr/0039-x.md',
      'GLOSSARY.md',
    ]);
    expect(review('gh pr create --body-file body.md', env)).toBeUndefined();
  });

  it('asks for the review when it cannot tell what the branch changes', () => {
    const env = environment({ '/repo/body.md': '## Summary\nx\n' }, undefined);
    expect(review('gh pr create --body-file body.md', env)?.deny).toMatch(/## Review/);
  });

  it.each([
    ['no UI check', COMPLETE],
    ['a UI check outside Evidence', `${COMPLETE}\n${UI_CHECK.replace('## Evidence', '## Notes')}`],
    ['a UI check with no screenshot', `${COMPLETE}\n${UI_CHECK.replace(/[\w-]+\.png/g, 'shot')}`],
    [
      'a UI check with no impeccable critique',
      `${COMPLETE}\n${UI_CHECK.replace('impeccable', 'design')}`,
    ],
  ])('refuses a screen change with %s', (_case, body) => {
    for (const changed of [['src/client/app.tsx'], ['index.html']]) {
      const env = environment({ '/repo/body.md': body }, changed);
      expect(review('gh pr create --body-file body.md', env)?.deny).toMatch(/### UI/);
    }
  });

  it('lets a screen change through with its UI check under Evidence', () => {
    const env = environment({ '/repo/body.md': `${COMPLETE}\n${UI_CHECK}` }, [
      'src/client/app.tsx',
    ]);
    expect(review('gh pr create --body-file body.md', env)).toBeUndefined();
  });

  it.each([
    'gh pr create -F body.md --fill',
    'gh pr create -F body.md -b other',
    'gh pr create -F body.md --body=other',
    'gh pr create -F body.md --web',
    'gh pr create -F body.md && gh pr create -b x',
    'gh api repos/o/r/pulls -X POST -f title=x',
    'gh api --method POST repos/o/r/pulls -f title=x',
  ])('refuses a pull request opened past the body file: %s', (command) => {
    const env = environment({ '/repo/body.md': COMPLETE });
    expect(review(command, env)).toBeDefined();
  });

  it.each([
    ['help', 'gh pr create --help', {}],
    ['an attached -F path', 'gh pr create -F/repo/body.md', { '/repo/body.md': COMPLETE }],
    ['a trailing semicolon', 'gh pr create -F body.md; echo done', { '/repo/body.md': COMPLETE }],
    ['a cd before it', 'cd sub && gh pr create -F body.md', { '/repo/sub/body.md': COMPLETE }],
    [
      'a comment line inside a report code block',
      'gh pr create -F body.md',
      {
        '/repo/body.md': COMPLETE.replace('### Spec', '```sh\n# not a heading\n```\n### Spec'),
      },
    ],
  ])('lets a well-formed command through: %s', (_case, command, files) => {
    expect(review(command, environment(files))).toBeUndefined();
  });
});
