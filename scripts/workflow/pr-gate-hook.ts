/**
 * Claude Code PreToolUse hook (Bash): runs the PR gate on each command and
 * denies one that opens a pull request without the review the workflow requires.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { z } from 'zod';
import { preToolUseDenial, readStdin, readTextFile } from './hook-io.ts';
import { gateReason, MAY_OPEN_PR, reviewPrCommand, type GateEnvironment } from './pr-gate.ts';

const environment: GateEnvironment = {
  readFile: readTextFile,
  exists: existsSync,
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

/** The part of the hook input the gate reads. */
const bashToolInput = z.object({
  tool_input: z.object({ command: z.string() }),
  cwd: z.string().optional(),
});

function parsedInput(raw: string) {
  try {
    return bashToolInput.safeParse(JSON.parse(raw));
  } catch {
    return undefined;
  }
}

const raw = await readStdin();
const input = parsedInput(raw);
if (input?.success) {
  const { tool_input, cwd = process.cwd() } = input.data;
  const denial = reviewPrCommand({ command: tool_input.command, cwd }, environment);
  if (denial) console.log(preToolUseDenial(denial.reason));
} else if (MAY_OPEN_PR.test(raw)) {
  // Unreadable input that may open a pull request is held, never waved through.
  console.log(
    preToolUseDenial(gateReason('the hook could not read this command, so it cannot check it.')),
  );
}
