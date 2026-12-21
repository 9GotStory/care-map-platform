import { zValidator } from '@hono/zod-validator';
import { PM25_MODULE } from '@shared/modules/pm25';
import { correctFollowUpSchema, type Referral } from '@shared/schemas/pm25-follow-up';
import { Hono } from 'hono';
import { recordingUnit } from '../../../platform/accounts/recording-unit';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { commitChange } from '../../../platform/transactions';
import { registryContractOf } from '../../registry/public-contract';
import type { DeclaredCriteria } from '../criteria/criteria';
import { MONITORING_ACTIONS, PM25_PERMISSIONS } from '../permissions';
import { ALREADY_CORRECTED, followUpInReach, HISTORY_FIELDS } from './follow-up-in-reach';
import { checkedFollowUp, EPISODE_NOT_OPEN, followUpStatements } from './follow-up-values';
import {
  correctionById,
  correctionStatement,
  type FollowUpInLine,
} from './monitoring-record-repository';

const CORRECT = { moduleId: PM25_MODULE.moduleId, action: MONITORING_ACTIONS.correct };

/** The client earlierSave the same ID for two different corrections: neither is taken for the other. */
const CORRECTION_ID_TAKEN = {
  code: 'CORRECTION_ID_TAKEN',
  message: 'This correction ID names another record',
  status: 409,
} as const satisfies Refusal;

/** An outcome belongs to the referral it was recorded for: that referral stays as it was. */
const REFERRAL_OUTCOME_RECORDED: Refusal = {
  code: 'REFERRAL_OUTCOME_RECORDED',
  message: 'A referral whose outcome is recorded keeps its destination',
  status: 409,
};

/** Whether a correction keeps the referral as the record has it. */
const keepsReferral = (
  stood: FollowUpInLine['referral'],
  corrected: Referral | undefined,
): boolean =>
  stood !== null &&
  corrected !== undefined &&
  (corrected.kind === 'service_unit'
    ? stood.serviceUnitId === corrected.serviceUnitId
    : stood.other === corrected.description);

/**
 * Putting a mistaken follow-up right with a reason (Spec #3 story 52): the correction is a record
 * of its own, and the one it corrects is kept as it was. Made within the open episode; a
 * correction once the episode closed comes with #51.
 */
export const correctionRoutes = (criteria: DeclaredCriteria) =>
  new Hono<AppEnv>().post(
    '/',
    requirePermission(PM25_PERMISSIONS, MONITORING_ACTIONS.correct, CORRECT, HISTORY_FIELDS),
    checkedBody(correctFollowUpSchema, CORRECT),
    zValidator('json', correctFollowUpSchema),
    async (c) => {
      const { correction: recordId, record: handle, reason, ...sent } = c.req.valid('json');
      const earlierSave = await correctionById(c.env.DB, recordId);
      if (earlierSave) {
        // Saved before, and sent again because the answer never came back: recorded once.
        const corrects = await c.var.handles.resolve('monitoring-record', handle);
        const repeat =
          earlierSave.correctsRecordId === corrects &&
          earlierSave.enteredBy === c.var.account.userId;
        if (!repeat)
          return refuse(c, CORRECT, { ...CORRECTION_ID_TAKEN, target: earlierSave.personId });
        await c.var.audit.record({
          ...CORRECT,
          outcome: 'granted',
          reason: 'ALREADY_RECORDED',
          targetReference: earlierSave.personId,
        });
        return c.json({ corrected: true as const }, 201);
      }
      const found = await followUpInReach(c, handle);
      if ('refusal' in found) return refuse(c, CORRECT, found.refusal);
      const { followUp, responsibleUnit } = found;
      const target = followUp.personId;
      if (followUp.episodeStatus !== 'confirmed' || followUp.episodeDecidedAt === null) {
        return refuse(c, CORRECT, { ...EPISODE_NOT_OPEN, target });
      }
      const now = c.var.now();
      const checked = checkedFollowUp(sent, {
        criteria,
        configuration: c.var.configuration,
        units: await registryContractOf(c).serviceUnitNames(c.var.authorization),
        now,
        // What took effect when it did stays so, unless the correction says otherwise.
        defaultEffectiveAt: Date.parse(followUp.effectiveAt),
        episodeConfirmedAt: followUp.episodeDecidedAt,
      });
      if ('refusal' in checked) return refuse(c, CORRECT, { ...checked.refusal, target });
      if (followUp.outcomeRecorded && !keepsReferral(followUp.referral, checked.referral)) {
        return refuse(c, CORRECT, { ...REFERRAL_OUTCOME_RECORDED, target });
      }
      const guard = await registryContractOf(c).newReferences(c.var.authorization, {
        personIds: [target],
      });
      await commitChange(c.env.DB, {
        changes: [
          ...guard.changes,
          ...followUpStatements(
            c.env.DB,
            { recordId, episodeId: followUp.episodeId, personId: target },
            checked,
            {
              enteredAt: new Date(now).toISOString(),
              enteredBy: c.var.account.userId,
              serviceUnitId: recordingUnit(c.var.account, responsibleUnit),
            },
          ),
          correctionStatement(c.env.DB, {
            recordId,
            correctsRecordId: followUp.recordId,
            originalRecordId: followUp.originalRecordId,
            reason,
          }),
        ],
        audit: c.var.audit,
        // The reason stays in the Module: it is free text, and may say something of health.
        entry: { ...CORRECT, outcome: 'granted', targetReference: target },
        refusals: [
          ...guard.refusals,
          // Two at once: the second finds the record already corrected, or its ID taken.
          {
            matches: /UNIQUE constraint failed: pm25_monitoring_correction\.corrects_record_id/,
            ...ALREADY_CORRECTED,
          },
          {
            matches: /UNIQUE constraint failed: pm25_monitoring_record\.record_id/,
            ...CORRECTION_ID_TAKEN,
          },
          {
            matches: /a follow-up is recorded only within an open PM2\.5 Episode/,
            ...EPISODE_NOT_OPEN,
          },
        ],
      });
      return c.json({ corrected: true as const }, 201);
    },
  );

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type CorrectionRoutes = ReturnType<typeof correctionRoutes>;
