/**
 * What to put back into context after a compaction: CLAUDE.md's Workflow
 * section, read afresh so it has one source of truth, and the call to load the
 * current step's skill again, since a compaction shortens loaded skills too.
 */
import { section } from './markdown.ts';

export function workflowReminder(claudeMd: string | undefined): string {
  const workflow = claudeMd === undefined ? undefined : section(claudeMd, '## Workflow');
  if (workflow === undefined) {
    return 'Context was compacted, and CLAUDE.md has no `## Workflow` section to bring back. Tell the user.';
  }
  return [
    'Context was compacted. The workflow below still binds. Announce the step you are in,',
    'and load that step’s skill again with the Skill tool (tdd, impeccable, code-review or pr)',
    'before continuing.',
    '',
    '## Workflow',
    workflow.trim(),
  ].join('\n');
}
