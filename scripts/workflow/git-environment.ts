/**
 * Real-git runtime environment shared by both `pr-gate-hook.ts` (Claude Code
 * PreToolUse hook) and `pr-gate-cli.ts` (agent-agnostic CLI preflight).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { readTextFile } from './hook-io.ts';
import {
  ALLOWED_PR_REPO,
  normalizeGitHubRepo,
  type GateEnvironment,
  type PrDiffRefs,
} from './pr-gate.ts';

function gitStdout(args: string[], cwd: string): string | undefined {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch {
    return undefined;
  }
}

function safeRef(ref: string): boolean {
  return ref.length > 0 && !ref.startsWith('-') && !/\s/.test(ref);
}

function safeRealpath(target: string): string {
  try {
    return realpathSync(target);
  } catch {
    return resolve(target);
  }
}

export function createGitGateEnvironment(env: NodeJS.ProcessEnv = process.env): GateEnvironment {
  return {
    readFile: readTextFile,
    exists: existsSync,
    targetRepo: (cwd) => {
      const fromEnv = env.GH_REPO?.trim();
      if (fromEnv) return fromEnv;
      const originUrl = gitStdout(['config', '--get', 'remote.origin.url'], cwd);
      return originUrl && originUrl.length > 0 ? originUrl : undefined;
    },
    changedFiles: (cwd, refs: PrDiffRefs) => {
      const baseBranch = refs.base.replace(/^(?:refs\/heads\/|origin\/)/, '');
      const headRef = refs.head;
      if (!safeRef(baseBranch) || !safeRef(headRef)) return undefined;

      // Fail closed unless `origin` itself resolves to the allowed platform repository,
      // so `--repo` / `GH_REPO` overrides cannot diff against another repository's baseline.
      const originRepo = normalizeGitHubRepo(
        gitStdout(['config', '--get', 'remote.origin.url'], cwd),
      );
      if (originRepo?.toLowerCase() !== ALLOWED_PR_REPO.toLowerCase()) return undefined;

      // Always fetch the latest remote baseline so a stale local `main` (or stale
      // `origin/main`) can never mask code or screen changes.
      const fetched = gitStdout(['fetch', '--no-tags', '--quiet', 'origin', baseBranch], cwd);
      if (fetched === undefined) return undefined;

      const baseCommit = gitStdout(['rev-parse', '--verify', 'FETCH_HEAD^{commit}'], cwd);
      const headCommit = gitStdout(['rev-parse', '--verify', `${headRef}^{commit}`], cwd);
      if (!baseCommit || !headCommit) return undefined;

      const listed = gitStdout(['diff', '--name-only', `${baseCommit}...${headCommit}`], cwd);
      if (listed === undefined) return undefined;
      return listed.split('\n').filter(Boolean);
    },
    isTracked: (cwd, filePath, head) => {
      if (!safeRef(head)) return undefined;
      const topLevel = gitStdout(['rev-parse', '--show-toplevel'], cwd);
      if (!topLevel) return undefined;
      const realTop = safeRealpath(topLevel);
      const realFile = safeRealpath(filePath);
      const rel = relative(realTop, realFile);
      if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return false;

      const indexCheck = spawnSync('git', ['ls-files', '--error-unmatch', '--', rel], {
        cwd: realTop,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      if (indexCheck.error || indexCheck.status === null) return undefined;
      if (indexCheck.status === 0) return true;
      if (indexCheck.status !== 1) return undefined;

      // Also check the target PR `head` commit tree so screenshots committed on `--head`
      // while another branch is checked out (or removed from the index only) are still caught.
      const headCommit = gitStdout(['rev-parse', '--verify', `${head}^{commit}`], realTop);
      if (!headCommit) return undefined;
      const relPosix = rel.split(sep).join('/');
      const treeCheck = spawnSync('git', ['ls-tree', '--name-only', headCommit, '--', relPosix], {
        cwd: realTop,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      if (treeCheck.error || treeCheck.status !== 0) return undefined;
      return treeCheck.stdout.trim().length > 0;
    },
  };
}
