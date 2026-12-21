import { zValidator } from '@hono/zod-validator';
import { PM25_MODULE } from '@shared/modules/pm25';
import { endMonitoringSchema, enrollSchema } from '@shared/schemas/pm25-monitoring';
import { Hono, type Context } from 'hono';
import type { RecordedMoment } from '../../../platform/accounts/recorded-stamp';
import { recordingUnit } from '../../../platform/accounts/recording-unit';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import type { ProtectedField } from '../../../platform/authorization/authorization';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { effectiveTimeOn, thaiDateOf, todayInThailand } from '../../../platform/thai-calendar';
import { commitChange } from '../../../platform/transactions';
import type { DeclaredCriteria } from '../criteria/criteria';
import { registryContractOf } from '../../registry/public-contract';
import { MONITORING_ACTIONS, PM25_PERMISSIONS } from '../permissions';
import { endStatement, enrollStatement } from './enrollment-repository';
import { monitoringView } from './monitoring-view';
import {
  personMonitoring,
  type EnrollingStanding,
  type PersonMonitoring,
} from './person-monitoring';

const action = (name: string): AuditedAction => ({ moduleId: PM25_MODULE.moduleId, action: name });

const VIEW = action(MONITORING_ACTIONS.view);
const ENROLL = action(MONITORING_ACTIONS.enroll);
const END = action(MONITORING_ACTIONS.end);

/** Who the Person is to the registry, whose they are, and the health facts a reason is cited from. */
const FIELDS: readonly ProtectedField[] = ['identity', 'care', 'health'];

/** What a refused or unknown handle gets: nothing that says whether a Person exists. */
const PERSON_NOT_FOUND = {
  code: 'PERSON_NOT_FOUND',
  message: 'No such Person in reach',
  status: 404,
} as const satisfies Refusal;

/**
 * What the Audit Log holds when the Person themselves is why: never whether they died, left or
 * rely on no accepted device, which those who read the log may not be allowed to know (BEH-050).
 */
const NOT_ENROLLABLE = 'NOT_ENROLLABLE';

const REASON_NOT_ACCEPTED: Refusal = {
  code: 'REASON_NOT_ACCEPTED',
  message: 'The criteria in force do not accept this reason',
  status: 422,
  auditedAs: NOT_ENROLLABLE,
};

const ALREADY_ENROLLED = {
  code: 'ALREADY_ENROLLED',
  message: 'The Person is already under Individual Monitoring',
  status: 409,
} as const satisfies Refusal;

/** Why nobody can enrol the Person, whatever reason is cited. */
const CLOSED: Record<Extract<EnrollingStanding, { open: false }>['because'], Refusal> = {
  already_enrolled: ALREADY_ENROLLED,
  person_not_active: {
    code: 'PERSON_NOT_ACTIVE',
    message: 'Only an Active Person is enrolled',
    status: 409,
    auditedAs: NOT_ENROLLABLE,
  },
  person_deceased: {
    code: 'PERSON_DECEASED',
    message: 'A Deceased Person is not enrolled',
    status: 409,
    auditedAs: NOT_ENROLLABLE,
  },
  no_approved_criteria: {
    code: 'NO_APPROVED_CRITERIA',
    message: 'No Enrollment Criteria are approved',
    status: 409,
  },
  not_eligible: REASON_NOT_ACCEPTED,
};

const FUTURE_DATE: Refusal = {
  code: 'FUTURE_DATE',
  message: 'Nothing is recorded as happening after today',
  status: 422,
};

const BEFORE_REASON: Refusal = {
  code: 'BEFORE_REASON',
  message: 'It begins on or after the day the cited reason did',
  status: 422,
};

const BEFORE_LAST_END: Refusal = {
  code: 'BEFORE_LAST_END',
  message: 'It begins on or after the day the last one ended',
  status: 422,
};

const BEFORE_START: Refusal = {
  code: 'BEFORE_START',
  message: 'An end is dated on or after the day it began',
  status: 422,
};

const ENROLLMENT_NOT_FOUND: Refusal = {
  code: 'ENROLLMENT_NOT_FOUND',
  message: 'No such enrollment of this Person',
  status: 404,
};

const ALREADY_ENDED = {
  code: 'ALREADY_ENDED',
  message: 'This enrollment was already ended',
  status: 409,
} as const satisfies Refusal;

/**
 * When something happened on the day stated, or today, and for whom this account records it:
 * never after today, nor before anything it follows.
 */
