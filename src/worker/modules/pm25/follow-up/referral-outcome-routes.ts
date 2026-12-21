import { zValidator } from '@hono/zod-validator';
import { PM25_MODULE } from '@shared/modules/pm25';
import { recordReferralOutcomeSchema } from '@shared/schemas/pm25-follow-up';
import { Hono } from 'hono';
import { recordingUnit } from '../../../platform/accounts/recording-unit';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { commitChange } from '../../../platform/transactions';
import { registryContractOf } from '../../registry/public-contract';
import { MONITORING_ACTIONS, PM25_PERMISSIONS } from '../permissions';
import { allDeclared, listsInForce } from './declared-follow-up-options';
import { followUpInReach, HISTORY_FIELDS } from './follow-up-in-reach';
import { effectiveTimeOf, OPTION_NOT_DECLARED } from './follow-up-values';
import { referralOutcomeStatement } from './monitoring-record-repository';

const RECORD_OUTCOME = { moduleId: PM25_MODULE.moduleId, action: MONITORING_ACTIONS.recordOutcome };

const NOT_REFERRED: Refusal = {
  code: 'NOT_REFERRED',
  message: 'This follow-up referred nobody',
  status: 409,
};

const OUTCOME_ALREADY_RECORDED = {
  code: 'OUTCOME_ALREADY_RECORDED',
  message: "This referral's outcome was already recorded",
  status: 409,
} as const satisfies Refusal;

const EFFECTIVE_BEFORE_REFERRAL: Refusal = {
  code: 'EFFECTIVE_BEFORE_REFERRAL',
  message: 'An outcome took effect once the referral was made',
  status: 422,
};

/**
 * What became of a referral (Spec #3 story 49), recorded later in the same history: within the
 * episode or after it closed, as person-level history and never as a correction of it.
 */
export const referralOutcomeRoutes = new Hono<AppEnv>().post(
  '/',
  requirePermission(
    PM25_PERMISSIONS,
    MONITORING_ACTIONS.recordOutcome,
    RECORD_OUTCOME,
    HISTORY_FIELDS,
  ),
  checkedBody(recordReferralOutcomeSchema, RECORD_OUTCOME),
  zValidator('json', recordReferralOutcomeSchema),
  async (c) => {
    const body = c.req.valid('json');
    const found = await followUpInReach(c, body.referral);
    if ('refusal' in found) return refuse(c, RECORD_OUTCOME, found.refusal);
    const { followUp, responsibleUnit } = found;
    const target = followUp.personId;
    if (!followUp.referral) return refuse(c, RECORD_OUTCOME, { ...NOT_REFERRED, target });
    if (followUp.outcomeRecorded) {
      return refuse(c, RECORD_OUTCOME, { ...OUTCOME_ALREADY_RECORDED, target });
    }
    const { lists, referralOutcomes } = listsInForce(c.var.configuration);
    if (!lists || !allDeclared([body.outcome], referralOutcomes)) {
      return refuse(c, RECORD_OUTCOME, { ...OPTION_NOT_DECLARED, target });
    }
    const now = c.var.now();
    const effectiveAt = effectiveTimeOf(body.effectiveAt, {
      now,
      byDefault: now,
      notBefore: { instant: followUp.effectiveAt, refusal: EFFECTIVE_BEFORE_REFERRAL },
    });
    if (typeof effectiveAt !== 'number') {
      return refuse(c, RECORD_OUTCOME, { ...effectiveAt.refusal, target });
    }
    const guard = await registryContractOf(c).newReferences(c.var.authorization, {
      personIds: [target],
    });
    await commitChange(c.env.DB, {
      changes: [
        ...guard.changes,
        referralOutcomeStatement(c.env.DB, followUp.recordId, {
          outcome: body.outcome,
          listsVersion: lists.version,
          effectiveAt: new Date(effectiveAt).toISOString(),
          enteredAt: new Date(now).toISOString(),
          enteredBy: c.var.account.userId,
          serviceUnitId: recordingUnit(c.var.account, responsibleUnit),
        }),
      ],
      audit: c.var.audit,
      // The outcome stays in the Module: it says something of the Person's health.
      entry: { ...RECORD_OUTCOME, outcome: 'granted', targetReference: target },
      refusals: [
        ...guard.refusals,
        // Two at once: the second finds the first already written.
        {
          matches: /UNIQUE constraint failed: pm25_referral_outcome\.record_id/,
          ...OUTCOME_ALREADY_RECORDED,
        },
      ],
    });
    return c.json({ recorded: true as const }, 201);
  },
);

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type ReferralOutcomeRoutes = typeof referralOutcomeRoutes;
