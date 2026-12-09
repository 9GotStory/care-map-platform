import type { Rule, RuleViolation } from '../harness.ts';

/**
 * Paths that must never be committed (ADR-0018). Images, fonts and other design
 * assets are allowed; data-like files are allowed only as synthetic fixtures.
 */
const FORBIDDEN: ReadonlyArray<[pattern: RegExp, what: string]> = [
  [/(^|\/)\.playwright-(mcp|cli)\//, 'a Playwright artifact'],
  [/(^|\/)(test-results|playwright-report)\//, 'a Playwright artifact'],
  [/(^|\/)\.impeccable\//, 'an Impeccable runtime artifact'],
  [/\.(sqlite3?|db|dump|bak)$/, 'a database file or dump'],
  [/\.log$/, 'a log file'],
  [/(^|\/)\.env(\.(?!example$)[^/]+)?$/, 'an environment file'],
  [/(^|\/)\.dev\.vars(\.(?!example$)[^/]+)?$/, 'a Worker secrets file'],
  [/\.(pem|key|p12|pfx)$/, 'a key or certificate'],
];

const DATA_FILE = /\.(csv|tsv|xlsx?|ods|ndjson|sql)$/;
const DATA_ALLOWED = [/(^|\/)fixtures\/synthetic\//, /^migrations\/[^/]+\.sql$/];

export const artifactProtection: Rule = {
  id: 'DEC-023',
  adr: '0018',
  description:
    'The repository holds no Playwright or Impeccable artifact, database dump, log, environment or key file, and no data file outside migrations and synthetic fixtures.',
  check(project) {
    const violations: RuleViolation[] = [];
    for (const path of project.paths) {
      const what = forbidden(path);
      if (what) violations.push({ path, message: `is ${what}` });
    }
    return violations;
  },
  examples: {
    valid: { 'docs/design/specimen/flood-event.html': '', '.env.example': '' },
    violation: { '.playwright-mcp/page.png': '' },
  },
};

function forbidden(path: string): string | undefined {
  for (const [pattern, what] of FORBIDDEN) {
    if (pattern.test(path)) return what;
  }
  if (DATA_FILE.test(path)) {
    if (!DATA_ALLOWED.some((allowed) => allowed.test(path))) return 'a data file';
  }
  return undefined;
}
