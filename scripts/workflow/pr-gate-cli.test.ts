import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { createTempGitRepo, type TempGitRepo } from './test-git-repo.ts';

const CLI = fileURLToPath(new URL('./pr-gate-cli.ts', import.meta.url));

const COMPLETE_BODY = [
  '## Summary',
  'Change summary.',
  '## Review',
  '### Standards',
  'No findings.',
  '### Spec',
  '- Checked all criteria [fixed]',
  '## Merge Danger',
  'Low.',
].join('\n');

function runCli(args: string[], cwd: string, envOverrides?: Record<string, string | undefined>) {
  const env: NodeJS.ProcessEnv = { ...process.env, ...envOverrides };
  if (envOverrides && 'GH_REPO' in envOverrides && envOverrides.GH_REPO === undefined) {
    delete env.GH_REPO;
  }
  const run = spawnSync('node', [CLI, ...args], { cwd, encoding: 'utf8', env });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

describe('the agent-agnostic PR gate CLI', () => {
  const repos: TempGitRepo[] = [];

  afterEach(() => {
    while (repos.length > 0) repos.pop()?.cleanup();
  });

  function makeRepo(options?: { remoteUrl?: string; wireInsteadOf?: boolean }) {
    const repo = createTempGitRepo(options);
    repos.push(repo);
    return repo;
  }

  it('exits 0 for a valid code PR, docs-only PR, and screen PR with untracked .png screenshots', () => {
    const repo = makeRepo();

    // Docs-only PR
    repo.git(['checkout', '-b', 'docs/guide']);
    repo.write('docs/guide.md', '# Guide\n');
    repo.commitAll('docs: add guide');
    const docsBody = join(repo.root, 'docs-body.md');
    writeFileSync(docsBody, '## Summary\nDocs update.\n');
    const docsRun = runCli(['--body-file', docsBody], repo.workDir, { GH_REPO: undefined });
    expect(docsRun.status).toBe(0);

    // Code PR
    repo.write('src/worker/app.ts', 'export const ready = true;\n');
    repo.commitAll('feat: worker update');
    const codeBody = join(repo.root, 'code-body.md');
    writeFileSync(codeBody, COMPLETE_BODY);
    const codeRun = runCli(['--body-file', codeBody], repo.workDir, { GH_REPO: undefined });
    expect(codeRun.status).toBe(0);

    // Screen PR with untracked screenshot
    repo.write('src/client/screen.tsx', 'export const Screen = () => null;\n');
    repo.commitAll('feat: screen update');
    const shot = join(repo.root, 'screen-desktop.png');
    writeFileSync(shot, 'png');
    const uiBody = join(repo.root, 'ui-body.md');
    writeFileSync(
      uiBody,
      `${COMPLETE_BODY}\n## Evidence\n### UI\nimpeccable critique: passed. playwright-cli: ${shot}\n`,
    );
    const uiRun = runCli(['--body-file', uiBody], repo.workDir, { GH_REPO: undefined });
    expect(uiRun.status).toBe(0);
  });

  it('exits non-zero and cites AGENTS.md / docs/agent-workflow.md (never CLAUDE.md) on missing args or unknown flags', () => {
    const repo = makeRepo();

    const missingBody = runCli([], repo.workDir, { GH_REPO: undefined });
    expect(missingBody.status).not.toBe(0);
    expect(missingBody.stderr).toMatch(/--body-file/);
    expect(missingBody.stderr).toContain('AGENTS.md');
    expect(missingBody.stderr).toContain('docs/agent-workflow.md');
    expect(missingBody.stderr).not.toContain('CLAUDE.md');

    const unknownFlag = runCli(['--body-file', 'body.md', '--bogus'], repo.workDir, {
      GH_REPO: undefined,
    });
    expect(unknownFlag.status).not.toBe(0);
    expect(unknownFlag.stderr).toMatch(/unknown/i);
    expect(unknownFlag.stderr).not.toContain('CLAUDE.md');
  });

  it('refuses a PR targeting 9GotStory/care-map via --repo or git origin', () => {
    const repo = makeRepo();
    repo.git(['checkout', '-b', 'docs/x']);
    repo.write('docs/x.md', '# x\n');
    repo.commitAll('docs: x');
    const body = join(repo.root, 'body.md');
    writeFileSync(body, COMPLETE_BODY);

    const viaFlag = runCli(['--body-file', body, '--repo', '9GotStory/care-map'], repo.workDir, {
      GH_REPO: undefined,
    });
    expect(viaFlag.status).not.toBe(0);
    expect(viaFlag.stderr).toMatch(/9GotStory\/care-map-platform/);
    expect(viaFlag.stderr).not.toContain('CLAUDE.md');

    const wrongOrigin = makeRepo({ remoteUrl: 'https://github.com/9GotStory/care-map.git' });
    wrongOrigin.git(['checkout', '-b', 'docs/x']);
    wrongOrigin.write('docs/x.md', '# x\n');
    wrongOrigin.commitAll('docs: x');
    const wrongBody = join(wrongOrigin.root, 'body.md');
    writeFileSync(wrongBody, COMPLETE_BODY);

    const viaOrigin = runCli(['--body-file', wrongBody], wrongOrigin.workDir, {
      GH_REPO: undefined,
    });
    expect(viaOrigin.status).not.toBe(0);
    expect(viaOrigin.stderr).toMatch(/9GotStory\/care-map-platform/);
  });

  it('refuses tracked .png screenshots on screen changes', () => {
    const repo = makeRepo();
    repo.git(['checkout', '-b', 'feat/ui']);
    repo.write('src/client/view.tsx', 'export const View = () => null;\n');
    const trackedShot = repo.write('evidence.png', 'png');
    repo.commitAll('feat: tracked screenshot');
    const body = join(repo.root, 'body.md');
    writeFileSync(
      body,
      `${COMPLETE_BODY}\n## Evidence\n### UI\nimpeccable critique: ok. playwright-cli: ${trackedShot}\n`,
    );

    const run = runCli(['--body-file', body], repo.workDir, { GH_REPO: undefined });
    expect(run.status).not.toBe(0);
    expect(run.stderr).toMatch(/tracked in git/i);
  });

  it('fetches the latest remote baseline even when local origin/main is stale, and honors --base and --head', () => {
    const repo = makeRepo();

    // Create a `release` base branch on origin and a separate feature branch `feat/release-fix`.
    repo.git(['checkout', '-b', 'release']);
    repo.write('docs/release.md', '# release\n');
    repo.commitAll('docs: release branch');
    repo.git(['push', '-u', 'origin', 'release']);

    repo.git(['checkout', '-b', 'feat/release-fix']);
    repo.write('src/worker/release.ts', 'export const v = 1;\n');
    repo.commitAll('feat: release worker fix');

    // Switch back to main so HEAD !== feat/release-fix.
    repo.git(['checkout', 'main']);

    // Simulate another contributor pushing a new commit directly to origin/release
    // from a second clone so local `origin/release` is stale.
    const secondClone = join(repo.root, 'second');
    mkdirSync(secondClone, { recursive: true });
    repo.git(['clone', repo.bareDir, secondClone], repo.root);
    repo.git(['checkout', 'release'], secondClone);
    writeFileSync(join(secondClone, 'docs/upstream.md'), '# upstream\n');
    repo.commitAll('docs: upstream update on release', secondClone);
    repo.git(['push', 'origin', 'release'], secondClone);

    const docsOnlyBody = join(repo.root, 'docs-only.md');
    writeFileSync(docsOnlyBody, '## Summary\nMissing review.\n');
    const refused = runCli(
      ['--body-file', docsOnlyBody, '--base', 'release', '--head', 'feat/release-fix'],
      repo.workDir,
      { GH_REPO: undefined },
    );
    expect(refused.status).not.toBe(0);
    expect(refused.stderr).toMatch(/## Review/);

    const completeBody = join(repo.root, 'complete.md');
    writeFileSync(completeBody, COMPLETE_BODY);
    const allowed = runCli(
      ['--body-file', completeBody, '--base', 'release', '--head', 'feat/release-fix'],
      repo.workDir,
      { GH_REPO: undefined },
    );
    expect(allowed.status).toBe(0);
  });

  it('fails closed when the remote baseline cannot be fetched or target repo cannot be determined', () => {
    const repo = makeRepo({ wireInsteadOf: false });
    repo.git([
      'config',
      '--local',
      `url.${join(repo.root, 'missing.git')}.insteadOf`,
      'https://github.com/9GotStory/care-map-platform.git',
    ]);
    repo.git(['checkout', '-b', 'feat/offline']);
    repo.write('docs/x.md', '# x\n');
    repo.commitAll('docs: x');
    const body = join(repo.root, 'body.md');
    writeFileSync(body, COMPLETE_BODY);

    const unreachable = runCli(['--body-file', body], repo.workDir, { GH_REPO: undefined });
    expect(unreachable.status).not.toBe(0);
    expect(unreachable.stderr).toMatch(/baseline diff/i);

    const noOrigin = runCli(['--body-file', body], repo.root, { GH_REPO: undefined });
    expect(noOrigin.status).not.toBe(0);
    expect(noOrigin.stderr).toMatch(/target repository/i);
  });
});
