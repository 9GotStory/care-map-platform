/**
 * The PR gate (CLAUDE.md, Workflow): decides whether a shell command that opens
 * a pull request carries the review the workflow requires. Run as a Claude Code
 * PreToolUse hook by `pr-gate-hook.ts`.
 */

export interface GateEnvironment {
  /** A file's text, or undefined when it cannot be read. */
  readFile: (path: string) => string | undefined;
  /** The files the branch changes against main, or undefined when unknown. */
  changedFiles: (cwd: string) => string[] | undefined;
}

export interface Denial {
  deny: string;
}

import { isAbsolute, resolve } from 'node:path';
import { section } from './markdown.ts';

/** `gh pr create` or its alias, however it is reached: chained, via `bash -c`, by full path. */
const CREATES_PR = /(?:^|[\s;&|'"(/])gh\s+pr\s+(?:create|new)\b/g;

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

/** `gh api` writing to a pulls endpoint: -X/--method POST, or fields, which imply POST. */
function opensPrThroughApi(command: string): boolean {
  return [...command.matchAll(/(?:^|[\s;&|'"(/])gh\s+api\b([^\n;&|]*)/g)].some(
    ([, rest = '']) =>
      /\/pulls\b/.test(rest) &&
      /(?:-X\s*|--method[\s=])POST\b|\s(?:-f|-F|--field|--raw-field)\b/.test(rest),
  );
}

const OPERATORS = new Set(['&&', '||', ';', '|', '&']);

/**
 * The words after one `gh pr create`, up to the end of its own command. Quotes
 * group words; an unclosed quote (the end of a `bash -c '…'`) ends the words.
 */
function argumentsAfter(text: string): string[] {
  const words: string[] = [];
  let word = '';
  let quote: string | undefined;
  let started = false;
  const flush = () => {
    if (started) words.push(word);
    word = '';
    started = false;
  };
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]!;
    if (quote) {
      if (char === quote) quote = undefined;
      else word += char;
      continue;
    }
    if (char === "'" || char === '"') {
      if (!started && !text.includes(char, i + 1)) break;
      quote = char;
      started = true;
      continue;
    }
    if (char === '\n') break;
    if (/\s/.test(char)) {
      flush();
      continue;
    }
    const pair = text.slice(i, i + 2);
    if (OPERATORS.has(pair) || OPERATORS.has(char)) break;
    word += char;
    started = true;
  }
  flush();
  return words;
}

function bodyFile(args: string[]): string | undefined {
  for (const [i, arg] of args.entries()) {
    if (arg === '--body-file' || arg === '-F') return args[i + 1];
    if (arg.startsWith('--body-file=')) return arg.slice('--body-file='.length);
    if (arg.startsWith('-F') && arg.length > 2) return arg.slice(2);
  }
  return undefined;
}

/** The directory a command runs in after the `cd`s written before it. */
function directoryAt(before: string, cwd: string): string {
  let directory = cwd;
  for (const [, target = ''] of before.matchAll(/(?:^|[\s;&|(])cd\s+([^\s;&|)]+)/g)) {
    const expanded = target.replace(/^~(?=\/|$)/, process.env.HOME ?? '~');
    directory = isAbsolute(expanded) ? expanded : resolve(directory, expanded);
  }
  return directory;
}

const deny = (reason: string): Denial => ({ deny: `Workflow gate (CLAUDE.md): ${reason}` });

const OUTCOMES = ['[fixed]', '[follow-up]', '[no change]'];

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
    : `has a finding with no outcome (${OUTCOMES.join(', ')}): ${open}`;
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

/** A screen change needs its UI check under Evidence: the critique and the browser screenshots. */
function missingUiCheck(body: string): Denial | undefined {
  const ui = section(section(body, '## Evidence') ?? '', '### UI');
  const lacks = [
    ui?.includes('impeccable') ? undefined : 'the impeccable critique',
    ui?.includes('playwright-cli') ? undefined : 'the playwright-cli browser check',
    ui !== undefined && /\S+\.png\b/.test(ui) ? undefined : 'the screenshot files (.png)',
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
  if (opensPrThroughApi(input.command)) {
    return deny('open pull requests with `gh pr create --body-file`, not through `gh api`.');
  }
  for (const match of input.command.matchAll(CREATES_PR)) {
    const args = argumentsAfter(input.command.slice(match.index + match[0].length));
    if (args.includes('--help') || args.includes('-h')) continue;
    const cwd = directoryAt(input.command.slice(0, match.index), input.cwd);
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
    const body = env.readFile(path);
    if (body === undefined) return deny(`cannot read the PR body file ${path}.`);
    const changed = env.changedFiles(cwd);
    // Unknown changes are held to the full bar.
    const changesCode = changed === undefined || changed.some((file) => !file.endsWith('.md'));
    const changesScreens =
      changed === undefined ||
      changed.some((file) => file.startsWith('src/client/') || file === 'index.html');
    const missing =
      (changesCode ? missingReview(body) : undefined) ??
      (changesScreens ? missingUiCheck(body) : undefined);
    if (missing) return missing;
  }
  return undefined;
}
