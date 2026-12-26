// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { reviewPrCommand, validatePrSubmission, type GateEnvironment } from './pr-gate.ts';

const CWD = '/repo';

/** A repository whose branch changed these files, holding these body files. */
function environment(
  files: Record<string, string> = {},
  changed:
    | string[]
    | undefined
    | ((cwd: string, refs: { base: string; head: string }) => string[] | undefined) = [
    'src/worker/app.ts',
  ],
  options: {
    targetRepo?: string | undefined;
    isTracked?: (cwd: string, path: string, head: string) => boolean | undefined;
  } = {},
): GateEnvironment {
  const targetRepo = 'targetRepo' in options ? options.targetRepo : '9GotStory/care-map-platform';
  const isTracked = options.isTracked ?? (() => false);
  return {
    readFile: (path) => files[path],
    exists: (path) => path in files,
    changedFiles: typeof changed === 'function' ? changed : () => changed,
    targetRepo: () => targetRepo,
    isTracked,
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
  'impeccable critique: no findings. playwright-cli at 1280 and 390: /shots/accounts-desktop.png, /shots/accounts-mobile.png',
].join('\n');

const SHOTS = { '/shots/accounts-desktop.png': '', '/shots/accounts-mobile.png': '' };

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
    expect(review(command)?.reason).toMatch(/--body-file/);
  });

  it('asks for the code-review reports when the body has no Review section', () => {
    const env = environment({ '/repo/body.md': '## Summary\nx\n' });
    expect(review('gh pr create --body-file body.md', env)?.reason).toMatch(/## Review/);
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
    expect(review('gh pr create --body-file body.md', env)?.reason).toMatch(expected);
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

  it('fails closed when the remote baseline diff cannot be determined, even with a complete body', () => {
    const env = environment(
      { '/repo/body.md': `${COMPLETE}\n${UI_CHECK}`, ...SHOTS },
      () => undefined,
    );
    expect(review('gh pr create --body-file body.md', env)?.reason).toMatch(/baseline diff/i);
  });

  it('fails closed when the diff between base and head is empty', () => {
    const env = environment({ '/repo/body.md': '## Summary\nx\n' }, []);
    expect(review('gh pr create --body-file body.md', env)?.reason).toMatch(/no changed files/i);
  });

  it('forwards explicit --base and --head flags to the remote baseline diff check', () => {
    const seen: { base: string; head: string }[] = [];
    const env = environment({ '/repo/body.md': COMPLETE }, (_cwd, refs) => {
      seen.push(refs);
      return ['src/worker/app.ts'];
    });
    expect(review('gh pr create --base release --head feat/guard -F body.md', env)).toBeUndefined();
    expect(review('gh pr create -Bmain -Hfeat/x -F body.md', env)).toBeUndefined();
    expect(review('gh pr create -F body.md', env)).toBeUndefined();
    expect(seen).toEqual([
      { base: 'release', head: 'feat/guard' },
      { base: 'main', head: 'feat/x' },
      { base: 'main', head: 'HEAD' },
    ]);
  });

  it.each([
    'gh pr create -F body.md --base',
    'gh pr create -F body.md --base=',
    'gh pr create -F body.md --head',
    'gh pr create -F body.md --head=',
  ])('fails closed when base or head flag has no value: %s', (command) => {
    const env = environment({ '/repo/body.md': COMPLETE });
    expect(review(command, env)?.reason).toMatch(/base|head/i);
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
      expect(review('gh pr create --body-file body.md', env)?.reason).toMatch(/### UI/);
    }
  });

  it('lets a screen change through with its UI check under Evidence', () => {
    const env = environment({ '/repo/body.md': `${COMPLETE}\n${UI_CHECK}`, ...SHOTS }, [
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

  it.each([
    'git commit -m "gh pr create later"',
    'rg "gh pr create" scripts',
    "echo 'gh pr new'",
    'gh pr comment 5 --body "run gh pr create next"',
    'git status # gh pr create later',
    "git commit -F - <<'EOF'\ndocs: explain gh pr create --body x\nEOF",
  ])('ignores a pull request mentioned only as text: %s', (command) => {
    expect(review(command)).toBeUndefined();
  });

  it('reads a command written across lines with backslash continuations', () => {
    const env = environment({ '/repo/body.md': COMPLETE });
    expect(review('gh pr create --title x \\\n  --body-file body.md', env)).toBeUndefined();
    expect(review('gh pr create --body-file body.md \\\n  -b other', env)).toBeDefined();
  });

  it.each([
    'gh -R o/r pr create --title x',
    'gh --repo o/r pr create --title x',
    'gh --repo=o/r pr create --title x',
    'gh pr --repo o/r create --title x',
    'GH_REPO=o/r gh pr create --title x',
  ])('recognises a pull request opened with repository flags: %s', (command) => {
    expect(review(command)?.reason).toMatch(/--body-file/);
  });

  it('checks the body file gh will use, the last one given', () => {
    const env = environment({ '/repo/body.md': COMPLETE, '/repo/bad.md': '## Summary\nx\n' });
    expect(review('gh pr create -F body.md --body-file bad.md', env)?.reason).toMatch(/## Review/);
  });

  it.each([
    "cat > body.md <<'EOF'\n## Summary\nEOF\ngh pr create -F body.md",
    'printf x >>body.md && gh pr create -F body.md',
    'echo x | tee -a body.md && gh pr create -F body.md',
  ])('asks for the body file to be written before the command that opens the PR: %s', (command) => {
    // The file on disk is the stale one the hook would read before the command runs.
    const env = environment({ '/repo/body.md': COMPLETE });
    expect(review(command, env)?.reason).toMatch(/separate command/);
  });

  it('refuses a pull request opened through gh api with --input', () => {
    expect(review('gh api repos/o/r/pulls --input pr.json')).toBeDefined();
  });

  it.each([
    'gh api repos/o/r/pulls/5/comments -f body=x',
    'gh api --method GET repos/o/r/pulls -f state=open',
    'gh api repos/o/r/pulls',
  ])('lets other gh api calls through: %s', (command) => {
    expect(review(command)).toBeUndefined();
  });

  // Characterization: behaviour written in earlier slices, pinned here.
  it('refuses a body file it cannot read', () => {
    expect(review('gh pr create -F missing.md')?.reason).toMatch(
      /cannot read .*\/repo\/missing\.md/,
    );
  });

  it.each(['gh pr create --fill-first', 'gh pr create -w', 'gh pr create -F body.md -bx'])(
    'refuses another way of giving the body: %s',
    (command) => {
      expect(review(command, environment({ '/repo/body.md': COMPLETE }))?.reason).toMatch(
        /only with --body-file/,
      );
    },
  );

  it('lets short help through, and follows cd ~ to the home directory', () => {
    expect(review('gh pr create -h')).toBeUndefined();
    const home = process.env.HOME ?? '~';
    const env = environment({ [`${home}/body.md`]: COMPLETE });
    expect(review('cd ~ && gh pr create -F body.md', env)).toBeUndefined();
  });

  it('accepts only the two outcomes the workflow names, fixed or follow-up', () => {
    const env = environment({ '/repo/body.md': COMPLETE.replace('[fixed]', '[no change]') });
    expect(review('gh pr create -F body.md', env)?.reason).toMatch(/\[fixed\], \[follow-up\]$/m);
  });

  it('counts files the screens load from public/ as a screen change', () => {
    const env = environment({ '/repo/body.md': COMPLETE }, ['public/fonts/sarabun.woff2']);
    expect(review('gh pr create -F body.md', env)?.reason).toMatch(/### UI/);
  });

  it('refuses a UI check whose screenshots are not on disk', () => {
    const env = environment({ '/repo/body.md': `${COMPLETE}\n${UI_CHECK}` }, [
      'src/client/app.tsx',
    ]);
    expect(review('gh pr create -F body.md', env)?.reason).toMatch(
      /\/shots\/accounts-desktop\.png/,
    );
  });

  it('refuses a UI check whose screenshots are tracked or committed in git', () => {
    const env = environment(
      { '/repo/body.md': `${COMPLETE}\n${UI_CHECK}`, ...SHOTS },
      ['src/client/app.tsx'],
      { isTracked: (_cwd, path) => path === '/shots/accounts-desktop.png' },
    );
    expect(review('gh pr create -F body.md', env)?.reason).toMatch(
      /tracked.*\/shots\/accounts-desktop\.png|\/shots\/accounts-desktop\.png.*tracked/i,
    );
  });

  it('fails closed when git tracking status of UI screenshots cannot be determined', () => {
    const env = environment(
      { '/repo/body.md': `${COMPLETE}\n${UI_CHECK}`, ...SHOTS },
      ['src/client/app.tsx'],
      { isTracked: () => undefined },
    );
    expect(review('gh pr create -F body.md', env)?.reason).toMatch(/tracked|git status/i);
  });

  it('passes the PR head ref to the screenshot tracking check', () => {
    const heads: string[] = [];
    const env = environment(
      { '/repo/body.md': `${COMPLETE}\n${UI_CHECK}`, ...SHOTS },
      ['src/client/app.tsx'],
      {
        isTracked: (_cwd, _path, head) => {
          heads.push(head);
          return false;
        },
      },
    );
    expect(review('gh pr create --head feat/ui -F body.md', env)).toBeUndefined();
    expect(heads).toEqual(['feat/ui', 'feat/ui']);
  });

  it('reads a tilde-fenced code block in a report as text', () => {
    const body = COMPLETE.replace('### Spec', '~~~sh\n# not a heading\n~~~\n### Spec');
    expect(
      review('gh pr create -F body.md', environment({ '/repo/body.md': body })),
    ).toBeUndefined();
  });

  it('cites AGENTS.md and docs/agent-workflow.md in denial reasons, never CLAUDE.md', () => {
    const reason = review('gh pr create --title x')?.reason ?? '';
    expect(reason).toContain('AGENTS.md');
    expect(reason).toContain('docs/agent-workflow.md');
    expect(reason).not.toContain('CLAUDE.md');
  });

  it.each([
    'gh pr create -R 9GotStory/care-map -F body.md',
    'gh -R 9GotStory/care-map pr create -F body.md',
    'gh pr create --repo 9GotStory/care-map -F body.md',
    'gh pr create --repo=https://github.com/9GotStory/care-map.git -F body.md',
    'GH_REPO=9GotStory/care-map gh pr create -F body.md',
    'export GH_REPO=9GotStory/care-map && gh pr create -F body.md',
    "GH_REPO=9GotStory/care-map bash -c 'gh pr create -F body.md'",
    "export GH_REPO=9GotStory/care-map && bash -c 'gh pr create -F body.md'",
  ])('refuses a PR targeting another repository via flag or env: %s', (command) => {
    const env = environment({ '/repo/body.md': COMPLETE });
    expect(review(command, env)?.reason).toMatch(/9GotStory\/care-map-platform/);
  });

  it('refuses a PR when git origin resolves to a non-platform repository', () => {
    const env = environment({ '/repo/body.md': COMPLETE }, ['docs/a.md'], {
      targetRepo: '9GotStory/care-map',
    });
    expect(review('gh pr create -F body.md', env)?.reason).toMatch(/9GotStory\/care-map-platform/);
  });

  it('fails closed when the target repository cannot be determined', () => {
    const env = environment({ '/repo/body.md': COMPLETE }, ['docs/a.md'], {
      targetRepo: undefined,
    });
    expect(review('gh pr create -F body.md', env)?.reason).toMatch(/target repository/i);
  });

  it.each([
    'gh pr create -R 9GotStory/care-map-platform -F body.md',
    'gh pr create --repo=https://github.com/9gotstory/care-map-platform.git -F body.md',
    'GH_REPO=git@github.com:9GotStory/care-map-platform.git gh pr create -F body.md',
  ])('allows a PR explicitly targeting 9GotStory/care-map-platform: %s', (command) => {
    const env = environment({ '/repo/body.md': COMPLETE }, ['src/worker/app.ts'], {
      targetRepo: undefined,
    });
    expect(review(command, env)).toBeUndefined();
  });

  describe('shared validatePrSubmission entry point', () => {
    it('validates body, target repository, and remote baseline diff without shell parsing', () => {
      const env = environment({ '/repo/body.md': `${COMPLETE}\n${UI_CHECK}`, ...SHOTS }, [
        'src/client/app.tsx',
      ]);
      expect(
        validatePrSubmission(
          {
            bodyFile: 'body.md',
            cwd: CWD,
            repo: '9GotStory/care-map-platform',
            base: 'main',
            head: 'HEAD',
          },
          env,
        ),
      ).toBeUndefined();

      expect(
        validatePrSubmission({ bodyFile: 'body.md', cwd: CWD, repo: '9GotStory/care-map' }, env)
          ?.reason,
      ).toMatch(/9GotStory\/care-map-platform/);

      expect(
        validatePrSubmission({ bodyFile: 'body.md', cwd: CWD, base: '   ' }, env)?.reason,
      ).toMatch(/base/i);

      expect(
        validatePrSubmission({ bodyFile: 'body.md', cwd: CWD, head: '' }, env)?.reason,
      ).toMatch(/head/i);
    });
  });
});
