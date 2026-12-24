import { expect, it } from 'vitest';
import { errorBody } from './platform/http/app-env';
import type { Refusal } from './platform/http/refusal';
import type { OperationalLogEntry } from './platform/operational-log';
import type { ExpectedRefusal } from './platform/transactions';

/**
 * Checked by `pnpm typecheck`: an `@ts-expect-error` is itself an error once the line below it
 * compiles, so a place that takes any string again fails the Verification Gate.
 */
const typeChecks = <T>(value: T) => value;

it('the error envelope takes only a declared error code', () => {
  expect(errorBody('SAVE_FAILED', 'Nothing was saved')).toEqual({
    error: { code: 'SAVE_FAILED', message: 'Nothing was saved' },
  });

  // @ts-expect-error a misspelt code
  errorBody('SAVE_FAILD', 'Nothing was saved');
});

it('a refusal takes only a declared error code', () => {
  typeChecks<Refusal>({ code: 'FORBIDDEN', message: 'x', status: 403 });
  typeChecks<Refusal>({
    // @ts-expect-error a misspelt code
    code: 'FORBIDEN',
    message: 'x',
    status: 403,
  });
});

it('a refusal expected of the database takes only a declared error code', () => {
  typeChecks<ExpectedRefusal>({ matches: /x/, code: 'STATUS_CHANGED', message: 'x' });
  typeChecks<ExpectedRefusal>({
    matches: /x/,
    // @ts-expect-error a misspelt code
    code: 'STATUS_CHANGD',
    message: 'x',
  });
});

it('an Operational Log entry takes only a declared error code', () => {
  const entry = { level: 'error', message: 'x', correlationId: 'x' } as const;
  typeChecks<OperationalLogEntry>({ ...entry, code: 'SCHEDULED_JOB_FAILED' });
  typeChecks<OperationalLogEntry>({
    ...entry,
    // @ts-expect-error a misspelt code
    code: 'SCHEDULED_JOB_FAILD',
  });
});
