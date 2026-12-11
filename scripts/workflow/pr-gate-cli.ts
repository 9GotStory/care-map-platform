/**
 * Agent-agnostic CLI entry point for the shared PR gate (AGENTS.md /
 * docs/agent-workflow.md). Used by Codex CLI and Antigravity for Mandatory
 * Preflight Validation before running `gh pr create --body-file`.
 */
import { createGitGateEnvironment } from './git-environment.ts';
import {
  ALLOWED_PR_REPO,
  DEFAULT_PR_BASE,
  DEFAULT_PR_HEAD,
  gateReason,
  validatePrSubmission,
} from './pr-gate.ts';

interface CliArgs {
  help: boolean;
  bodyFile?: string;
  repo?: string;
  base?: string;
  head?: string;
  cwd: string;
}

const USAGE = [
  'Usage: node scripts/workflow/pr-gate-cli.ts --body-file <path> [options]',
  '',
  'Options:',
  '  -F, --body-file <path>  Path to the PR body Markdown file (required)',
  `  -R, --repo <owner/repo> Target GitHub repository (must resolve to ${ALLOWED_PR_REPO})`,
  `  -B, --base <branch>     Target PR base branch on origin (default: ${DEFAULT_PR_BASE})`,
  `  -H, --head <ref>        PR head ref to diff against origin/<base> (default: ${DEFAULT_PR_HEAD})`,
  '      --cwd <dir>         Working directory for git checks (default: current directory)',
  '  -h, --help              Show this help message',
].join('\n');

function fail(reason: string): never {
  console.error(gateReason(reason));
  process.exit(1);
}

function parseArgs(argv: string[]): CliArgs {
  const parsed: CliArgs = { help: false, cwd: process.cwd() };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--help' || arg === '-h') {
      parsed.help = true;
      continue;
    }

    const readValue = (flagName: string, inline?: string): string => {
      if (inline !== undefined) return inline;
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('-')) {
        fail(`missing value for ${flagName}.`);
      }
      i += 1;
      return next;
    };

    if (arg === '--body-file' || arg === '-F') {
      parsed.bodyFile = readValue(arg);
    } else if (arg.startsWith('--body-file=')) {
      parsed.bodyFile = readValue('--body-file', arg.slice('--body-file='.length));
    } else if (arg.startsWith('-F') && arg.length > 2) {
      parsed.bodyFile = arg.slice(2);
    } else if (arg === '--repo' || arg === '-R') {
      parsed.repo = readValue(arg);
    } else if (arg.startsWith('--repo=')) {
      parsed.repo = readValue('--repo', arg.slice('--repo='.length));
    } else if (arg.startsWith('-R') && arg.length > 2) {
      parsed.repo = arg.slice(2);
    } else if (arg === '--base' || arg === '-B') {
      parsed.base = readValue(arg);
    } else if (arg.startsWith('--base=')) {
      parsed.base = readValue('--base', arg.slice('--base='.length));
    } else if (arg.startsWith('-B') && arg.length > 2) {
      parsed.base = arg.slice(2);
    } else if (arg === '--head' || arg === '-H') {
      parsed.head = readValue(arg);
    } else if (arg.startsWith('--head=')) {
      parsed.head = readValue('--head', arg.slice('--head='.length));
    } else if (arg.startsWith('-H') && arg.length > 2) {
      parsed.head = arg.slice(2);
    } else if (arg === '--cwd') {
      parsed.cwd = readValue(arg);
    } else if (arg.startsWith('--cwd=')) {
      parsed.cwd = readValue('--cwd', arg.slice('--cwd='.length));
    } else {
      fail(`unknown argument "${arg}". Run with --help for usage.`);
    }
  }
  return parsed;
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(USAGE);
  process.exit(0);
}
if (!args.bodyFile || args.bodyFile.trim() === '') {
  fail('provide the PR body with `--body-file <path>` so its review sections can be checked.');
}

const denial = validatePrSubmission(
  {
    bodyFile: args.bodyFile,
    cwd: args.cwd,
    repo: args.repo,
    base: args.base,
    head: args.head,
  },
  createGitGateEnvironment(),
);
if (denial) {
  console.error(denial.reason);
  process.exit(1);
}

console.log(
  `PR gate passed for ${ALLOWED_PR_REPO} (${args.base ?? DEFAULT_PR_BASE}...${args.head ?? DEFAULT_PR_HEAD}).`,
);
