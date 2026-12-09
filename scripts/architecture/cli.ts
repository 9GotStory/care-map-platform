/**
 * `pnpm arch`: runs every enforced architecture rule against the repository.
 * Any failure to read the files, the registry or a rule fails the gate.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import {
  parseExceptionRegistry,
  verifyArchitecture,
  type ExceptionEntry,
  type ProjectFiles,
} from './harness.ts';
import { rules } from './rules/index.ts';

const REGISTRY = 'docs/architecture/exception-registry.json';

function fail(lines: string[]): never {
  console.error(['Architecture rules: FAILED', ...lines.map((line) => `  ${line}`)].join('\n'));
  process.exit(1);
}

function repositoryFiles(): ProjectFiles {
  const listed = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    {
      encoding: 'utf8',
    },
  );
  const files: Record<string, string> = {};
  for (const path of listed.split('\0').filter(Boolean)) {
    // A tracked file deleted in the working tree is not part of the project being verified.
    if (existsSync(path)) files[path] = readFileSync(path, 'utf8');
  }
  return files;
}

function registry(): ExceptionEntry[] {
  const parsed = parseExceptionRegistry(readFileSync(REGISTRY, 'utf8'));
  if ('problem' in parsed) fail([`${REGISTRY}: ${parsed.problem}`]);
  return parsed.exceptions;
}

try {
  const report = verifyArchitecture({
    project: repositoryFiles(),
    rules,
    exceptions: registry(),
    today: new Date().toISOString().slice(0, 10),
  });
  if (!report.ok) {
    fail([
      ...report.problems,
      ...report.violations.map((v) => `${v.ruleId} ${v.path}: ${v.message}`),
    ]);
  }
  console.log(`Architecture rules: ${rules.map((rule) => rule.id).join(', ')} pass`);
} catch (error) {
  fail([
    `the architecture check could not run: ${error instanceof Error ? error.message : String(error)}`,
  ]);
}
