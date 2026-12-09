/**
 * Architecture fitness-function harness (ADR-0016).
 *
 * A project is a map from repository-relative path to file content. Each rule
 * checks a project and returns its violations.
 */

export type ProjectFiles = Readonly<Record<string, string>>;

export interface ProjectView {
  readonly paths: readonly string[];
  read(path: string): string;
}

export interface RuleViolation {
  path: string;
  message: string;
}

export interface Rule {
  /** Stable Rule ID from the Architecture Rule Catalog, e.g. DEP-008. */
  id: string;
  adr: string;
  description: string;
  check(project: ProjectView): RuleViolation[];
  examples: { valid: ProjectFiles; violation: ProjectFiles };
}

export interface Violation extends RuleViolation {
  ruleId: string;
}

export interface ExceptionEntry {
  ruleId: string;
  scope: string;
  owner: string;
  reason: string;
  adr: string;
  reviewDate: string;
}

export interface VerifyInput {
  project: ProjectFiles;
  rules: readonly Rule[];
  exceptions: readonly ExceptionEntry[];
  /** ISO date (YYYY-MM-DD) against which review dates are compared. */
  today: string;
}

export interface Report {
  ok: boolean;
  violations: Violation[];
  problems: string[];
}

export function viewOf(files: ProjectFiles): ProjectView {
  const paths = Object.keys(files).sort();
  return {
    paths,
    read(path) {
      const content = files[path];
      if (content === undefined) {
        throw new Error(`No such file in project: ${path}`);
      }
      return content;
    },
  };
}

export function verifyArchitecture(input: VerifyInput): Report {
  const project = viewOf(input.project);
  const violations: Violation[] = [];
  const problems: string[] = [];
  for (const rule of input.rules) {
    const proof = proveBothWays(rule);
    if (proof) {
      problems.push(proof);
      continue;
    }
    const found = runCheck(rule, project);
    if ('problem' in found) {
      problems.push(found.problem);
      continue;
    }
    for (const violation of found.violations) {
      violations.push({ ruleId: rule.id, ...violation });
    }
  }

  const ruleIds = new Set(input.rules.map((rule) => rule.id));
  const usable = input.exceptions.filter((entry) => {
    const problem = invalidException(entry, ruleIds, input.today);
    if (problem) problems.push(problem);
    return !problem;
  });

  const used = new Set<ExceptionEntry>();
  const unexcused = violations.filter((violation) => {
    const cover = usable.find(
      (entry) => entry.ruleId === violation.ruleId && entry.scope === violation.path,
    );
    if (cover) used.add(cover);
    return !cover;
  });
  for (const entry of usable) {
    if (!used.has(entry)) {
      problems.push(
        `Exception ${entry.ruleId} for ${entry.scope} no longer matches the code; remove it`,
      );
    }
  }

  return {
    ok: unexcused.length === 0 && problems.length === 0,
    violations: unexcused,
    problems,
  };
}

const ENTRY_FIELDS = ['ruleId', 'scope', 'owner', 'reason', 'adr', 'reviewDate'] as const;

/** Reads the exception registry file. Anything unreadable is a problem, never an empty registry. */
export function parseExceptionRegistry(
  text: string,
): { exceptions: ExceptionEntry[] } | { problem: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { problem: `The exception registry is not valid JSON: ${reason}` };
  }
  if (!Array.isArray(data)) {
    return { problem: 'The exception registry must be a JSON list of exceptions' };
  }
  for (const [index, entry] of data.entries()) {
    const record = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<
      string,
      unknown
    >;
    const missing = ENTRY_FIELDS.filter((field) => typeof record[field] !== 'string');
    if (missing.length > 0) {
      return {
        problem: `Exception ${index + 1} in the registry needs text for: ${missing.join(', ')}`,
      };
    }
  }
  return { exceptions: data as ExceptionEntry[] };
}

const REQUIRED_FIELDS = ['owner', 'reason', 'adr'] as const;

function invalidException(
  entry: ExceptionEntry,
  ruleIds: ReadonlySet<string>,
  today: string,
): string | undefined {
  if (!ruleIds.has(entry.ruleId)) {
    return `Exception for ${entry.scope} names unknown rule ${entry.ruleId}`;
  }
  const label = `Exception ${entry.ruleId} for ${entry.scope}`;
  for (const field of REQUIRED_FIELDS) {
    if (typeof entry[field] !== 'string' || entry[field].trim() === '') {
      return `${label} has no ${field}`;
    }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.reviewDate)) {
    return `${label} has no valid review date`;
  }
  if (entry.reviewDate < today) {
    return `${label} expired on ${entry.reviewDate}; review it`;
  }
  return undefined;
}

/** Every run, each rule must pass its valid example and catch its violation example. */
function proveBothWays(rule: Rule): string | undefined {
  const valid = runCheck(rule, viewOf(rule.examples.valid));
  if ('problem' in valid) return valid.problem;
  if (valid.violations.length > 0) return `${rule.id}: the rule rejects its own valid example`;
  const violation = runCheck(rule, viewOf(rule.examples.violation));
  if ('problem' in violation) return violation.problem;
  if (violation.violations.length === 0) {
    return `${rule.id}: the rule does not catch its own violation example`;
  }
  return undefined;
}

function runCheck(
  rule: Rule,
  project: ProjectView,
): { violations: RuleViolation[] } | { problem: string } {
  try {
    return { violations: rule.check(project) };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { problem: `${rule.id}: the checker could not run: ${reason}` };
  }
}
