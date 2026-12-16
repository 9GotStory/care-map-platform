import type { Context } from 'hono';
import { displayNamesOf } from '../../../platform/accounts/account-repository';
import { recordedStampOf, type RecordedMoment } from '../../../platform/accounts/recorded-stamp';
import type { AppEnv } from '../../../platform/http/app-env';
import { registryContractOf } from '../../registry/public-contract';
import { versionsInForce, type DeclaredCriteria } from '../criteria/criteria';
import type { Enrollment } from './enrollment-repository';
import type { PersonMonitoring } from './person-monitoring';

/**
 * The PM2.5 section of the person page (Spec #3 stories 59, 61 and 62): the criteria, whether
 * the Person meets them, whether they are enrolled, each a fact of its own. No level of risk is
 * given: none exists until a Hazard Risk Assessment is approved (OI-26).
 */
export async function monitoringView(
  c: Context<AppEnv>,
  criteria: DeclaredCriteria,
  { criteriaInForce, acceptedEntries, deviceEntries, current, earlier, standing }: PersonMonitoring,
) {
  const [names, units] = await Promise.all([
    displayNamesOf(
      c.env.DB,
      [...(current ? [current] : []), ...earlier].flatMap(({ started, ended }) =>
        ended ? [started.enteredBy, ended.enteredBy] : [started.enteredBy],
      ),
    ),
    registryContractOf(c).serviceUnitNames(c.var.authorization),
  ]);
  const stampOf = (moment: RecordedMoment) => recordedStampOf(moment, names, units);
  const viewOf = ({ criteriaVersion, reasonEntryId, started }: Enrollment) => {
    const cited = deviceEntries.find(({ entryId }) => entryId === reasonEntryId);
    return {
      criteria: {
        version: criteriaVersion,
        synthetic:
          criteria.enrollment.find(({ version }) => version === criteriaVersion)?.synthetic ?? null,
      },
      // As the registry holds it now; null if it no longer does.
      reason: cited ? { device: cited.device, since: cited.since, until: cited.until } : null,
      started: stampOf(started),
    };
  };
  const eligibility = async () => {
    // Without criteria nothing says whether they are eligible, so neither does this.
    if (criteriaInForce === null) return { state: 'no_approved_criteria' as const };
    if (acceptedEntries.length === 0) return { state: 'not_eligible' as const };
    const reasons = acceptedEntries.map(async ({ entryId, device, since }) => ({
      handle: await c.var.handles.issue('device-dependency', entryId),
      device,
      since,
    }));
    return { state: 'eligible' as const, reasons: await Promise.all(reasons) };
  };
  return {
    approvedCriteria: versionsInForce(criteria, c.var.configuration),
    criteria: criteriaInForce && {
      version: criteriaInForce.version,
      synthetic: criteriaInForce.synthetic,
      statement: criteriaInForce.statement,
    },
    eligibility: await eligibility(),
    enrolling: standing,
    enrollment: current && {
      // Names this enrollment when it is ended.
      handle: await c.var.handles.issue('monitoring-enrollment', current.enrollmentId),
      ...viewOf(current),
    },
    earlier: earlier.flatMap((enrollment) =>
      enrollment.ended
        ? [
            {
              ...viewOf(enrollment),
              ended: stampOf(enrollment.ended),
              endReason: enrollment.ended.reason,
            },
          ]
        : [],
    ),
  };
}
