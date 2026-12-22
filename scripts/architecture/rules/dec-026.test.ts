import { describe, expect, it } from 'vitest';
import { verifyArchitecture, type ProjectFiles } from '../harness.ts';
import { payloadsHoldNoFreeText } from './dec-026.ts';

function check(project: ProjectFiles) {
  return verifyArchitecture({
    project,
    rules: [payloadsHoldNoFreeText],
    exceptions: [],
    today: '2026-12-22',
  });
}

const PATH = 'src/shared/modules/flood.ts';

/** One declaration of `flood.noted`, with the given text as its payload schema. */
const declaring = (payloadSchema: string) =>
  `export const NOTED = { eventType: 'flood.noted', schemaVersion: 1, payloadSchema: ${payloadSchema} } as const;\n`;

const messagesFor = (source: string, path = PATH) =>
  check({ [path]: source }).violations.map(({ message }) => message);

describe('DEC-026: a Domain Event payload is declared, and holds no free text', () => {
  it('allows a payload of no fields', () => {
    expect(check({ [PATH]: declaring('{}') }).ok).toBe(true);
  });

  it('allows every kind of field a payload may hold', () => {
    const report = check({
      [PATH]: declaring(`{
        ownerId: { kind: 'reference' },
        urgency: { kind: 'code', oneOf: ['urgent', 'routine'] },
        status: { kind: 'code', oneOf: STATUSES },
        raisedBy: { kind: 'code', from: 'module-ids' },
        itemType: { kind: 'code', from: 'data-quality-item-types' },
        count: { kind: 'number' },
        checked: { kind: 'boolean' },
        seenAt: { kind: 'timestamp' },
        village: { kind: 'area-code', level: 'village' },
        areas: { kind: 'list', of: { kind: 'area-code', level: 'subdistrict' } },
      }`),
    });
    expect(report.ok).toBe(true);
  });

  it('allows a field given by a constant of the same file', () => {
    const report = check({
      [PATH]:
        "const AREAS = { kind: 'list', of: { kind: 'area-code', level: 'subdistrict' } } as const;\n" +
        declaring('{ areas: AREAS }'),
    });
    expect(report.ok).toBe(true);
  });

  it.each([
    ['free text', "{ kind: 'text' }", "is of the kind 'text', which no payload may hold"],
    ['a field with no kind', '{ maxLength: 100 }', 'names no kind'],
    ['a code from no list', "{ kind: 'code' }", 'is a code from no list'],
    [
      'a code that is any text',
      "{ kind: 'code', oneOf: ['urgent', anything] }",
      'is a code from a list that is not only words written out',
    ],
    [
      'a code from a list no manifest declares',
      "{ kind: 'code', from: 'names' }",
      "is a code from 'names', which is not a list the manifests declare",
    ],
    [
      'an area code of no level',
      "{ kind: 'area-code', level: 'house' }",
      'is an area code of neither a subdistrict nor a village',
    ],
    [
      'a list of free text',
      "{ kind: 'list', of: { kind: 'text' } }",
      "is of the kind 'text', which no payload may hold",
    ],
    [
      'a list of lists',
      "{ kind: 'list', of: { kind: 'list', of: { kind: 'number' } } }",
      'is a list of lists',
    ],
    ['a field made by a call', 'freeText()', 'is not written out where it is declared'],
    ['a field imported from elsewhere', 'IMPORTED', 'is not written out where it is declared'],
  ])('catches %s', (_label, field, problem) => {
    expect(messagesFor(declaring(`{ note: ${field} }`))).toEqual([
      `the event flood.noted declares the payload field note, which ${problem}`,
    ]);
  });

  it('catches an event stated with no payload schema', () => {
    const source = "export const NOTED = { eventType: 'flood.noted', schemaVersion: 1 };\n";
    expect(messagesFor(source)).toEqual(['the event flood.noted is stated with no payload schema']);
  });

  it('catches a payload schema that is not written out', () => {
    expect(messagesFor(declaring('SCHEMA'))).toEqual([
      'the event flood.noted has a payload schema that is not written out where it is declared',
    ]);
  });

  it('catches a declaration with a spread, which may put another schema in place of the one written', () => {
    const source =
      "export const NOTED = { eventType: 'flood.noted', schemaVersion: 1, payloadSchema: {}, ...OTHER };\n";
    expect(messagesFor(source)).toEqual([
      'the event flood.noted is not written out where it is declared',
    ]);
  });

  it('reads a field constant as the file declares it, not as a function inside names its own', () => {
    const source =
      "const NOTE = { kind: 'text' } as const;\n" +
      "export function elsewhere() {\n  const NOTE = { kind: 'number' };\n  return NOTE;\n}\n" +
      declaring('{ note: NOTE }');
    expect(messagesFor(source)).toEqual([
      "the event flood.noted declares the payload field note, which is of the kind 'text', which no payload may hold",
    ]);
  });

  it('reads a field whose name is written in quotes', () => {
    expect(check({ [PATH]: declaring("{ 'count': { kind: 'number' } }") }).ok).toBe(true);
    expect(messagesFor(declaring("{ 'note': { kind: 'text' } }"))).toEqual([
      "the event flood.noted declares the payload field note, which is of the kind 'text', which no payload may hold",
    ]);
  });

  it('catches an event a Module file states where it raises it', () => {
    const path = 'src/worker/modules/flood/events/event-routes.ts';
    const source =
      "export const raise = (outbox: Outbox, id: string) =>\n  outbox.event({ eventType: 'flood.noted', schemaVersion: 1, aggregateId: id, aggregateVersion: 1, payload: {} });\n";
    expect(check({ [path]: source }).violations).toEqual([
      {
        ruleId: 'DEC-026',
        path,
        message: 'the event flood.noted is stated with no payload schema',
      },
    ]);
  });

  it('leaves a subscription alone, which names a type and declares nothing', () => {
    const source =
      "export const subscriptions = [{ eventType: 'registry.person-registered', handle: async () => [] }];\n";
    expect(check({ 'src/worker/modules/flood/manifest.ts': source }).ok).toBe(true);
  });

  it('leaves the test Modules alone, which declare what a test needs refused', () => {
    const source = declaring("{ note: { kind: 'text' } }");
    expect(check({ 'src/worker/outbox.test.ts': source }).ok).toBe(true);
    expect(check({ 'src/worker/test/example-module.ts': source }).ok).toBe(true);
  });
});
