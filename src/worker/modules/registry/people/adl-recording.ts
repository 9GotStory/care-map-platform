import type { Context } from 'hono';
import { ADL_CRITERIA_BY_VERSION } from '@shared/modules/adl-criteria';
import { ADL_ASSESSMENT_RECORDED } from '@shared/modules/registry';
import type { RecordAdlAssessment } from '@shared/schemas/adl';
import type { AppEnv } from '../../../platform/http/app-env';
import type { Refusal } from '../../../platform/http/refusal';
import { assessmentCount, assessmentStatement, currentAssessment } from './adl-repository';
import { effectiveDateOf, FUTURE_DATE, recordedBy } from './person-operation';

/** A new ADL Assessment, ready to be saved, and whether it will be the Current Assessment. */
export interface AssessmentToRecord {
  assessmentId: string;
  isCurrent: boolean;
  statement: D1PreparedStatement;
  event: D1PreparedStatement;
}

/**
 * The ADL Assessment a request records (#15), on its own or with a Return to Active (#22); or why
 * it is refused. The memberships that follow from it are for the operation that records it.
 */
export async function assessmentToRecord(
  c: Context<AppEnv>,
  personId: string,
  input: RecordAdlAssessment,
): Promise<AssessmentToRecord | { refusal: Refusal }> {
  if (effectiveDateOf(c, input.carriedOutOn) === null) return { refusal: FUTURE_DATE };
  if (ADL_CRITERIA_BY_VERSION[input.criteriaVersion] === undefined) {
    return {
      refusal: {
        code: 'CRITERIA_VERSION_UNKNOWN',
        message: 'The registry holds no Assessment Criteria of this version',
        status: 422,
      },
    };
  }
  const before = await currentAssessment(c.env.DB, personId);
  const recorded = recordedBy(c);
  const assessmentId = c.var.newId();
  return {
    assessmentId,
    // Current unless one already counting was carried out later.
    isCurrent: before === null || input.carriedOutOn >= before.carriedOutOn,
    statement: assessmentStatement(c.env.DB, {
      ...input,
      assessmentId,
      personId,
      assessor:
        input.assessor.kind === 'account'
          ? { kind: 'account', userId: recorded.recordedBy }
          : { kind: 'named', name: input.assessor.name },
      ...recorded,
    }),
    event: c.var.outbox.event({
      ...ADL_ASSESSMENT_RECORDED,
      aggregateId: personId,
      aggregateVersion: (await assessmentCount(c.env.DB, personId)) + 1,
      payload: {},
    }),
  };
}
