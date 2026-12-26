// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { cleanWorkflowEnv, COMPLETE_PR_BODY, useTempGitRepos } from './test-git-repo.ts';

const CLI = fileURLToPath(new URL('./pr-gate-cli.ts', import.meta.url));

function runCli(args: string[], cwd: string, envOverrides?: Record<string, string | undefined>) {
  const run = spawnSync('node', [CLI, ...args], {
    cwd,
    encoding: 'utf8',
    env: cleanWorkflowEnv(envOverrides),
  });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

describe('the agent-agnostic PR gate CLI', () => {
  const makeRepo = useTempGitRepos();

  it('exits 0 for a valid code PR, docs-only PR, and screen PR with untracked .png screenshots', () => {
    const repo = makeRepo();

    // Docs-only PR
    repo.git(['checkout', '-b', 'docs/guide']);
    repo.write('docs/guide.md', '# Guide\n');
    repo.commitAll('docs: add guide');
    const docsBody = join(repo.root, 'docs-body.md');
    writeFileSync(docsBody, '## Summary\nDocs update.\n');
    expect(runCli(['--body-file', docsBody], repo.workDir).status).toBe(0);

    // Code PR
    repo.write('src/worker/app.ts', 'export const ready = true;\n');
    repo.commitAll('feat: worker update');
    const codeBody = join(repo.root, 'code-body.md');
    writeFileSync(codeBody, COMPLETE_PR_BODY);
    expect(runCli(['--body-file', codeBody], repo.workDir).status).toBe(0);

    // Screen PR with untracked screenshot
    repo.write('src/client/screen.tsx', 'export const Screen = () => null;\n');
    repo.commitAll('feat: screen update');
    const shot = join(repo.root, 'screen-desktop.png');
    writeFileSync(shot, 'png');
    const uiBody = join(repo.root, 'ui-body.md');
    writeFileSync(
      uiBody,
      `${COMPLETE_PR_BODY}\n## Evidence\n### UI\nimpeccable critique: passed. playwright-cli: ${shot}\n`,
    );
    expect(runCli(['--body-file', uiBody], repo.workDir).status).toBe(0);
  });

  it('exits non-zero and cites AGENTS.md / docs/agent-workflow.md (never CLAUDE.md) on missing args or unknown flags', () => {
    const repo = makeRepo();

    const missingBody = runCli([], repo.workDir);
    expect(missingBody.status).not.toBe(0);
    expect(missingBody.stderr).toMatch(/--body-file/);
    expect(missingBody.stderr).toContain('AGENTS.md');
    expect(missingBody.stderr).toContain('docs/agent-workflow.md');
    expect(missingBody.stderr).not.toContain('CLAUDE.md');

    const unknownFlag = runCli(['--body-file', 'body.md', '--bogus'], repo.workDir);
    expect(unknownFlag.status).not.toBe(0);
    expect(unknownFlag.stderr).toMatch(/unknown/i);
    expect(unknownFlag.stderr).not.toContain('CLAUDE.md');

    const emptyCwd = runCli(['--body-file', 'body.md', '--cwd='], repo.workDir);
    expect(emptyCwd.status).not.toBe(0);
    expect(emptyCwd.stderr).toMatch(/--cwd/);
  });

  it('refuses a PR targeting 9GotStory/care-map via --repo or git origin', () => {
    const repo = makeRepo();
    repo.git(['checkout', '-b', 'docs/x']);
    repo.write('docs/x.md', '# x\n');
    repo.commitAll('docs: x');
    const body = join(repo.root, 'body.md');
    writeFileSync(body, COMPLETE_PR_BODY);

    const viaFlag = runCli(['--body-file', body, '--repo', '9GotStory/care-map'], repo.workDir);
    expect(viaFlag.status).not.toBe(0);
    expect(viaFlag.stderr).toMatch(/9GotStory\/care-map-platform/);
    expect(viaFlag.stderr).not.toContain('CLAUDE.md');

    const wrongOrigin = makeRepo({ remoteUrl: 'https://github.com/9GotStory/care-map.git' });
    wrongOrigin.git(['checkout', '-b', 'docs/x']);
    wrongOrigin.write('docs/x.md', '# x\n');
    wrongOrigin.commitAll('docs: x');
    const wrongBody = join(wrongOrigin.root, 'body.md');
    writeFileSync(wrongBody, COMPLETE_PR_BODY);

    const viaOrigin = runCli(['--body-file', wrongBody], wrongOrigin.workDir);
    expect(viaOrigin.status).not.toBe(0);
    expect(viaOrigin.stderr).toMatch(/9GotStory\/care-map-platform/);
  });

  it('refuses tracked .png screenshots on screen changes, including commits on --head while another branch is checked out', () => {
    const repo = makeRepo();
    repo.git(['checkout', '-b', 'feat/ui']);
    repo.write('src/client/view.tsx', 'export const View = () => null;\n');
    const trackedShot = repo.write('evidence.png', 'png');
    repo.commitAll('feat: tracked screenshot');
    const body = join(repo.root, 'body.md');
    writeFileSync(
      body,
      `${COMPLETE_PR_BODY}\n## Evidence\n### UI\nimpeccable critique: ok. playwright-cli: ${trackedShot}\n`,
    );

    const onBranch = runCli(['--body-file', body], repo.workDir);
    expect(onBranch.status).not.toBe(0);
    expect(onBranch.stderr).toMatch(/tracked in git/i);

    // Switch back to main and recreate the same file untracked on disk:
    // checking --head feat/ui must still reject it because it is committed on feat/ui.
    repo.git(['checkout', 'main']);
    repo.write('evidence.png', 'png');
    const crossBranch = runCli(['--body-file', body, '--head', 'feat/ui'], repo.workDir);
    expect(crossBranch.status).not.toBe(0);
    expect(crossBranch.stderr).toMatch(/tracked in git/i);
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
    );
    expect(refused.status).not.toBe(0);
    expect(refused.stderr).toMatch(/## Review/);

    const completeBody = join(repo.root, 'complete.md');
    writeFileSync(completeBody, COMPLETE_PR_BODY);
    const allowed = runCli(
      ['--body-file', completeBody, '--base', 'release', '--head', 'feat/release-fix'],
      repo.workDir,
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
    writeFileSync(body, COMPLETE_PR_BODY);

    const unreachable = runCli(['--body-file', body], repo.workDir);
    expect(unreachable.status).not.toBe(0);
    expect(unreachable.stderr).toMatch(/baseline diff/i);

    const noOrigin = runCli(['--body-file', body], repo.root);
    expect(noOrigin.status).not.toBe(0);
    expect(noOrigin.stderr).toMatch(/target repository/i);

    // Passing --repo 9GotStory/care-map-platform inside a repo whose origin is another repo
    // must still fail closed rather than diffing against the wrong remote baseline.
    const wrongOrigin = makeRepo({ remoteUrl: 'https://github.com/9GotStory/care-map.git' });
    wrongOrigin.git(['checkout', '-b', 'docs/x']);
    wrongOrigin.write('docs/x.md', '# x\n');
    wrongOrigin.commitAll('docs: x');
    const wrongBody = join(wrongOrigin.root, 'body.md');
    writeFileSync(wrongBody, COMPLETE_PR_BODY);
    const mismatchedOrigin = runCli(
      ['--body-file', wrongBody, '--repo', '9GotStory/care-map-platform'],
      wrongOrigin.workDir,
    );
    expect(mismatchedOrigin.status).not.toBe(0);
    expect(mismatchedOrigin.stderr).toMatch(/baseline diff/i);
  });
});
