import { zValidator } from '@hono/zod-validator';
import { PM25_MODULE } from '@shared/modules/pm25';
import { recordReferralOutcomeSchema } from '@shared/schemas/pm25-follow-up';
import { Hono } from 'hono';
import { recordingUnit } from '../../../platform/accounts/recording-unit';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { commitChange } from '../../../platform/transactions';
import { MONITORING_ACTIONS, PM25_PERMISSIONS } from '../permissions';
import { ALREADY_CORRECTED, followUpInReach } from './follow-up-in-reach';
import { FOLLOW_UP_LISTS } from './follow-up-lists';
import { EFFECTIVE_IN_FUTURE, OPTION_NOT_DECLARED } from './follow-up-values';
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
  requirePermission(PM25_PERMISSIONS, MONITORING_ACTIONS.recordOutcome, RECORD_OUTCOME, [
    'identity',
    'care',
    'health',
  ]),
  checkedBody(recordReferralOutcomeSchema, RECORD_OUTCOME),
  zValidator('json', recordReferralOutcomeSchema),
  async (c) => {
    const body = c.req.valid('json');
    const found = await followUpInReach(c, body.referral);
    if ('refusal' in found) return refuse(c, RECORD_OUTCOME, found.refusal);
    const { followUp, responsibleUnit } = found;
    const target = followUp.personId;
    if (followUp.corrected) return refuse(c, RECORD_OUTCOME, { ...ALREADY_CORRECTED, target });
    if (!followUp.referred) return refuse(c, RECORD_OUTCOME, { ...NOT_REFERRED, target });
    if (followUp.outcomeRecorded) {
      return refuse(c, RECORD_OUTCOME, { ...OUTCOME_ALREADY_RECORDED, target });
    }
    if (!FOLLOW_UP_LISTS.referralOutcomes.some(({ code }) => code === body.outcome)) {
      return refuse(c, RECORD_OUTCOME, { ...OPTION_NOT_DECLARED, target });
    }
    const now = c.var.now();
    const effectiveAt = body.effectiveAt === undefined ? now : Date.parse(body.effectiveAt);
    if (effectiveAt > now) return refuse(c, RECORD_OUTCOME, { ...EFFECTIVE_IN_FUTURE, target });
    if (effectiveAt < Date.parse(followUp.effectiveAt)) {
      return refuse(c, RECORD_OUTCOME, { ...EFFECTIVE_BEFORE_REFERRAL, target });
    }
    await commitChange(c.env.DB, {
      changes: [
        referralOutcomeStatement(c.env.DB, followUp.recordId, {
          outcome: body.outcome,
          listsVersion: FOLLOW_UP_LISTS.version,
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
