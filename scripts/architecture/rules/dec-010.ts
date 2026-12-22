import ts from 'typescript';
import type { Rule, RuleViolation } from '../harness.ts';
import { mayStateEvents, property, statedEvents } from './event-statements.ts';

/** Where the outbox says what an event is as it holds and delivers it. */
const OUTBOX = 'src/worker/platform/outbox/outbox.ts';
const RECORDED_EVENT = 'RecordedEvent';

/** What every event carries (ADR-0013). */
const ENVELOPE = [
  'eventId',
  'eventType',
  'schemaVersion',
  'aggregateId',
  'aggregateVersion',
  'occurredAt',
];

/** The fields the outbox event has: its own, and those of the interfaces of its file it extends. */
function recordedEventFields(text: string): Set<string> | undefined {
  const source = ts.createSourceFile(OUTBOX, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  const interfaces = new Map<string, ts.InterfaceDeclaration>();
  for (const statement of source.statements) {
    if (ts.isInterfaceDeclaration(statement)) interfaces.set(statement.name.text, statement);
  }
  if (!interfaces.has(RECORDED_EVENT)) return undefined;
  const fields = new Set<string>();
  const collect = (name: string, seen: Set<string>): void => {
    const declared = interfaces.get(name);
    if (!declared || seen.has(name)) return;
    seen.add(name);
    for (const member of declared.members) {
      if (ts.isPropertySignature(member) && ts.isIdentifier(member.name)) {
        fields.add(member.name.text);
      }
    }
    for (const clause of declared.heritageClauses ?? []) {
      for (const { expression } of clause.types) {
        if (ts.isIdentifier(expression)) collect(expression.text, seen);
      }
    }
  };
  collect(RECORDED_EVENT, new Set());
  return fields;
}

/** What is wrong with the version an event is stated at, if anything. */
function versionProblem(version: ts.Expression | undefined): string | undefined {
  if (!version) return 'states no schema version';
  const written = ts.isNumericLiteral(version) ? Number(version.text) : Number.NaN;
  return Number.isInteger(written) && written >= 1
    ? undefined
    : 'states a schema version that is not a whole number from 1, written out';
}

/**
 * The outbox gives an event its ID and the time it occurred, the change it describes gives its
 * aggregate, and its Module states its type and schema version (ADR-0013). So the outbox event
 * must have all six, and each declaration must state the two that are its Module's to state.
 */
export const eventsCarryTheirEnvelope: Rule = {
  id: 'DEC-010',
  adr: '0013',
  description:
    'Every event definition carries event ID, event type, schema version, aggregate ID, aggregate version and occurred-at.',
  check(project) {
    const fields = project.paths.includes(OUTBOX)
      ? recordedEventFields(project.read(OUTBOX))
      : undefined;
    // An outbox event that moved would otherwise leave the rule passing with nothing to check.
    if (!fields) throw new Error(`the outbox event ${RECORDED_EVENT} is not in ${OUTBOX}`);
    const violations: RuleViolation[] = ENVELOPE.filter((field) => !fields.has(field)).map(
      (field) => ({ path: OUTBOX, message: `the outbox event carries no ${field}` }),
    );
    for (const path of project.paths.filter(mayStateEvents)) {
      for (const { eventType, statement } of statedEvents(path, project.read(path))) {
        const problem = versionProblem(property(statement, 'schemaVersion'));
        if (problem) violations.push({ path, message: `the event ${eventType} ${problem}` });
      }
    }
    return violations;
  },
  examples: {
    valid: {
      [OUTBOX]:
        'export interface DomainEvent { eventType: string; schemaVersion: number; aggregateId: string; aggregateVersion: number }\n' +
        'export interface RecordedEvent extends DomainEvent { eventId: string; occurredAt: string }\n',
      'src/shared/modules/example.ts':
        "export const NOTED = { eventType: 'example.noted', schemaVersion: 1, payloadSchema: {} };\n",
    },
    violation: {
      [OUTBOX]:
        'export interface DomainEvent { eventType: string; schemaVersion: number; aggregateId: string; aggregateVersion: number }\n' +
        'export interface RecordedEvent extends DomainEvent { eventId: string }\n',
    },
  },
};
