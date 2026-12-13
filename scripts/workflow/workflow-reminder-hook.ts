/**
 * Claude Code SessionStart hook (matcher: compact): emits a concise
 * Read-on-demand pointer to `AGENTS.md` and `docs/agent-workflow.md`, or a
 * loud user-facing warning if `docs/agent-workflow.md` is missing.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { sessionContext } from './hook-io.ts';
import { workflowReminder } from './workflow-reminder.ts';

const projectDir = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const hasWorkflowDoc = existsSync(join(projectDir, 'docs', 'agent-workflow.md'));
const message = workflowReminder(hasWorkflowDoc);

if (!hasWorkflowDoc) {
  console.error(message);
}
console.log(sessionContext(message));
