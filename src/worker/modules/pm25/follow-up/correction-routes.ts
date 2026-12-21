import { zValidator } from '@hono/zod-validator';
import { PM25_MODULE } from '@shared/modules/pm25';
import { correctFollowUpSchema } from '@shared/schemas/pm25-follow-up';
import { Hono } from 'hono';
import { recordingUnit } from '../../../platform/accounts/recording-unit';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse } from '../../../platform/http/refusal';
import { commitChange } from '../../../platform/transactions';
import { registryContractOf } from '../../registry/public-contract';
import type { DeclaredCriteria } from '../criteria/criteria';
import { MONITORING_ACTIONS, PM25_PERMISSIONS } from '../permissions';
import { ALREADY_CORRECTED, followUpInReach } from './follow-up-in-reach';
import { checkedValues, EPISODE_NOT_OPEN } from './follow-up-values';
import {
  contentStatements,
  correctionStatement,
  monitoringRecordStatement,
  referralStatement,
} from './monitoring-record-repository';

const CORRECT = { moduleId: PM25_MODULE.moduleId, action: MONITORING_ACTIONS.correct };

/**
 * Putting a mistaken follow-up right with a reason (Spec #3 story 52): the correction is a record
 * of its own, and the one it corrects is kept as it was. Made within the open episode; a
 * correction once the episode closed comes with #51.
 */
export const correctionRoutes = (criteria: DeclaredCriteria) =>
  new Hono<AppEnv>().post(
    '/',
    requirePermission(PM25_PERMISSIONS, MONITORING_ACTIONS.correct, CORRECT, [
      'identity',
      'care',
      'health',
    ]),
    checkedBody(correctFollowUpSchema, CORRECT),
    zValidator('json', correctFollowUpSchema),
    async (c) => {
      const { correction: recordId, record: handle, reason, ...sent } = c.req.valid('json');
      const found = await followUpInReach(c, handle);
      if ('refusal' in found) return refuse(c, CORRECT, found.refusal);
      const { followUp, responsibleUnit } = found;
      const target = followUp.personId;
      if (followUp.corrected) return refuse(c, CORRECT, { ...ALREADY_CORRECTED, target });
      if (followUp.episodeStatus !== 'confirmed' || followUp.episodeDecidedAt === null) {
        return refuse(c, CORRECT, { ...EPISODE_NOT_OPEN, target });
      }
      const now = c.var.now();
      const values = checkedValues(sent, {
        criteria,
        configuration: c.var.configuration,
        units: await registryContractOf(c).serviceUnitNames(c.var.authorization),
        now,
        // What took effect when it did stays so, unless the correction says otherwise.
        defaultEffectiveAt: Date.parse(followUp.effectiveAt),
        episodeConfirmedAt: followUp.episodeDecidedAt,
      });
      if ('refusal' in values) return refuse(c, CORRECT, { ...values.refusal, target });
      const { content, referral, ...how } = values;
      await commitChange(c.env.DB, {
        changes: [
          monitoringRecordStatement(c.env.DB, {
            recordId,
            episodeId: followUp.episodeId,
            personId: followUp.personId,
            ...how,
            enteredAt: new Date(now).toISOString(),
            enteredBy: c.var.account.userId,
            serviceUnitId: recordingUnit(c.var.account, responsibleUnit),
          }),
          ...contentStatements(c.env.DB, recordId, content),
          ...(referral ? [referralStatement(c.env.DB, recordId, referral)] : []),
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
          // Two at once: the second finds the record already corrected.
          {
            matches: /UNIQUE constraint failed: pm25_monitoring_correction\.corrects_record_id/,
            ...ALREADY_CORRECTED,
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
