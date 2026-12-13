/**
 * Shared PR gate (AGENTS.md / docs/agent-workflow.md): decides whether a pull
 * request submission satisfies the workflow's PR body, target repository, and
 * remote-baseline diff checks. Used by both `pr-gate-hook.ts` and `pr-gate-cli.ts`.
 */
import { basename, isAbsolute, resolve } from 'node:path';
import { section } from './markdown.ts';
import { simpleCommands } from './shell.ts';

export interface PrDiffRefs {
  base: string;
  head: string;
}

export interface GateEnvironment {
  /** A file's text, or undefined when it cannot be read. */
  readFile: (path: string) => string | undefined;
  /** Whether a file is on disk. */
  exists: (path: string) => boolean;
  /** The files changed between the remote baseline and head, or undefined when unknown. */
  changedFiles: (cwd: string, refs: PrDiffRefs) => string[] | undefined;
  /** Target repository resolved from git origin / environment, or undefined when unknown. */
  targetRepo: (cwd: string) => string | undefined;
  /** Whether a file path is tracked in the git index or committed on `head`, or undefined when unknown. */
  isTracked: (cwd: string, path: string, head: string) => boolean | undefined;
}

export const ALLOWED_PR_REPO = '9GotStory/care-map-platform';
export const DEFAULT_PR_BASE = 'main';
export const DEFAULT_PR_HEAD = 'HEAD';

export interface Denial {
  reason: string;
}

/** Flags that give the body some other way than the checked file. */
const OTHER_BODIES = [
  '--body',
  '-b',
  '--fill',
  '--fill-first',
  '--fill-verbose',
  '-f',
  '--web',
  '-w',
];

/** `gh api` flags that take a value, so the value is not the endpoint. */
const API_VALUE_FLAGS = new Set([
  '-X',
  '--method',
  '-f',
  '-F',
  '--field',
  '--raw-field',
  '-H',
  '--header',
  '--input',
  '-q',
  '--jq',
  '-t',
  '--template',
  '--hostname',
  '--cache',
  '-p',
  '--preview',
]);
const API_BODY_FLAGS = new Set(['-f', '-F', '--field', '--raw-field', '--input']);

/**
 * Whether a `gh api` call creates a pull request: a POST to a repository's
 * `pulls` collection, the method given or implied by fields or `--input`.
 */
function opensPrThroughApi(args: string[]): boolean {
  let endpoint: string | undefined;
  let method: string | undefined;
  let sendsBody = false;
  for (let i = 0; i < args.length; i += 1) {
    const [flag = '', attached] = args[i]!.startsWith('--')
      ? args[i]!.split(/=(.*)/s, 2)
      : [
          args[i]!.slice(0, 2),
          args[i]!.length > 2 && args[i]!.startsWith('-') ? args[i]!.slice(2) : undefined,
        ];
    if (API_VALUE_FLAGS.has(flag)) {
      const value = attached ?? args[(i += 1)];
      if (flag === '-X' || flag === '--method') method = value?.toUpperCase();
      if (API_BODY_FLAGS.has(flag)) sendsBody = true;
    } else if (!args[i]!.startsWith('-') && endpoint === undefined) {
      endpoint = args[i];
    }
  }
  const createsPull = /(?:^|\/)pulls\/?$/.test(endpoint ?? '');
  return createsPull && (method === undefined ? sendsBody : method === 'POST');
}

