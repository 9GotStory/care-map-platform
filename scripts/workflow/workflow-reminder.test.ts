import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { workflowReminder } from './workflow-reminder.ts';

const CLAUDE_MD = [
  '# Care Map',
  '',
  '## Workflow',
  '',
  '1. **Build:** load `tdd`.',
  '',
  '## Agent skills',
  'x',
].join('\n');

describe('the workflow reminder after a compaction', () => {
  it('brings back the Workflow section and asks for the current step skill to be loaded again', () => {
    const reminder = workflowReminder(CLAUDE_MD);

    expect(reminder).toContain('1. **Build:** load `tdd`.');
    expect(reminder).not.toContain('## Agent skills');
    expect(reminder).toMatch(/load .*skill.* again/i);
  });

  it('says so when CLAUDE.md has no Workflow section to bring back', () => {
    expect(workflowReminder(undefined)).toMatch(/no `## Workflow` section/);
    expect(workflowReminder('# Care Map')).toMatch(/no `## Workflow` section/);
  });

  it('reaches the session through the SessionStart contract, from the project CLAUDE.md', () => {
    const hook = fileURLToPath(new URL('./workflow-reminder-hook.ts', import.meta.url));
    const project = mkdtempSync(join(tmpdir(), 'workflow-reminder-'));
    writeFileSync(join(project, 'CLAUDE.md'), CLAUDE_MD);
    const run = spawnSync('node', [hook], {
      input: '{}',
      encoding: 'utf8',
      env: { ...process.env, CLAUDE_PROJECT_DIR: project },
    });
    rmSync(project, { recursive: true });

    expect(run.status).toBe(0);
    const output = JSON.parse(run.stdout) as {
      hookSpecificOutput: { hookEventName: string; additionalContext: string };
    };
    expect(output.hookSpecificOutput.hookEventName).toBe('SessionStart');
    expect(output.hookSpecificOutput.additionalContext).toContain('1. **Build:** load `tdd`.');
  });
});
