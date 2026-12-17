import type { Context } from 'hono';
import { REGISTRATION_STATUS_CHANGED } from '@shared/modules/registry';
import type { RegistrationStatus } from '@shared/schemas/person';
import type { AppEnv } from '../../../platform/http/app-env';
import type { Refusal } from '../../../platform/http/refusal';
import { effectiveTimeOn, thaiDateOf } from '../../../platform/thai-calendar';
import { effectiveDateOf, FUTURE_DATE, REASON_REQUIRED, recordedBy } from './person-operation';
import {
  REGISTRATION_STATUS_CHANGED_MEANWHILE,
  registrationStatusStatement,
  registrationStatusVersions,
  type RegistrationStatusVersion,
  type StatusOperation,
} from './registration-status-repository';

/** A status follows the one before it: it never takes effect ahead of it. */
const BEFORE_CURRENT_STATUS = {
  code: 'BEFORE_CURRENT_STATUS',
  message: 'A Registration Status is dated on or after the day the current one took effect',
  status: 422,
} as const;

/** A change of Registration Status someone asks for: to what, by which operation, from when and why. */
interface StatusChange {
  /** The status it was decided on: one that changed since is never overwritten unseen. */
  from: RegistrationStatus;
  status: RegistrationStatus;
  operation: StatusOperation;
  effectiveDate: string;
  reason: string;
}

/**
 * What every operation that changes a Registration Status writes (ADR-0008): the next version
 * with its date, reason and recorder, and the Domain Event; or why it is refused.
 */
export async function statusChangeOf(
  c: Context<AppEnv>,
  personId: string,
  { from, status, operation, effectiveDate, reason: stated }: StatusChange,
): Promise<
  | {
      next: RegistrationStatusVersion;
      reason: string;
      statement: D1PreparedStatement;
      event: D1PreparedStatement;
    }
  | { refusal: Refusal }
> {
  const reason = stated.trim();
  if (reason === '') return { refusal: { ...REASON_REQUIRED, target: personId } };
  if (effectiveDateOf(c, effectiveDate) === null) {
    return { refusal: { ...FUTURE_DATE, target: personId } };
  }
  const current = (await registrationStatusVersions(c.env.DB, personId)).at(-1);
  if (current?.status !== from) {
    const { code, message } = REGISTRATION_STATUS_CHANGED_MEANWHILE;
    return { refusal: { code, message, status: 409, target: personId } };
  }
  if (effectiveDate < thaiDateOf(current.effectiveFrom)) {
    return { refusal: { ...BEFORE_CURRENT_STATUS, target: personId } };
  }
  const next = {
    version: current.version + 1,
    status,
    effectiveFrom: effectiveTimeOn(effectiveDate, c.var.now(), current.effectiveFrom),
    source: operation,
    reason,
    ...recordedBy(c),
  };
  return {
    next,
    reason,
    statement: registrationStatusStatement(c.env.DB, personId, next),
    event: c.var.outbox.event({
      ...REGISTRATION_STATUS_CHANGED,
      aggregateId: personId,
      aggregateVersion: next.version,
      payload: { registrationStatus: status },
    }),
  };
}
