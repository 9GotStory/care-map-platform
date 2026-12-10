/** Claude Code SessionStart hook (matcher: compact): puts the workflow back into context. */
import { join } from 'node:path';
import { readTextFile, sessionContext } from './hook-io.ts';
import { workflowReminder } from './workflow-reminder.ts';

const projectDir = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
console.log(sessionContext(workflowReminder(readTextFile(join(projectDir, 'CLAUDE.md')))));
