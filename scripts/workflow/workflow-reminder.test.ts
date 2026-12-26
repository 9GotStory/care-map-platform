// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { workflowReminder } from './workflow-reminder.ts';

const HOOK = fileURLToPath(new URL('./workflow-reminder-hook.ts', import.meta.url));
const WORKFLOW_SENTINEL = 'UNIQUE_WORKFLOW_BODY_SENTINEL_DO_NOT_INJECT';

function runHook(projectDir: string) {
  return spawnSync('node', [HOOK], {
    input: '{}',
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
  });
}

describe('the workflow reminder after a compaction', () => {
  it('returns a concise read-on-demand pointer to AGENTS.md and docs/agent-workflow.md', () => {
    const reminder = workflowReminder(true);

    expect(reminder).toContain('AGENTS.md');
    expect(reminder).toContain('docs/agent-workflow.md');
    expect(reminder).not.toContain('CLAUDE.md');
    expect(reminder).toMatch(/announce/i);
    expect(reminder).toMatch(/reload|load .*skill.* again/i);
  });

  it('emits a loud user-facing warning when docs/agent-workflow.md is missing', () => {
    const warning = workflowReminder(false);

    expect(warning).toMatch(/warning/i);
    expect(warning).toContain('docs/agent-workflow.md');
    expect(warning).toMatch(/missing/i);
    expect(warning).toMatch(/tell the user|warn the user/i);
    expect(warning).not.toContain('CLAUDE.md');
  });

  it('outputs valid SessionStart JSON without injecting docs/agent-workflow.md body', () => {
    const project = mkdtempSync(join(tmpdir(), 'workflow-reminder-'));
    try {
      mkdirSync(join(project, 'docs'), { recursive: true });
      writeFileSync(
        join(project, 'docs', 'agent-workflow.md'),
        `# Execution Workflow\n\n${WORKFLOW_SENTINEL}\n`,
      );
      const run = runHook(project);

      expect(run.status).toBe(0);
      const output = JSON.parse(run.stdout) as {
        hookSpecificOutput: { hookEventName: string; additionalContext: string };
      };
      expect(output.hookSpecificOutput.hookEventName).toBe('SessionStart');
      const context = output.hookSpecificOutput.additionalContext;
      expect(context).toContain('AGENTS.md');
      expect(context).toContain('docs/agent-workflow.md');
      expect(context).toMatch(/announce/i);
      expect(context).toMatch(/reload|load .*skill.* again/i);
      expect(context).not.toContain(WORKFLOW_SENTINEL);
      expect(context).not.toContain('CLAUDE.md');
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it('fails loudly with a user-facing warning when docs/agent-workflow.md is absent', () => {
    const project = mkdtempSync(join(tmpdir(), 'workflow-reminder-missing-'));
    try {
      const run = runHook(project);

      expect(run.status).toBe(0);
      const output = JSON.parse(run.stdout) as {
        hookSpecificOutput: { hookEventName: string; additionalContext: string };
      };
      expect(output.hookSpecificOutput.hookEventName).toBe('SessionStart');
      const context = output.hookSpecificOutput.additionalContext;
      expect(context).toMatch(/warning/i);
      expect(context).toContain('docs/agent-workflow.md');
      expect(context).toMatch(/missing/i);
      expect(context).not.toContain('CLAUDE.md');
      expect(run.stderr).toContain('docs/agent-workflow.md');
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });
});
