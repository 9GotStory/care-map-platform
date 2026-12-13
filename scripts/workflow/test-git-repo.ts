/**
 * Offline temporary git repository fixture for workflow tests: pairs a local
 * bare remote with a working clone via git `url.<bare>.insteadOf`, so remote
 * URL validation and `git fetch origin <base>` run 100% offline.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach } from 'vitest';

export const COMPLETE_PR_BODY = [
  '## Summary',
  'Change summary.',
  '## Review',
  '### Standards',
  'No findings.',
  '### Spec',
  '- Checked all criteria [fixed]',
  '## Merge Danger',
  'Low.',
].join('\n');

export interface TempGitRepo {
  root: string;
  bareDir: string;
  workDir: string;
  git: (args: string[], cwd?: string) => string;
  write: (relPath: string, content: string) => string;
  commitAll: (message: string, cwd?: string) => void;
  cleanup: () => void;
}

export function cleanWorkflowEnv(
  overrides?: Record<string, string | undefined>,
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, ...overrides };
  delete env.GH_REPO;
  if (overrides?.GH_REPO !== undefined) env.GH_REPO = overrides.GH_REPO;
  return env;
}

function runGit(args: string[], cwd: string): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test User',
      GIT_AUTHOR_EMAIL: 'test@example.invalid',
      GIT_COMMITTER_NAME: 'Test User',
      GIT_COMMITTER_EMAIL: 'test@example.invalid',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_SYSTEM: '/dev/null',
    },
  }).trim();
}

export function createTempGitRepo(options?: {
  remoteUrl?: string;
  wireInsteadOf?: boolean;
}): TempGitRepo {
  const remoteUrl = options?.remoteUrl ?? 'https://github.com/9GotStory/care-map-platform.git';
  const wireInsteadOf = options?.wireInsteadOf ?? true;
  const root = mkdtempSync(join(tmpdir(), 'care-map-workflow-'));
  const bareDir = join(root, 'origin.git');
  const workDir = join(root, 'work');

  mkdirSync(bareDir, { recursive: true });
  mkdirSync(workDir, { recursive: true });

  runGit(['init', '--bare', '--initial-branch=main'], bareDir);
  runGit(['init', '--initial-branch=main'], workDir);
  runGit(['remote', 'add', 'origin', remoteUrl], workDir);
  if (wireInsteadOf) {
    runGit(['config', '--local', `url.${bareDir}.insteadOf`, remoteUrl], workDir);
  }

  const write = (relPath: string, content: string) => {
    const full = join(workDir, relPath);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
    return full;
  };

  const commitAll = (message: string, cwd = workDir) => {
    runGit(['add', '-A'], cwd);
    runGit(['commit', '-m', message], cwd);
  };

  write('README.md', '# Care Map test repo\n');
  commitAll('chore: initial commit');
  if (wireInsteadOf) {
    runGit(['push', '-u', 'origin', 'main'], workDir);
  }

  return {
    root,
    bareDir,
    workDir,
    git: (args, cwd = workDir) => runGit(args, cwd),
    write,
    commitAll,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

/** Registers `afterEach` cleanup and returns a factory for temporary git repositories. */
export function useTempGitRepos() {
  const repos: TempGitRepo[] = [];
  afterEach(() => {
    while (repos.length > 0) repos.pop()?.cleanup();
  });
  return (options?: { remoteUrl?: string; wireInsteadOf?: boolean }) => {
    const repo = createTempGitRepo(options);
    repos.push(repo);
    return repo;
  };
}
