import { zValidator } from '@hono/zod-validator';
import { PM25_MODULE } from '@shared/modules/pm25';
import { recordFollowUpSchema } from '@shared/schemas/pm25-follow-up';
import { Hono } from 'hono';
import { displayNamesOf } from '../../../platform/accounts/account-repository';
import { recordingUnit } from '../../../platform/accounts/recording-unit';
import type { ProtectedField } from '../../../platform/authorization/authorization';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { commitChange } from '../../../platform/transactions';
import { registryContractOf } from '../../registry/public-contract';
import { inForce, type DeclaredCriteria } from '../criteria/criteria';
import { visibleEpisode } from '../episodes/visible-episode';
import { MONITORING_ACTIONS, PM25_PERMISSIONS } from '../permissions';
import { followUpViewOf, membersOf } from './follow-up-list';
import { listsInForce } from './declared-follow-up-options';
import { standingBy } from './follow-up-state';
import { checkedFollowUp, EPISODE_NOT_OPEN, followUpStatements } from './follow-up-values';
import { recordById } from './monitoring-record-repository';

const RECORD = { moduleId: PM25_MODULE.moduleId, action: MONITORING_ACTIONS.record };

/** What it takes to find the Person on the list: who they are, whose, where, and why they are on it. */
const FIELDS: readonly ProtectedField[] = ['identity', 'residence', 'care', 'health'];

/** Unknown, out of reach, or not on the list: told apart only to the Audit Log. */
const PERSON_NOT_ON_LIST: Refusal = {
  code: 'PERSON_NOT_ON_LIST',
  message: "This Person is not on the episode's follow-up list",
  status: 404,
};

/** The client earlierSave the same ID for two different follow-ups: neither is taken for the other. */
const RECORD_ID_TAKEN = {
  code: 'RECORD_ID_TAKEN',
  message: 'This record ID names another follow-up',
  status: 409,
} as const satisfies Refusal;

/** What a follow-up is recorded by choosing from (Spec #3 stories 46–48). */
export const followUpOptionsRoutes = (criteria: DeclaredCriteria) =>
  new Hono<AppEnv>().get(
    '/',
    requirePermission(PM25_PERMISSIONS, MONITORING_ACTIONS.record, RECORD),
    async (c) => {
      const { lists, advice, measures, referralOutcomes } = listsInForce(c.var.configuration);
      const destinations = await registryContractOf(c).serviceUnitNames(c.var.authorization);
      const screening = inForce(criteria.warning_sign_screening, c.var.configuration);
      return c.json({
        // Without lists in force there is nothing to choose, and the screen says so.
        lists,
        advice,
        measures,
        referralOutcomes,
        destinations,
        // Without approved items nothing is screened, and the screen says so.
        screening: screening
          ? { version: screening.version, synthetic: screening.synthetic, items: screening.items }
          : null,
      });
    },
  );

/** Recording a follow-up within an open PM2.5 Episode (Spec #3 stories 40 and 44–55). */
export const recordRoutes = (criteria: DeclaredCriteria) =>
  new Hono<AppEnv>().post(
    '/:episodeId/follow-ups',
    requirePermission(PM25_PERMISSIONS, MONITORING_ACTIONS.record, RECORD, FIELDS),
    checkedBody(recordFollowUpSchema, RECORD),
    zValidator('json', recordFollowUpSchema),
    async (c) => {
      const { record: recordId, person, ...sent } = c.req.valid('json');
      const found = await visibleEpisode(c, c.req.param('episodeId'));
      if ('refusal' in found) return refuse(c, RECORD, found.refusal);
      const { episode } = found;
      if (episode.status !== 'confirmed' || episode.decidedAt === null) {
        return refuse(c, RECORD, { ...EPISODE_NOT_OPEN, target: episode.episodeId });
      }
      const reader = {
        db: c.env.DB,
        registry: registryContractOf(c),
        context: c.var.authorization,
      };
      const personId = await c.var.handles.resolve('person', person);
      const member = personId
        ? (await membersOf(reader, episode)).find((each) => each.personId === personId)
        : undefined;
      if (!member) return refuse(c, RECORD, { ...PERSON_NOT_ON_LIST, target: personId });
      const target = member.personId;
      const now = c.var.now();
      const [names, units, earlierSave] = await Promise.all([
        displayNamesOf(c.env.DB, [
          c.var.account.userId,
          ...member.records.map(({ enteredBy }) => enteredBy),
        ]),
        reader.registry.serviceUnitNames(reader.context),
        recordById(c.env.DB, recordId),
      ]);
      if (earlierSave) {
        // Saved before, and sent again because the answer never came back: recorded once.
        const repeat =
          earlierSave.episodeId === episode.episodeId &&
          earlierSave.personId === target &&
          earlierSave.enteredBy === c.var.account.userId &&
          earlierSave.channel === sent.channel &&
          earlierSave.result === sent.result;
        if (!repeat) return refuse(c, RECORD, { ...RECORD_ID_TAKEN, target });
        await c.var.audit.record({
          ...RECORD,
          outcome: 'granted',
          reason: 'ALREADY_RECORDED',
          targetReference: target,
        });
        return c.json({ followUp: followUpViewOf(member.followUp, names, units) }, 201);
      }
      const checked = checkedFollowUp(sent, {
        criteria,
        configuration: c.var.configuration,
        units,
        now,
        defaultEffectiveAt: now,
        episodeConfirmedAt: episode.decidedAt,
      });
      if ('refusal' in checked) return refuse(c, RECORD, { ...checked.refusal, target });
      const entered = {
        enteredAt: new Date(now).toISOString(),
        enteredBy: c.var.account.userId,
        serviceUnitId: recordingUnit(c.var.account, member.responsibleUnit),
      };
      // Worked out before the save, so that nothing after it can fail and deny it.
      const standing = standingBy([
        ...member.records,
        {
          personId: target,
          channel: checked.channel,
          result: checked.result,
          effectiveAt: checked.effectiveAt,
          ...entered,
          referralPending: checked.referral !== undefined,
        },
      ]);
      const guard = await reader.registry.newReferences(reader.context, { personIds: [target] });
      await commitChange(c.env.DB, {
        changes: [
          ...guard.changes,
          ...followUpStatements(
            c.env.DB,
            { recordId, episodeId: episode.episodeId, personId: target },
            checked,
            entered,
          ),
        ],
        audit: c.var.audit,
        entry: { ...RECORD, outcome: 'granted', targetReference: target },
        refusals: [
          ...guard.refusals,
          // Two saves of one follow-up at once: the second finds the first already written.
          {
            matches: /UNIQUE constraint failed: pm25_monitoring_record\.record_id/,
            ...RECORD_ID_TAKEN,
          },
        ],
      });
      return c.json({ followUp: followUpViewOf(standing, names, units) }, 201);
    },
  );

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type RecordRoutes = ReturnType<typeof recordRoutes>;
export type FollowUpOptionsRoutes = ReturnType<typeof followUpOptionsRoutes>;
