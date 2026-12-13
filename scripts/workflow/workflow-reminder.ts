/**
 * Read-on-demand reminder emitted after context compaction: points back to
 * `AGENTS.md` and `docs/agent-workflow.md` without injecting the full workflow
 * document into context, and warns loudly if `docs/agent-workflow.md` is missing.
 */
export function workflowReminder(workflowDocExists: boolean): string {
  if (!workflowDocExists) {
    return [
      'WARNING: Context was compacted, and `docs/agent-workflow.md` is missing from this repository.',
      'Tell the user immediately before continuing; project rules live in `AGENTS.md` and the execution workflow must be restored at `docs/agent-workflow.md`.',
    ].join('\n');
  }
  return [
    'Context was compacted. Project rules in `AGENTS.md` and the execution workflow in `docs/agent-workflow.md` still bind (read on demand as needed).',
    'Announce the step you are in, and reload that step’s skill (`tdd`, `impeccable`, `code-review`, or `pr`) before continuing.',
  ].join('\n');
}