/** Normalizes a GitHub repository reference or URL into `owner/repo`, or undefined if invalid. */
export function normalizeGitHubRepo(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (trimmed === '') return undefined;

  const patterns = [
    /^(?:https?:\/\/|ssh:\/\/git@)github\.com\/([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/i,
    /^git@github\.com:([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/i,
    /^github\.com\/([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/i,
    /^([A-Za-z0-9._-]+\/[A-Za-z0-9._-]+?)(?:\.git)?$/,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(trimmed);
    if (match?.[1] !== undefined) {
      const slug = match[1];
      return /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(slug) ? slug : undefined;
    }
  }
  return undefined;
}

/** Splits `-R`/`--repo` flags out of `gh` arguments, keeping the last explicit value if given. */
function splitRepoFlags(args: string[]): { kept: string[]; repo: string | undefined } {
  const kept: string[] = [];
  let repo: string | undefined;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!;
    if (arg === '-R' || arg === '--repo') {
      repo = args[i + 1] ?? '';
      i += 1;
    } else if (arg.startsWith('--repo=')) {
      repo = arg.slice('--repo='.length);
    } else if (/^-R./.test(arg)) {
      repo = arg.slice(2);
    } else {
      kept.push(arg);
    }
  }
  return { kept, repo };
}

/** A `gh` call the gate looks at. */
type GhCall =
  | {
      kind: 'create';
      args: string[];
      cwd: string;
      repo: string | undefined;
      writtenBefore: Set<string>;
    }
  | { kind: 'api'; args: string[] };

/** The files a simple command writes: redirection targets, and `tee`'s files. */
function filesWritten(words: string[], program: string): string[] {
  const files: string[] = [];
  for (const [i, word] of words.entries()) {
    const attached = /^\d*>>?([^>&].*)$/.exec(word);
    if (/^\d*>>?$/.test(word) && words[i + 1] !== undefined) files.push(words[i + 1]!);
    else if (attached) files.push(attached[1]!);
  }
  if (program === 'tee') files.push(...words.slice(1).filter((word) => !word.startsWith('-')));
  return files;
}

/** The `gh pr create` and `gh api` calls a script makes, each with the directory it runs in. */
function ghCalls(script: string, cwd: string, inheritedRepo?: string): GhCall[] {
  const calls: GhCall[] = [];
  const written = new Set<string>();
  let directory = cwd;
  let exportedRepo = inheritedRepo;
  let shellRepo: string | undefined;
  for (const command of simpleCommands(script)) {
    const firstWord = command.findIndex((word) => !/^[A-Za-z_]\w*=/.test(word));
    const envAssignments = firstWord === -1 ? command : command.slice(0, firstWord);
    const words = firstWord === -1 ? [] : command.slice(firstWord);
    let inlineRepo: string | undefined;
    for (const assignment of envAssignments) {
      if (assignment.startsWith('GH_REPO=')) inlineRepo = assignment.slice('GH_REPO='.length);
    }
    if (words.length === 0) {
      if (inlineRepo !== undefined) shellRepo = inlineRepo;
      continue;
    }
    const program = basename(words[0] ?? '');
    for (const file of filesWritten(words, program)) written.add(resolve(directory, file));
    if (program === 'export') {
      const unexport = words.includes('-n');
      for (const arg of words.slice(1)) {
        if (arg.startsWith('-')) continue;
        if (arg.startsWith('GH_REPO=')) {
          const value = arg.slice('GH_REPO='.length);
          shellRepo = value;
          exportedRepo = unexport ? undefined : value;
        } else if (arg === 'GH_REPO') {
          exportedRepo = unexport ? undefined : (shellRepo ?? exportedRepo);
        }
      }
    } else if (program === 'unset') {
      if (words.slice(1).includes('GH_REPO')) {
        shellRepo = undefined;
        exportedRepo = undefined;
      }
    } else if (program === 'cd') {
      const target = (words[1] ?? '~').replace(/^~(?=\/|$)/, process.env.HOME ?? '~');
      directory = isAbsolute(target) ? target : resolve(directory, target);
    } else if (['bash', 'sh', 'zsh'].includes(program) && words.includes('-c')) {
      const subshellRepo = inlineRepo ?? exportedRepo;
      calls.push(...ghCalls(words[words.indexOf('-c') + 1] ?? '', directory, subshellRepo));
    } else if (program === 'gh') {
      const { kept, repo: flagRepo } = splitRepoFlags(words.slice(1));
      const [group, sub, ...rest] = kept;
      if (group === 'pr' && (sub === 'create' || sub === 'new')) {
        calls.push({
          kind: 'create',
          args: rest,
          cwd: directory,
          repo: flagRepo ?? inlineRepo ?? exportedRepo,
          writtenBefore: new Set(written),
        });
      } else if (group === 'api') {
        calls.push({ kind: 'api', args: sub === undefined ? rest : [sub, ...rest] });
      }
    }
  }
  return calls;
}

/** Extracts a single value flag (`--long`, `--long=v`, `-S`, `-Sv`), returning `{ given, value }`. */
function flagValue(
  args: string[],
  longFlag: string,
  shortFlag: string,
): { given: boolean; value: string | undefined } {
  let given = false;
  let value: string | undefined;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!;
    if (arg === longFlag || arg === shortFlag) {
      given = true;
      const next = args[i + 1];
      value = next !== undefined && !next.startsWith('-') ? next : undefined;
      if (value !== undefined) i += 1;
    } else if (arg.startsWith(`${longFlag}=`)) {
      given = true;
      value = arg.slice(`${longFlag}=`.length);
    } else if (arg.startsWith(shortFlag) && arg.length > shortFlag.length) {
      given = true;
      value = arg.slice(shortFlag.length);
    }
  }
  return { given, value };
}

/** The body file gh will read: the last one given, as with any repeated flag. */
function bodyFile(args: string[]): string | undefined {
  return flagValue(args, '--body-file', '-F').value;
}

/** What the screens are made of (docs/agent-workflow.md, Delivery Gate 5). */
const SCREEN_PATHS = ['src/client/', 'public/', 'index.html'];

/** How every denial opens, so it points back at the workflow it enforces. */
export const gateReason = (reason: string) =>
  `Workflow gate (AGENTS.md / docs/agent-workflow.md): ${reason}`;

const deny = (reason: string): Denial => ({ reason: gateReason(reason) });

/** Text that may open a pull request: used only when a command cannot be read at all. */
export const MAY_OPEN_PR = /gh\s.*\b(?:pr\s+(?:create|new)|api)\b/s;

/** What may become of a finding (docs/agent-workflow.md, Delivery Gate 4): fixed, or follow-up. */
const OUTCOMES = ['[fixed]', '[follow-up]'];

/** Why a code-review report falls short, if it does. */
function reportProblem(report: string | undefined): string | undefined {
  if (report === undefined) return 'is missing';
  const findings = report.split('\n').filter((line) => /^[-*] /.test(line));
  if (findings.length === 0) {
    return report.includes('No findings.')
      ? undefined
      : 'lists no findings and does not say "No findings."';
  }
  const open = findings.find((finding) => !OUTCOMES.some((outcome) => finding.includes(outcome)));
  return open === undefined
    ? undefined
    : `has a finding without an outcome: "${open}". Mark each finding one of: ${OUTCOMES.join(', ')}`;
}

/** What the body still lacks, if anything. */
function missingReview(body: string): Denial | undefined {
  const reviewSection = section(body, '## Review');
  if (reviewSection === undefined) {
    return deny('the PR body needs a `## Review` section with the code-review reports.');
  }
  for (const axis of ['### Standards', '### Spec']) {
    const problem = reportProblem(section(reviewSection, axis));
    if (problem) return deny(`the \`${axis}\` report under \`## Review\` ${problem}`);
  }
  return undefined;
}

/**
 * A screen change needs its UI check under Evidence: the critique, the browser
 * check, and screenshots that exist on disk and are not tracked/committed in git.
 */
function missingUiCheck(
  body: string,
  cwd: string,
  head: string,
  env: GateEnvironment,
): Denial | undefined {
  const ui = section(section(body, '## Evidence') ?? '', '### UI');
  const shots = [...(ui ?? '').matchAll(/[^\s`'"(),]+\.png\b/g)].map(([shot]) =>
    resolve(cwd, shot),
  );
  const absent = shots.filter((shot) => !env.exists(shot));
  const tracked: string[] = [];
  const unknownTracking: string[] = [];
  for (const shot of shots) {
    if (!env.exists(shot)) continue;
    const status = env.isTracked(cwd, shot, head);
    if (status === true) tracked.push(shot);
    else if (status === undefined) unknownTracking.push(shot);
  }
  const lacks = [
    ui?.includes('impeccable') ? undefined : 'the impeccable critique',
    ui?.includes('playwright-cli') ? undefined : 'the playwright-cli browser check',
    shots.length > 0 ? undefined : 'the screenshot files (.png)',
    absent.length === 0 ? undefined : `screenshots that exist (not found: ${absent.join(', ')})`,
    tracked.length === 0
      ? undefined
      : `uncommitted screenshots (must not be tracked in git: ${tracked.join(', ')})`,
    unknownTracking.length === 0
      ? undefined
      : `proof that screenshots are not tracked in git (could not verify: ${unknownTracking.join(', ')})`,
  ].filter((item) => item !== undefined);
  return lacks.length === 0
    ? undefined
    : deny(
        `this branch changes screens: \`### UI\` under \`## Evidence\` needs ${lacks.join(', ')}.`,
      );
}

/** Checks that the resolved target repository matches the Care Map platform repository. */
function invalidTargetRepo(rawRepo: string | undefined): Denial | undefined {
  const normalized = normalizeGitHubRepo(rawRepo);
  if (normalized === undefined) {
    return deny(
      `cannot determine the target repository; pull requests may only target ${ALLOWED_PR_REPO}.`,
    );
  }
  if (normalized.toLowerCase() !== ALLOWED_PR_REPO.toLowerCase()) {
    return deny(
      `target repository "${normalized}" is not allowed; open pull requests only against ${ALLOWED_PR_REPO}.`,
    );
  }
  return undefined;
}

export interface PrSubmissionInput {
  bodyFile: string;
  cwd: string;
  repo?: string;
  base?: string;
  head?: string;
}

/**
 * Single shared PR Gate validator used by both the Claude Code PreToolUse hook
 * and the agent-agnostic CLI preflight entry point.
 */
export function validatePrSubmission(
  input: PrSubmissionInput,
  env: GateEnvironment,
): Denial | undefined {
  const base = input.base === undefined ? DEFAULT_PR_BASE : input.base.trim();
  if (base === '') {
    return deny('cannot determine PR base branch from `--base`/`-B`.');
  }
  const head = input.head === undefined ? DEFAULT_PR_HEAD : input.head.trim();
  if (head === '') {
    return deny('cannot determine PR head ref from `--head`/`-H`.');
  }
  const repoDenial = invalidTargetRepo(input.repo ?? env.targetRepo(input.cwd));
  if (repoDenial) return repoDenial;
  const path = isAbsolute(input.bodyFile) ? input.bodyFile : resolve(input.cwd, input.bodyFile);
  const body = env.readFile(path);
  if (body === undefined) return deny(`cannot read the PR body file ${path}.`);
  const refs: PrDiffRefs = { base, head };
  const changed = env.changedFiles(input.cwd, refs);
  if (changed === undefined) {
    return deny(
      `cannot determine the remote baseline diff for ${refs.base}...${refs.head}; fetch origin and verify base/head refs.`,
    );
  }
  if (changed.length === 0) {
    return deny(
      `found no changed files between remote baseline ${refs.base} and ${refs.head}; cannot verify PR scope.`,
    );
  }
  const changesCode = changed.some((changedPath) => !changedPath.endsWith('.md'));
  const changesScreens = changed.some((changedPath) =>
    SCREEN_PATHS.some((screen) => changedPath === screen || changedPath.startsWith(screen)),
  );
  return (
    (changesCode ? missingReview(body) : undefined) ??
    (changesScreens ? missingUiCheck(body, input.cwd, refs.head, env) : undefined)
  );
}

export function reviewPrCommand(
  input: { command: string; cwd: string },
  env: GateEnvironment,
): Denial | undefined {
  for (const call of ghCalls(input.command, input.cwd)) {
    if (call.kind === 'api') {
      if (opensPrThroughApi(call.args)) {
        return deny('open pull requests with `gh pr create --body-file`, not through `gh api`.');
      }
      continue;
    }
    const { args, cwd } = call;
    if (args.includes('--help') || args.includes('-h')) continue;
    const other = args.find(
      (arg) =>
        OTHER_BODIES.some((flag) => arg === flag || arg.startsWith(`${flag}=`)) || /^-b./.test(arg),
    );
    if (other !== undefined) {
      return deny(`${other} sets the body past the review; give it only with --body-file.`);
    }
    const file = bodyFile(args);
    if (file === undefined) {
      return deny('open the PR with --body-file so its review sections can be checked.');
    }
    const path = isAbsolute(file) ? file : resolve(cwd, file);
    if (call.writtenBefore.has(path)) {
      // The hook runs before the command, so it would read the file as it was.
      return deny(`write ${file} in a separate command first, then open the PR.`);
    }
    const baseFlag = flagValue(args, '--base', '-B');
    const headFlag = flagValue(args, '--head', '-H');
    const denial = validatePrSubmission(
      {
        bodyFile: file,
        cwd,
        repo: call.repo,
        base: baseFlag.given ? (baseFlag.value ?? '') : undefined,
        head: headFlag.given ? (headFlag.value ?? '') : undefined,
      },
      env,
    );
    if (denial) return denial;
  }
  return undefined;
}
