import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HOOK = fileURLToPath(new URL('./pr-gate-hook.ts', import.meta.url));

/** Runs the hook as Claude Code does: JSON on stdin, a decision on stdout. */
function runHook(stdin: string) {
  const run = spawnSync('node', [HOOK], { input: stdin, encoding: 'utf8' });
  return { status: run.status, stdout: run.stdout };
}

describe('the PR gate hook', () => {
  it('denies through the PreToolUse contract, exiting 0', () => {
    const payload = {
      tool_name: 'Bash',
      tool_input: { command: 'gh pr create --title x' },
      cwd: '/',
    };
    const { status, stdout } = runHook(JSON.stringify(payload));

    expect(status).toBe(0);
    expect(JSON.parse(stdout)).toEqual({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: expect.stringMatching(/--body-file/),
      },
    });
  });

  it('fails closed on unreadable input that opens a pull request, and stays out of the way otherwise', () => {
    expect(
      JSON.parse(runHook('{ "command": "gh pr create').stdout).hookSpecificOutput
        .permissionDecision,
    ).toBe('deny');
    expect(runHook('not json')).toEqual({ status: 0, stdout: '' });
  });
});