function momentOf(
  c: Context<AppEnv>,
  { responsibleUnit }: PersonMonitoring,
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

/**
 * Individual Monitoring of one Person (Spec #3 stories 56–62), started and ended from their page.
 * Neither writes a Domain Event: the Spec names none, and no other Module turns on it.
 */
export const monitoringRoutes = (criteria: DeclaredCriteria) => {
  /** The Person of the path, in reach, or the refusal that names them to the Audit Log alone. */
  const monitoredPerson = async (
    c: Context<AppEnv>,
  ): Promise<{ person: PersonMonitoring } | { refusal: Refusal }> => {
    const personId = await c.var.handles.resolve('person', c.req.param('handle') ?? '');
    const person = personId ? await personMonitoring(c, criteria, personId) : null;
    return person ? { person } : { refusal: { ...PERSON_NOT_FOUND, target: personId } };
  };
  return new Hono<AppEnv>()
    .get(
      '/:handle/monitoring',
      requirePermission(PM25_PERMISSIONS, MONITORING_ACTIONS.view, VIEW, FIELDS),
      async (c) => {
        const found = await monitoredPerson(c);
        if ('refusal' in found) return refuse(c, VIEW, found.refusal);
        const { person } = found;
        // A protected read is recorded before anything is returned (ADR-0029).
        await c.var.audit.record({ ...VIEW, outcome: 'granted', targetReference: person.personId });
        c.header('Cache-Control', 'no-store');
        return c.json(await monitoringView(c, criteria, person));
      },
    )
    .post(
      '/:handle/monitoring',
      requirePermission(PM25_PERMISSIONS, MONITORING_ACTIONS.enroll, ENROLL, FIELDS),
      checkedBody(enrollSchema, ENROLL),
      zValidator('json', enrollSchema),
      async (c) => {
        const found = await monitoredPerson(c);
        if ('refusal' in found) return refuse(c, ENROLL, found.refusal);
        const { personId, criteriaInForce, acceptedEntries, earlier, standing } = found.person;
        if (!standing.open) {
          return refuse(c, ENROLL, { ...CLOSED[standing.because], target: personId });
        }
        const { reason, effectiveDate } = c.req.valid('json');
        const reasonEntryId = await c.var.handles.resolve('device-dependency', reason);
        const cited = acceptedEntries.find(({ entryId }) => entryId === reasonEntryId);
        if (!cited || !criteriaInForce) {
          return refuse(c, ENROLL, { ...REASON_NOT_ACCEPTED, target: personId });
        }
        const started = momentOf(c, found.person, effectiveDate, [
          { instant: cited.since, refusal: BEFORE_REASON },
          ...earlier.flatMap(({ ended }) =>
            ended ? [{ instant: ended.effectiveAt, refusal: BEFORE_LAST_END }] : [],
          ),
        ]);
        if ('refusal' in started)
          return refuse(c, ENROLL, { ...started.refusal, target: personId });
        const guard = await registryContractOf(c).newReferences(c.var.authorization, {
          personIds: [personId],
        });
        await commitChange(c.env.DB, {
          changes: [
            ...guard.changes,
            enrollStatement(c.env.DB, personId, {
              enrollmentId: c.var.newId(),
              criteriaVersion: criteriaInForce.version,
              reasonEntryId: cited.entryId,
              started,
            }),
          ],
          audit: c.var.audit,
          entry: { ...ENROLL, outcome: 'granted', targetReference: personId },
          refusals: [
            ...guard.refusals,
            // Two at once: the second finds the first already written.
            {
              matches: /UNIQUE constraint failed: pm25_enrollment\.person_id/,
              ...ALREADY_ENROLLED,
            },
          ],
        });
        return c.json({ enrolled: true as const }, 201);
      },
    )
    .post(
      '/:handle/monitoring/end',
      requirePermission(PM25_PERMISSIONS, MONITORING_ACTIONS.end, END, FIELDS),
      checkedBody(endMonitoringSchema, END),
      zValidator('json', endMonitoringSchema),
      async (c) => {
        const found = await monitoredPerson(c);
        if ('refusal' in found) return refuse(c, END, found.refusal);
        const { personId, current, earlier } = found.person;
        const { enrollment, reason, effectiveDate } = c.req.valid('json');
        const enrollmentId = await c.var.handles.resolve('monitoring-enrollment', enrollment);
        if (earlier.some((each) => each.enrollmentId === enrollmentId)) {
          return refuse(c, END, { ...ALREADY_ENDED, target: personId });
        }
        if (current?.enrollmentId !== enrollmentId || !current) {
          return refuse(c, END, { ...ENROLLMENT_NOT_FOUND, target: personId });
        }
        const ended = momentOf(c, found.person, effectiveDate, [
          { instant: current.started.effectiveAt, refusal: BEFORE_START },
        ]);
        if ('refusal' in ended) return refuse(c, END, { ...ended.refusal, target: personId });
        const guard = await registryContractOf(c).newReferences(c.var.authorization, {
          personIds: [personId],
        });
        await commitChange(c.env.DB, {
          changes: [
            ...guard.changes,
            endStatement(c.env.DB, current.enrollmentId, { ...ended, reason }),
          ],
          audit: c.var.audit,
          // The reason stays in the Module: it is free text, and may say something of health.
          entry: { ...END, outcome: 'granted', targetReference: personId },
          refusals: [
            ...guard.refusals,
            { matches: /the PM2\.5 enrollment was already ended/, ...ALREADY_ENDED },
          ],
        });
        return c.json({ ended: true as const });
      },
    );
};

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type MonitoringRoutes = ReturnType<typeof monitoringRoutes>;
