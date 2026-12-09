import { describe, expect, it } from 'vitest';
import { parseExceptionRegistry, verifyArchitecture, type Rule } from './harness.ts';

const noForbiddenFile: Rule = {
  id: 'TST-001',
  adr: '0016',
  description: 'No file is named forbidden.txt.',
  check: (project) =>
    project.paths
      .filter((path) => path.endsWith('forbidden.txt'))
      .map((path) => ({ path, message: 'forbidden file' })),
  examples: {
    valid: { 'ok.txt': '' },
    violation: { 'forbidden.txt': '' },
  },
};

const today = '2026-12-09';

describe('verifyArchitecture', () => {
  it('passes a project that breaks no rule', () => {
    const report = verifyArchitecture({
      project: { 'src/a.ts': 'export {}' },
      rules: [noForbiddenFile],
      exceptions: [],
      today,
    });
    expect(report.ok).toBe(true);
    expect(report.violations).toEqual([]);
    expect(report.problems).toEqual([]);
  });

  it('fails a project that breaks a rule and names the rule and path', () => {
    const report = verifyArchitecture({
      project: { 'docs/forbidden.txt': '' },
      rules: [noForbiddenFile],
      exceptions: [],
      today,
    });
    expect(report.ok).toBe(false);
    expect(report.violations).toEqual([
      { ruleId: 'TST-001', path: 'docs/forbidden.txt', message: 'forbidden file' },
    ]);
  });

  it('fails closed when a checker cannot run', () => {
    const broken: Rule = {
      ...noForbiddenFile,
      id: 'TST-002',
      check: () => {
        throw new Error('parser crashed');
      },
    };
    const report = verifyArchitecture({
      project: { 'src/a.ts': 'export {}' },
      rules: [broken],
      exceptions: [],
      today,
    });
    expect(report.ok).toBe(false);
    expect(report.problems).toEqual(['TST-002: the checker could not run: parser crashed']);
  });

  it('fails when a rule does not catch its own violation example', () => {
    const blind: Rule = { ...noForbiddenFile, id: 'TST-003', check: () => [] };
    const report = verifyArchitecture({
      project: { 'src/a.ts': 'export {}' },
      rules: [blind],
      exceptions: [],
      today,
    });
    expect(report.ok).toBe(false);
    expect(report.problems).toEqual(['TST-003: the rule does not catch its own violation example']);
  });

  it('fails when a rule rejects its own valid example', () => {
    const overeager: Rule = {
      ...noForbiddenFile,
      id: 'TST-004',
      check: (project) => project.paths.map((path) => ({ path, message: 'everything' })),
    };
    const report = verifyArchitecture({
      project: {},
      rules: [overeager],
      exceptions: [],
      today,
    });
    expect(report.ok).toBe(false);
    expect(report.problems).toEqual(['TST-004: the rule rejects its own valid example']);
  });
});

describe('the exception registry', () => {
  const exception = {
    ruleId: 'TST-001',
    scope: 'docs/forbidden.txt',
    owner: 'Product Owner',
    reason: 'Kept as evidence.',
    adr: '0016',
    reviewDate: '2027-03-01',
  };

  it('excuses a violation that an exception covers', () => {
    const report = verifyArchitecture({
      project: { 'docs/forbidden.txt': '' },
      rules: [noForbiddenFile],
      exceptions: [exception],
      today,
    });
    expect(report).toEqual({ ok: true, violations: [], problems: [] });
  });

  it('fails when an exception no longer matches any violation', () => {
    const report = verifyArchitecture({
      project: { 'src/a.ts': 'export {}' },
      rules: [noForbiddenFile],
      exceptions: [exception],
      today,
    });
    expect(report.ok).toBe(false);
    expect(report.problems).toEqual([
      'Exception TST-001 for docs/forbidden.txt no longer matches the code; remove it',
    ]);
  });

  it('fails when an exception is past its review date', () => {
    const report = verifyArchitecture({
      project: { 'docs/forbidden.txt': '' },
      rules: [noForbiddenFile],
      exceptions: [{ ...exception, reviewDate: '2026-12-08' }],
      today,
    });
    expect(report.ok).toBe(false);
    expect(report.problems).toEqual([
      'Exception TST-001 for docs/forbidden.txt expired on 2026-12-08; review it',
    ]);
  });

  it('fails when an exception names a rule that does not exist', () => {
    const report = verifyArchitecture({
      project: {},
      rules: [noForbiddenFile],
      exceptions: [{ ...exception, ruleId: 'TST-999' }],
      today,
    });
    expect(report.ok).toBe(false);
    expect(report.problems).toContain(
      'Exception for docs/forbidden.txt names unknown rule TST-999',
    );
  });

  it('fails when an exception leaves a required field empty', () => {
    const report = verifyArchitecture({
      project: { 'docs/forbidden.txt': '' },
      rules: [noForbiddenFile],
      exceptions: [{ ...exception, owner: ' ' }],
      today,
    });
    expect(report.ok).toBe(false);
    expect(report.problems).toEqual(['Exception TST-001 for docs/forbidden.txt has no owner']);
  });
});

describe('parseExceptionRegistry', () => {
  it('reads an empty registry', () => {
    expect(parseExceptionRegistry('[]\n')).toEqual({ exceptions: [] });
  });

  it.each([
    ['text that is not JSON', '{'],
    ['a registry that is not a list', '{}'],
    ['an entry with a field that is not text', '[{"ruleId": 8}]'],
  ])('fails closed on %s', (_label, text) => {
    const result = parseExceptionRegistry(text);
    expect(result).toHaveProperty('problem');
  });
});
