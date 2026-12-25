import type { Context } from 'hono';
import type { RecordedMoment } from '../../../platform/accounts/recorded-stamp';
import { recordingUnit } from '../../../platform/accounts/recording-unit';
import type { AppEnv } from '../../../platform/http/app-env';
import type { Refusal } from '../../../platform/http/refusal';
import { effectiveTimeOn, thaiDateOf, todayInThailand } from '../../../platform/thai-calendar';
import type { DeclaredCriteria } from '../criteria/criteria';
import { personMonitoring, type PersonMonitoring } from './person-monitoring';

/** What a refused or unknown handle gets: nothing that says whether a Person exists. */
const PERSON_NOT_FOUND = {
  code: 'PERSON_NOT_FOUND',
  message: 'No such Person in reach',
  status: 404,
} as const satisfies Refusal;

const FUTURE_DATE: Refusal = {
  code: 'FUTURE_DATE',
  message: 'Nothing is recorded as happening after today',
  status: 422,
};

/** The Person of the path, in reach, or the refusal that names them to the Audit Log alone. */
export async function monitoredPerson(
  c: Context<AppEnv>,
  criteria: DeclaredCriteria,
): Promise<{ person: PersonMonitoring } | { refusal: Refusal }> {
  const personId = await c.var.handles.resolve('person', c.req.param('handle') ?? '');
  const person = personId ? await personMonitoring(c, criteria, personId) : null;
  return person ? { person } : { refusal: { ...PERSON_NOT_FOUND, target: personId } };
}

/**
 * When something happened on the day stated, or today, and for whom this account records it:
 * never after today, nor before anything it follows.
 */
export function momentOf(
  c: Context<AppEnv>,
  { responsibleUnit }: Pick<PersonMonitoring, 'responsibleUnit'>,
  statedDate: string | undefined,
  follows: readonly { instant: string; refusal: Refusal }[],
): RecordedMoment | { refusal: Refusal } {
  const now = c.var.now();
  const today = todayInThailand(now);
  const date = statedDate ?? today;
  if (date > today) return { refusal: FUTURE_DATE };
  const broken = follows.find(({ instant }) => date < thaiDateOf(instant));
  if (broken) return { refusal: broken.refusal };
  const latest = follows
    .map(({ instant }) => instant)
    .sort()
    .at(-1);
  return {
    effectiveAt: effectiveTimeOn(date, now, latest),
    enteredAt: new Date(now).toISOString(),
    enteredBy: c.var.account.userId,
    serviceUnitId: recordingUnit(c.var.account, responsibleUnit),
  };
}
