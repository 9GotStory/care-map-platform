/**
 * Claude Code PreToolUse hook (Bash): runs the PR gate on each command and
 * denies one that opens a pull request without the review the workflow requires.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { hookOutput, readStdin } from './hook-output.ts';
import { reviewPrCommand, type GateEnvironment } from './pr-gate.ts';

const environment: GateEnvironment = {
  readFile: (path) => {
    try {
      return readFileSync(path, 'utf8');
    } catch {
      return undefined;
    }
  },
  changedFiles: (cwd) => {
    try {
      const listed = execFileSync('git', ['diff', '--name-only', 'main...HEAD'], {
        cwd,
        encoding: 'utf8',
      });
      return listed.split('\n').filter(Boolean);
    } catch {
      return undefined;
    }
  },
};

function deny(reason: string): void {
  console.log(
    hookOutput('PreToolUse', { permissionDecision: 'deny', permissionDecisionReason: reason }),
  );
}

const raw = await readStdin();
let input: { command: string; cwd: string } | undefined;
try {
  const payload = JSON.parse(raw) as { tool_input?: { command?: unknown }; cwd?: unknown };
  const command = payload.tool_input?.command;
  if (typeof command === 'string') {
    input = { command, cwd: typeof payload.cwd === 'string' ? payload.cwd : process.cwd() };
  }
} catch {
  input = undefined;
}

if (input) {
  const denial = reviewPrCommand(input, environment);
  if (denial) deny(denial.deny);
} else if (/gh\s+(?:pr\s+(?:create|new)|api)\b/.test(raw)) {
  // Unreadable input that may open a pull request is held, never waved through.
  deny('Workflow gate (CLAUDE.md): the hook could not read this command, so it cannot check it.');
}
