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

type StringOptionKey = 'bodyFile' | 'repo' | 'base' | 'head' | 'cwd';

interface OptionSpec {
  key: StringOptionKey;
  long: string;
  short?: string;
}

const OPTION_SPECS: readonly OptionSpec[] = [
  { key: 'bodyFile', long: '--body-file', short: '-F' },
  { key: 'repo', long: '--repo', short: '-R' },
  { key: 'base', long: '--base', short: '-B' },
  { key: 'head', long: '--head', short: '-H' },
  { key: 'cwd', long: '--cwd' },
];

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

function matchOption(arg: string): { spec: OptionSpec; inline: string | undefined } | undefined {
  for (const spec of OPTION_SPECS) {
    if (arg === spec.long || (spec.short !== undefined && arg === spec.short)) {
      return { spec, inline: undefined };
    }
    if (arg.startsWith(`${spec.long}=`)) {
      return { spec, inline: arg.slice(`${spec.long}=`.length) };
    }
    if (spec.short !== undefined && arg.startsWith(spec.short) && arg.length > spec.short.length) {
      return { spec, inline: arg.slice(spec.short.length) };
    }
  }
  return undefined;
}

function parseArgs(argv: string[]): CliArgs {
  const parsed: CliArgs = { help: false, cwd: process.cwd() };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--help' || arg === '-h') {
      parsed.help = true;
      continue;
    }
    const matched = matchOption(arg);
    if (matched === undefined) {
      fail(`unknown argument "${arg}". Run with --help for usage.`);
    }
    const { spec, inline } = matched;
    if (inline !== undefined) {
      if (inline.trim() === '') fail(`missing value for ${spec.long}.`);
      parsed[spec.key] = inline;
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('-')) {
      fail(`missing value for ${arg}.`);
    }
    i += 1;
    parsed[spec.key] = next;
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
