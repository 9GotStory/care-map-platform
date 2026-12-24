import type { Context } from 'hono';
import { displayNamesOf } from '../../../platform/accounts/account-repository';
import { recordedStampOf, type RecordedMoment } from '../../../platform/accounts/recorded-stamp';
import type { AppEnv } from '../../../platform/http/app-env';
import { registryContractOf } from '../../registry/public-contract';
import { versionsInForce, type DeclaredCriteria } from '../criteria/criteria';
import { followUpHistoryOf, type FollowUpValues } from '../follow-up/monitoring-record-repository';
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
  {
    personId,
    criteriaInForce,
    acceptedEntries,
    deviceEntries,
    current,
    earlier,
    standing,
  }: PersonMonitoring,
) {
  const history = await followUpHistoryOf(c.env.DB, personId);
  const [names, units] = await Promise.all([
    displayNamesOf(c.env.DB, [
      ...[...(current ? [current] : []), ...earlier].flatMap(({ started, ended }) =>
        ended && 'enteredBy' in ended ? [started.enteredBy, ended.enteredBy] : [started.enteredBy],
      ),
      ...history.flatMap(({ recorded, outcome, corrections }) => [
        recorded.enteredBy,
        ...(outcome ? [outcome.enteredBy] : []),
        ...corrections.map(({ corrected }) => corrected.enteredBy),
      ]),
    ]),
    registryContractOf(c).serviceUnitNames(c.var.authorization),
  ]);
  const stampOf = (moment: RecordedMoment) => recordedStampOf(moment, names, units);
  const referralView = ({ serviceUnitId, other }: NonNullable<FollowUpValues['referral']>) => ({
    destination:
      serviceUnitId === null
        ? { kind: 'other' as const, description: other }
        : {
            kind: 'service_unit' as const,
            serviceUnitId,
            name: units.find((unit) => unit.serviceUnitId === serviceUnitId)?.name ?? null,
          },
  });
  const valuesView = ({ channel, result, advice, measures, screening }: FollowUpValues) => ({
    channel,
    result,
    advice,
    measures,
    screening,
  });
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
  const endView = (ended: NonNullable<Enrollment['ended']>) => {
    if ('reason' in ended) {
      return { ended: stampOf(ended), endReason: ended.reason, endedBecause: null };
    }
    // Nobody recorded it, so nobody is named: only what the registry said, and when.
    const { because, ...when } = ended;
    return { ended: when, endReason: null, endedBecause: because };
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
    followUps: await Promise.all(
      history.map(
        async ({
          recordId,
          episodeId,
          episodeName,
          episodeOpen,
          values,
          recorded,
          outcome,
          corrections,
        }) => ({
          // Names this follow-up when its referral's outcome is recorded, or it is corrected.
          handle: await c.var.handles.issue('monitoring-record', recordId),
          // Corrected here only while it is open; once closed, that is #51's.
          episode: { episodeId, name: episodeName, open: episodeOpen },
          ...valuesView(values),
          referral: values.referral && {
            ...referralView(values.referral),
            outcome: outcome && {
              outcome: outcome.outcome,
              // Recorded once the episode had closed: person-level history, not a correction.
              afterClose: outcome.afterClose,
              recorded: stampOf(outcome),
            },
          },
          recorded: stampOf(recorded),
          // Each kept as it was, with what it replaced (story 52).
          corrections: corrections.map(({ reason, corrected, replaced }) => ({
            reason,
            recorded: stampOf(corrected),
            replaced: {
              ...valuesView(replaced),
              referral: replaced.referral && referralView(replaced.referral),
              effectiveAt: replaced.effectiveAt,
            },
          })),
        }),
      ),
    ),
    earlier: earlier.flatMap((enrollment) =>
      enrollment.ended ? [{ ...viewOf(enrollment), ...endView(enrollment.ended) }] : [],
    ),
  };
}
