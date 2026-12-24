import { isErrorCode, type ErrorCode } from '@shared/schemas/error-code';

/**
 * A request error's code: one the Worker declares, or `UNDECLARED_CODE` for any other, such as
 * `REFUSED_BEFORE_CARE_MAP` from `okBody`, or a code of a Worker newer than this page.
 */
export type FailureCode = ErrorCode | 'UNDECLARED_CODE';

/** The server's failure code, when a request error carries one (each feature's request error does). */
export function failureCode(failure: unknown): FailureCode | undefined {
  if (!(failure instanceof Error && 'code' in failure && typeof failure.code === 'string')) {
    return undefined;
  }
  return isErrorCode(failure.code) ? failure.code : 'UNDECLARED_CODE';
}

/** Whether a request error carries one of these codes. */
export function hasCode(failure: unknown, codes: ReadonlySet<FailureCode>): boolean {
  const code = failureCode(failure);
  return code !== undefined && codes.has(code);
}

/** What else the server's answer held, when a request error kept it, for whoever can read it. */
export const failureDetails = (failure: unknown): unknown =>
  failure instanceof Error && 'details' in failure ? failure.details : undefined;

const SERVER_FAILED = 'ระบบขัดข้องชั่วคราว';
const AUDIT_UNAVAILABLE = 'ระบบบันทึกการตรวจสอบไม่พร้อม';

/**
 * What a failed save leaves behind. Every refusal carries a code (Care Map's own, or
 * `REFUSED_BEFORE_CARE_MAP` from `okBody`), so a failure without one is a save that got no
 * answer, or a 5xx without Care Map's envelope: it may have happened (PO, #26).
 */
/** A feature's reason for each refusal code its server can give. */
export type RefusalReasons = Partial<Record<FailureCode, string>>;

export type SaveOutcome = { saved: 'no'; reason: string } | { saved: 'unknown' };

/** The outcome of a failed save, with the feature's own reason for the server's code. */
export function saveOutcomeOf(failure: unknown, reasons: RefusalReasons): SaveOutcome {
  const code = failureCode(failure);
  if (code === undefined) return { saved: 'unknown' };
  const reason =
    reasons[code] ?? (code === 'AUDIT_UNAVAILABLE' ? AUDIT_UNAVAILABLE : SERVER_FAILED);
  return { saved: 'no', reason };
}

/** Failures of a read that trying again cannot mend, each with its own notice. */
export type Refusals = Partial<Record<FailureCode, string>>;

/** Whether a read was refused for good, so that nothing it once gave may stay on screen. */
export function isRefused(error: unknown, refusals: Refusals): boolean {
  const code = failureCode(error);
  return code !== undefined && refusals[code] !== undefined;
}
