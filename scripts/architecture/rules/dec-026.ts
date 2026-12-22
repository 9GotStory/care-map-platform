import ts from 'typescript';
import type { Rule, RuleViolation } from '../harness.ts';
import {
  mayStateEvents,
  nameOf,
  property,
  statedEvents,
  unwrap,
  wordOf,
  type StatedEvent,
} from './event-statements.ts';

/** The lists a code may be taken from that the manifests declare between them. */
const DECLARED_LISTS = ['module-ids', 'data-quality-item-types'];

const AREA_LEVELS = ['subdistrict', 'village'];

/** The kinds of field that hold one plain value, and need nothing said of them. */
const PLAIN_KINDS = ['reference', 'number', 'boolean', 'timestamp'];

const NOT_WRITTEN_OUT = 'is not written out where it is declared';

/** What is wrong with the list a code is taken from, if anything. */
function codeProblem(field: ts.ObjectLiteralExpression): string | undefined {
  const from = property(field, 'from');
  if (from) {
    const list = wordOf(from);
    if (list === undefined) return 'is a code from no list';
    return DECLARED_LISTS.includes(list)
      ? undefined
      : `is a code from '${list}', which is not a list the manifests declare`;
  }
  const oneOf = property(field, 'oneOf');
  if (!oneOf) return 'is a code from no list';
  // A list named by a constant is a list of words by its type, which the compiler checks.
  if (ts.isIdentifier(oneOf) || ts.isPropertyAccessExpression(oneOf)) return undefined;
  return ts.isArrayLiteralExpression(oneOf) && oneOf.elements.every(ts.isStringLiteralLike)
    ? undefined
    : 'is a code from a list that is not only words written out';
}

/** What is wrong with one field of a payload schema, if anything. */
function fieldProblem(
  value: ts.Expression,
  constants: StatedEvent['constants'],
  within?: 'list',
): string | undefined {
  const written = unwrap(value);
  const field = ts.isIdentifier(written) ? constants.get(written.text) : written;
  if (!field || !ts.isObjectLiteralExpression(field)) return NOT_WRITTEN_OUT;
  const kind = wordOf(property(field, 'kind'));
  if (kind === undefined) return 'names no kind';
  if (PLAIN_KINDS.includes(kind)) return undefined;
  if (kind === 'code') return codeProblem(field);
  if (kind === 'area-code') {
    const level = wordOf(property(field, 'level'));
    return level !== undefined && AREA_LEVELS.includes(level)
      ? undefined
      : 'is an area code of neither a subdistrict nor a village';
  }
  if (kind === 'list') {
    if (within === 'list') return 'is a list of lists';
    const of = property(field, 'of');
    return of ? fieldProblem(of, constants, 'list') : 'is a list of nothing';
  }
  return `is of the kind '${kind}', which no payload may hold`;
}

/** What is wrong with the payload schema an event is stated with. */
function payloadProblems({ statement, constants }: StatedEvent): string[] {
  // A spread may put another schema, or another version, in place of the one written.
  if (statement.properties.some(ts.isSpreadAssignment)) return [NOT_WRITTEN_OUT];
  const schema = property(statement, 'payloadSchema');
  if (!schema) return ['is stated with no payload schema'];
  if (!ts.isObjectLiteralExpression(schema))
    return [`has a payload schema that ${NOT_WRITTEN_OUT}`];
  const problems: string[] = [];
  for (const member of schema.properties) {
    const name = member.name && nameOf(member.name);
    const value = ts.isPropertyAssignment(member)
      ? member.initializer
      : ts.isShorthandPropertyAssignment(member)
        ? member.name
        : undefined;
    if (name === undefined || !value) {
      problems.push(`has a payload schema that ${NOT_WRITTEN_OUT}`);
      continue;
    }
    const problem = fieldProblem(value, constants);
    if (problem) problems.push(`declares the payload field ${name}, which ${problem}`);
  }
  return problems;
}

/**
 * A payload carries references and types only (ADR-0013, BEH-063). The outbox refuses, as it
 * runs, whatever a declaration does not allow; this rule reads the declarations themselves, so
 * that none allows free text. It reads words: a declaration built by a call is not seen.
 */
export const payloadsHoldNoFreeText: Rule = {
  id: 'DEC-026',
  adr: '0013',
  description:
    'Every Domain Event is stated with a payload schema, written out where it is declared, whose every field is a reference, a code from a declared list, an administrative area code, a number, a boolean, a timestamp, or a list of one of them.',
  check(project) {
    const violations: RuleViolation[] = [];
    for (const path of project.paths.filter(mayStateEvents)) {
      for (const stated of statedEvents(path, project.read(path))) {
        for (const problem of payloadProblems(stated)) {
          violations.push({ path, message: `the event ${stated.eventType} ${problem}` });
        }
      }
    }
    return violations;
  },
  examples: {
    valid: {
      'src/shared/modules/example.ts':
        "export const NOTED = { eventType: 'example.noted', schemaVersion: 1, payloadSchema: { outcome: { kind: 'code', oneOf: ['kept', 'ended'] } } } as const;\n",
    },
    violation: {
      'src/shared/modules/example.ts':
        "export const NOTED = { eventType: 'example.noted', schemaVersion: 1, payloadSchema: { note: { kind: 'text' } } } as const;\n",
    },
  },
};
