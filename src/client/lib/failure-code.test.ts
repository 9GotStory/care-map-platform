import { expect, it } from 'vitest';
import { failureCode, saveOutcomeOf, type RefusalReasons, type Refusals } from './failure-code';

const failedWith = (code: string) => Object.assign(new Error('x'), { code });

/**
 * The `@ts-expect-error` lines are checked by `pnpm typecheck`: each is itself an error once the
 * line below it compiles.
 */
it("takes a feature's reason only for a code the server can give", () => {
  const reasons: RefusalReasons = {
    EVENT_CLOSED: 'ปิดแล้ว',
    // @ts-expect-error a code the server does not give
    EVENT_SHUT: 'ปิดแล้ว',
  };
  const refusals: Refusals = {
    // @ts-expect-error a code the server does not give
    EVENT_SHUT: 'ปิดแล้ว',
  };
  const undeclared: RefusalReasons = {
    // @ts-expect-error what the client reads for any other code is not one the server gives
    UNDECLARED_CODE: 'ปิดแล้ว',
  };

  expect([refusals, undeclared]).toHaveLength(2);
  expect(saveOutcomeOf(failedWith('EVENT_CLOSED'), reasons)).toEqual({
    saved: 'no',
    reason: 'ปิดแล้ว',
  });
});

it('reads a code the Worker does not declare as undeclared, so nothing was saved', () => {
  const failure = failedWith('A_NEWER_WORKERS_CODE');

  expect(failureCode(failure)).toBe('UNDECLARED_CODE');
  expect(saveOutcomeOf(failure, { EVENT_CLOSED: 'ปิดแล้ว' })).toEqual({
    saved: 'no',
    reason: 'ระบบขัดข้องชั่วคราว',
  });
});

it('compares a failure only with codes the Worker declares', () => {
  const code = failureCode(failedWith('EVENT_CLOSED'));

  expect(code === 'EVENT_CLOSED').toBe(true);
  // @ts-expect-error a code the server does not give
  expect(code === 'EVENT_SHUT').toBe(false);
});

it('leaves a save that got no answer unknown', () => {
  expect(saveOutcomeOf(new Error('x'), {})).toEqual({ saved: 'unknown' });
});
