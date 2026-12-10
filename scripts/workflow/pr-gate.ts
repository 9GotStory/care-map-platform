/**
 * The PR gate (CLAUDE.md, Workflow): decides whether a shell command that opens
 * a pull request carries the review the workflow requires. Run as a Claude Code
 * PreToolUse hook by `pr-gate-hook.ts`.
 */
import { basename, isAbsolute, resolve } from 'node:path';
import { section } from './markdown.ts';
import { simpleCommands } from './shell.ts';

export interface GateEnvironment {
  /** A file's text, or undefined when it cannot be read. */
  readFile: (path: string) => string | undefined;
  /** Whether a file is on disk. */
  exists: (path: string) => boolean;
  /** The files the branch changes against main, or undefined when unknown. */
  changedFiles: (cwd: string) => string[] | undefined;
}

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

/** `gh` arguments without `-R`/`--repo`, which may stand before or between subcommands. */
function withoutRepoFlags(args: string[]): string[] {
  const kept: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!;
    if (arg === '-R' || arg === '--repo') i += 1;
    else if (!arg.startsWith('--repo=') && !/^-R./.test(arg)) kept.push(arg);
  }
  return kept;
}

/** A `gh` call the gate looks at. */
type GhCall =
  | { kind: 'create'; args: string[]; cwd: string; writtenBefore: Set<string> }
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
function ghCalls(script: string, cwd: string): GhCall[] {
  const calls: GhCall[] = [];
  const written = new Set<string>();
  let directory = cwd;
  for (const command of simpleCommands(script)) {
    const words = command.slice(command.findIndex((word) => !/^[A-Za-z_]\w*=/.test(word)));
    const program = basename(words[0] ?? '');
    for (const file of filesWritten(words, program)) written.add(resolve(directory, file));
    if (program === 'cd') {
      const target = (words[1] ?? '~').replace(/^~(?=\/|$)/, process.env.HOME ?? '~');
      directory = isAbsolute(target) ? target : resolve(directory, target);
    } else if (['bash', 'sh', 'zsh'].includes(program) && words.includes('-c')) {
      calls.push(...ghCalls(words[words.indexOf('-c') + 1] ?? '', directory));
    } else if (program === 'gh') {
      const [group, sub, ...rest] = withoutRepoFlags(words.slice(1));
      if (group === 'pr' && (sub === 'create' || sub === 'new')) {
        calls.push({ kind: 'create', args: rest, cwd: directory, writtenBefore: new Set(written) });
      } else if (group === 'api') {
        calls.push({ kind: 'api', args: sub === undefined ? rest : [sub, ...rest] });
      }
    }
  }
  return calls;
}

/** The body file gh will read: the last one given, as with any repeated flag. */
function bodyFile(args: string[]): string | undefined {
  let file: string | undefined;
  for (const [i, arg] of args.entries()) {
    if (arg === '--body-file' || arg === '-F') file = args[i + 1];
    else if (arg.startsWith('--body-file=')) file = arg.slice('--body-file='.length);
    else if (arg.startsWith('-F') && arg.length > 2) file = arg.slice(2);
  }
  return file;
}

/** What the screens are made of (CLAUDE.md, Workflow, UI). */
const SCREEN_PATHS = ['src/client/', 'public/', 'index.html'];

/** How every denial opens, so it points back at the workflow it enforces. */
export const gateReason = (reason: string) => `Workflow gate (CLAUDE.md): ${reason}`;

const deny = (reason: string): Denial => ({ reason: gateReason(reason) });

/** Text that may open a pull request: used only when a command cannot be read at all. */
export const MAY_OPEN_PR = /gh\s.*\b(?:pr\s+(?:create|new)|api)\b/s;

/** What may become of a finding (CLAUDE.md, Workflow, Review): fixed, or listed as a follow-up. */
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
 * check, and screenshots that are on disk.
 */
function missingUiCheck(body: string, cwd: string, env: GateEnvironment): Denial | undefined {
  const ui = section(section(body, '## Evidence') ?? '', '### UI');
  const shots = [...(ui ?? '').matchAll(/[^\s`'"(),]+\.png\b/g)].map(([shot]) =>
    resolve(cwd, shot),
  );
  const absent = shots.filter((shot) => !env.exists(shot));
  const lacks = [
    ui?.includes('impeccable') ? undefined : 'the impeccable critique',
    ui?.includes('playwright-cli') ? undefined : 'the playwright-cli browser check',
    shots.length > 0 ? undefined : 'the screenshot files (.png)',
    absent.length === 0 ? undefined : `screenshots that exist (not found: ${absent.join(', ')})`,
  ].filter((item) => item !== undefined);
  return lacks.length === 0
    ? undefined
    : deny(
        `this branch changes screens: \`### UI\` under \`## Evidence\` needs ${lacks.join(', ')}.`,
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
    const body = env.readFile(path);
    if (body === undefined) return deny(`cannot read the PR body file ${path}.`);
    const changed = env.changedFiles(cwd);
    // Unknown changes are held to the full bar.
    const changesCode = changed === undefined || changed.some((path) => !path.endsWith('.md'));
    const changesScreens =
      changed === undefined ||
      changed.some((path) =>
        SCREEN_PATHS.some((screen) => path === screen || path.startsWith(screen)),
      );
    const missing =
      (changesCode ? missingReview(body) : undefined) ??
      (changesScreens ? missingUiCheck(body, cwd, env) : undefined);
    if (missing) return missing;
  }
  return undefined;
}
