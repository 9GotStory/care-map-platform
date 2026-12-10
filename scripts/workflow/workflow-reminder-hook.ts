/** Claude Code SessionStart hook (matcher: compact): puts the workflow back into context. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hookOutput } from './hook-output.ts';
import { workflowReminder } from './workflow-reminder.ts';

function projectClaudeMd(): string | undefined {
  try {
    return readFileSync(join(process.env.CLAUDE_PROJECT_DIR ?? process.cwd(), 'CLAUDE.md'), 'utf8');
  } catch {
    return undefined;
  }
}

console.log(hookOutput('SessionStart', { additionalContext: workflowReminder(projectClaudeMd()) }));
