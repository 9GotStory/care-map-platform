// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { cleanWorkflowEnv, COMPLETE_PR_BODY, useTempGitRepos } from './test-git-repo.ts';

const HOOK = fileURLToPath(new URL('./pr-gate-hook.ts', import.meta.url));

/** Runs the hook as Claude Code does: JSON on stdin, a decision on stdout. */
function runHook(stdin: string, envOverrides?: Record<string, string | undefined>) {
  const run = spawnSync('node', [HOOK], {
    input: stdin,
    encoding: 'utf8',
    env: cleanWorkflowEnv(envOverrides),
  });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

function hookPayload(command: string, cwd: string) {
  return JSON.stringify({
    tool_name: 'Bash',
    tool_input: { command },
    cwd,
  });
}

function denialReason(stdout: string): string {
  const parsed = JSON.parse(stdout) as {
    hookSpecificOutput: {
      hookEventName: string;
      permissionDecision: string;
      permissionDecisionReason: string;
    };
  };
  expect(parsed.hookSpecificOutput.hookEventName).toBe('PreToolUse');
  expect(parsed.hookSpecificOutput.permissionDecision).toBe('deny');
  return parsed.hookSpecificOutput.permissionDecisionReason;
}

describe('the PR gate hook', () => {
  const makeRepo = useTempGitRepos();

  it('denies through the PreToolUse contract, exiting 0 and citing AGENTS.md / docs/agent-workflow.md', () => {
    const { status, stdout } = runHook(hookPayload('gh pr create --title x', '/'));

    expect(status).toBe(0);
    const reason = denialReason(stdout);
    expect(reason).toMatch(/--body-file/);
    expect(reason).toContain('AGENTS.md');
    expect(reason).toContain('docs/agent-workflow.md');
    expect(reason).not.toContain('CLAUDE.md');
  });

  it('fails closed on unreadable input that opens a pull request, and stays out of the way otherwise', () => {
    const bad = runHook('{ "command": "gh pr create');
    expect(bad.status).toBe(0);
    const reason = denialReason(bad.stdout);
    expect(reason).toContain('AGENTS.md');
    expect(reason).not.toContain('CLAUDE.md');

    expect(runHook('not json')).toMatchObject({ status: 0, stdout: '' });
  });

  it('allows a valid code PR targeting 9GotStory/care-map-platform against the remote baseline', () => {
    const repo = makeRepo();
    repo.git(['checkout', '-b', 'feat/guard']);
    repo.write('src/worker/app.ts', 'export const ok = true;\n');
    repo.commitAll('feat: update worker');
    const bodyPath = join(repo.root, 'pr-body.md');
    writeFileSync(bodyPath, COMPLETE_PR_BODY);

    const run = runHook(hookPayload(`gh pr create --body-file ${bodyPath}`, repo.workDir));
    expect(run).toMatchObject({ status: 0, stdout: '' });
  });

  it('refuses a PR targeting 9GotStory/care-map via git origin, -R flag, export GH_REPO, or subshell', () => {
    const wrongOrigin = makeRepo({ remoteUrl: 'https://github.com/9GotStory/care-map.git' });
    wrongOrigin.git(['checkout', '-b', 'docs/note']);
    wrongOrigin.write('docs/note.md', '# note\n');
    wrongOrigin.commitAll('docs: add note');
    const bodyA = join(wrongOrigin.root, 'body.md');
    writeFileSync(bodyA, COMPLETE_PR_BODY);

    const resA = runHook(hookPayload(`gh pr create -F ${bodyA}`, wrongOrigin.workDir));
    expect(resA.status).toBe(0);
    expect(denialReason(resA.stdout)).toMatch(/9GotStory\/care-map-platform/);

    const rightOrigin = makeRepo();
    rightOrigin.git(['checkout', '-b', 'docs/note']);
    rightOrigin.write('docs/note.md', '# note\n');
    rightOrigin.commitAll('docs: add note');
    const bodyB = join(rightOrigin.root, 'body.md');
    writeFileSync(bodyB, COMPLETE_PR_BODY);

    for (const command of [
      `gh pr create -R 9GotStory/care-map -F ${bodyB}`,
      `export GH_REPO=9GotStory/care-map && gh pr create -F ${bodyB}`,
      `GH_REPO=9GotStory/care-map bash -c 'gh pr create -F ${bodyB}'`,
    ]) {
      const res = runHook(hookPayload(command, rightOrigin.workDir));
      expect(res.status).toBe(0);
      expect(denialReason(res.stdout)).toMatch(/9GotStory\/care-map-platform/);
    }
  });

  it('diffs against the latest remote baseline rather than a stale or skewed local main branch', () => {
    const repo = makeRepo();
    repo.git(['checkout', '-b', 'feat/skewed']);
    repo.write('src/worker/app.ts', 'export const code = 1;\n');
    repo.commitAll('feat: code change');
    const codeCommit = repo.git(['rev-parse', 'HEAD']);
    repo.write('docs/note.md', '# doc\n');
    repo.commitAll('docs: follow-up doc');
    // Skew local `main` to `codeCommit` so `git diff main...HEAD` looks docs-only,
    // while the real remote `origin/main` still requires `## Review` for `src/worker/app.ts`.
    repo.git(['branch', '-f', 'main', codeCommit]);

    const docsOnlyBody = join(repo.root, 'body.md');
    writeFileSync(docsOnlyBody, '## Summary\nDocs only.\n');

    const run = runHook(hookPayload(`gh pr create -F ${docsOnlyBody}`, repo.workDir));
    expect(run.status).toBe(0);
    expect(denialReason(run.stdout)).toMatch(/## Review/);
  });

  it('refuses tracked .png screenshots on screen changes and allows untracked local .png files', () => {
    const repo = makeRepo();
    repo.git(['checkout', '-b', 'feat/ui']);
    repo.write('src/client/page.tsx', 'export const Page = () => null;\n');
    const trackedShot = repo.write('tracked-desktop.png', 'png-bytes');
    repo.commitAll('feat: screen change with tracked png');

    const trackedBody = join(repo.root, 'tracked-body.md');
    writeFileSync(
      trackedBody,
      `${COMPLETE_PR_BODY}\n## Evidence\n### UI\nimpeccable critique: clean. playwright-cli: ${trackedShot}\n`,
    );
    const denied = runHook(hookPayload(`gh pr create -F ${trackedBody}`, repo.workDir));
    expect(denied.status).toBe(0);
    expect(denialReason(denied.stdout)).toMatch(/tracked in git/i);

    const untrackedShot = join(repo.root, 'desktop.png');
    writeFileSync(untrackedShot, 'png-bytes');
    const okBody = join(repo.root, 'ok-body.md');
    writeFileSync(
      okBody,
      `${COMPLETE_PR_BODY}\n## Evidence\n### UI\nimpeccable critique: clean. playwright-cli: ${untrackedShot}\n`,
    );
    const allowed = runHook(hookPayload(`gh pr create -F ${okBody}`, repo.workDir));
    expect(allowed).toMatchObject({ status: 0, stdout: '' });
  });

  it('fails closed when the remote baseline cannot be fetched', () => {
    const repo = makeRepo({ wireInsteadOf: false });
    // Point origin at a nonexistent local path so fetch fails offline deterministically.
    repo.git([
      'config',
      '--local',
      `url.${join(repo.root, 'missing-remote.git')}.insteadOf`,
      'https://github.com/9GotStory/care-map-platform.git',
    ]);
    repo.git(['checkout', '-b', 'feat/offline']);
    repo.write('docs/note.md', '# note\n');
    repo.commitAll('docs: note');
    const bodyPath = join(repo.root, 'body.md');
    writeFileSync(bodyPath, COMPLETE_PR_BODY);

    const run = runHook(hookPayload(`gh pr create -F ${bodyPath}`, repo.workDir));
    expect(run.status).toBe(0);
    expect(denialReason(run.stdout)).toMatch(/baseline diff/i);
  });
});
