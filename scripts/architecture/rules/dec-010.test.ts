import { describe, expect, it } from 'vitest';
import { verifyArchitecture, type ProjectFiles } from '../harness.ts';
import { eventsCarryTheirEnvelope } from './dec-010.ts';

function check(project: ProjectFiles) {
  return verifyArchitecture({
    project,
    rules: [eventsCarryTheirEnvelope],
    exceptions: [],
    today: '2026-12-22',
  });
}

const OUTBOX = 'src/worker/platform/outbox/outbox.ts';
const OUTBOX_AS_IT_IS =
  'export interface DomainEvent { eventType: string; schemaVersion: number; aggregateId: string; aggregateVersion: number; payload: object }\n' +
  'export interface RecordedEvent extends DomainEvent { eventId: string; occurredAt: string }\n';

const DECLARATIONS = 'src/shared/modules/flood.ts';
const declaring = (stated: string) => `export const NOTED = { ${stated}, payloadSchema: {} };\n`;

describe('DEC-010: every event carries its envelope', () => {
  it('allows the outbox event, and a declaration of a type at a version', () => {
    const report = check({
      [OUTBOX]: OUTBOX_AS_IT_IS,
      [DECLARATIONS]: declaring("eventType: 'flood.noted', schemaVersion: 2"),
    });
    expect(report.ok).toBe(true);
  });

  it.each([
    ['eventId', 'export interface RecordedEvent extends DomainEvent { occurredAt: string }\n'],
    ['occurredAt', 'export interface RecordedEvent extends DomainEvent { eventId: string }\n'],
  ])('catches an outbox event with no %s', (field, recorded) => {
    const source = OUTBOX_AS_IT_IS.split('\n')[0] + '\n' + recorded;
    expect(check({ [OUTBOX]: source }).violations).toEqual([
      { ruleId: 'DEC-010', path: OUTBOX, message: `the outbox event carries no ${field}` },
    ]);
  });

  it('catches an outbox event that lost what its Module states of it', () => {
    const source =
      'export interface DomainEvent { eventType: string; aggregateId: string }\n' +
      'export interface RecordedEvent extends DomainEvent { eventId: string; occurredAt: string }\n';
    expect(check({ [OUTBOX]: source }).violations.map(({ message }) => message)).toEqual([
      'the outbox event carries no schemaVersion',
      'the outbox event carries no aggregateVersion',
    ]);
  });

  it('cannot run when the outbox event is not where it is looked for', () => {
    expect(check({ [DECLARATIONS]: '' }).problems).toEqual([
      `DEC-010: the checker could not run: the outbox event RecordedEvent is not in ${OUTBOX}`,
    ]);
    expect(check({ [OUTBOX]: 'export interface DomainEvent { eventType: string }\n' }).ok).toBe(
      false,
    );
  });

  it.each([
    ['no schema version', "eventType: 'flood.noted'", 'states no schema version'],
    [
      'a schema version that is not a number written out',
      "eventType: 'flood.noted', schemaVersion: CURRENT",
      'states a schema version that is not a whole number from 1, written out',
    ],
    [
      'a schema version below 1',
      "eventType: 'flood.noted', schemaVersion: 0",
      'states a schema version that is not a whole number from 1, written out',
    ],
  ])('catches a declaration with %s', (_label, stated, problem) => {
    const report = check({ [OUTBOX]: OUTBOX_AS_IT_IS, [DECLARATIONS]: declaring(stated) });
    const eventType = /eventType: '([^']+)'/.exec(stated)?.[1];
    expect(report.violations).toEqual([
      { ruleId: 'DEC-010', path: DECLARATIONS, message: `the event ${eventType} ${problem}` },
    ]);
  });

  it('leaves the test Modules alone', () => {
    const report = check({
      [OUTBOX]: OUTBOX_AS_IT_IS,
      'src/worker/outbox.test.ts': declaring("eventType: 'noted'"),
    });
    expect(report.ok).toBe(true);
  });
});
