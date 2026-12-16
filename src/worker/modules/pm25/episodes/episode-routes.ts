import { zValidator } from '@hono/zod-validator';
import { PM25_EPISODE_CONFIRMED, PM25_EPISODE_DISMISSED, PM25_MODULE } from '@shared/modules/pm25';
import { confirmEpisodeSchema, dismissEpisodeSchema } from '@shared/schemas/pm25-episode';
import { Hono, type Context } from 'hono';
import { displayNamesOf } from '../../../platform/accounts/account-repository';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { requirePermission } from '../../../platform/authorization/require-permission';
import { subdistrictsOf } from '../../../platform/configuration';
import type { AppEnv } from '../../../platform/http/app-env';
import { requireEventCoordinator } from '../../../platform/http/permission-guard';
import { checkedBody, refuse, type Refusal } from '../../../platform/http/refusal';
import { commitChange, type ExpectedRefusal } from '../../../platform/transactions';
import { registryContractOf } from '../../registry/public-contract';
import type { ProviderSource } from '../air-quality/provider';
import type { DeclaredCriteria } from '../criteria/criteria';
import { EPISODE_ACTIONS, mayCoordinate, maySee, PM25_PERMISSIONS } from '../permissions';
import { describeArea, namingOf } from './area';
import {
  confirmationStatements,
  DECIDED_VERSION,
  dismissalStatement,
  findEpisode,
  triggersOf,
  type EpisodeRow,
} from './episode-repository';

const action = (name: string): AuditedAction => ({ moduleId: PM25_MODULE.moduleId, action: name });

const VIEW = action(EPISODE_ACTIONS.view);
const CONFIRM = action('episode.confirm');
const DISMISS = action('episode.dismiss');

/** Said alike of an episode that never was and of one this account may not see (story 16). */
const EPISODE_NOT_FOUND = {
  code: 'EPISODE_NOT_FOUND',
  message: 'No such episode',
  status: 404,
} as const satisfies Refusal;

const SUBDISTRICT_OUT_OF_SCOPE: Refusal = {
  code: 'SUBDISTRICT_OUT_OF_SCOPE',
  message: 'A chosen subdistrict is outside the Geographic Scope',
  status: 422,
};

/** One proposal has one decision (Spec #3 story 21). */
const ALREADY_DECIDED = {
  code: 'EPISODE_ALREADY_DECIDED',
  message: 'The episode was already confirmed or dismissed',
  status: 409,
} as const satisfies Refusal;

/** Another decision came first; the database refused this one, whole. */
const DECIDED_MEANWHILE: ExpectedRefusal = {
  matches: /the PM2\.5 Episode was already decided/,
  code: ALREADY_DECIDED.code,
  message: ALREADY_DECIDED.message,
};

/** Refused, and recorded, to anyone who is not an Event Coordinator, before the body is read. */
const coordinatorOnly = (decision: AuditedAction) =>
  [
    requirePermission(PM25_PERMISSIONS, EPISODE_ACTIONS.decide, decision),
    requireEventCoordinator(decision),
  ] as const;

/**
 * The episode of the path, if this account may see it as it stands; or its refusal, which
 * reads alike for both and names to the Audit Log alone the episode that was kept back.
 */
async function visibleEpisode(
  c: Context<AppEnv>,
  episodeId: string,
): Promise<{ episode: EpisodeRow } | { refusal: Refusal }> {
  const episode = await findEpisode(c.env.DB, episodeId);
  return episode && maySee(c.var.account, episode.status)
    ? { episode }
    : { refusal: { ...EPISODE_NOT_FOUND, target: episode?.episodeId } };
}

const EVENT_OF = { confirmed: PM25_EPISODE_CONFIRMED, dismissed: PM25_EPISODE_DISMISSED };

/** A decision with its Domain Event and audit entry, saved together or not at all (BEH-048). */
const commitDecision = (
  c: Context<AppEnv>,
  decision: AuditedAction,
  decided: {
    episodeId: string;
    status: keyof typeof EVENT_OF;
    subdistrictCodes: readonly string[];
    changes: D1PreparedStatement[];
  },
) => {
  const { episodeId, status, subdistrictCodes, changes } = decided;
  return commitChange(c.env.DB, {
    changes,
    events: [
      c.var.outbox.event({
        ...EVENT_OF[status],
        aggregateId: episodeId,
        aggregateVersion: DECIDED_VERSION,
        payload: { status, subdistrictCodes },
      }),
    ],
    audit: c.var.audit,
    entry: { ...decision, outcome: 'granted', targetReference: episodeId },
    refusals: [DECIDED_MEANWHILE],
  });
};

/** PM2.5 Episodes (Spec #3 stories 14–23 and 28): one at a time, decided by an Event Coordinator. */
export const episodeRoutes = (providerFor: ProviderSource, criteria: DeclaredCriteria) =>
  new Hono<AppEnv>()
    // It names no Person, so only refusals are recorded.
    .get(
      '/:episodeId',
      requirePermission(PM25_PERMISSIONS, EPISODE_ACTIONS.view, VIEW),
      async (c) => {
        const found = await visibleEpisode(c, c.req.param('episodeId'));
        if ('refusal' in found) return refuse(c, VIEW, found.refusal);
        const { episode } = found;
        const { configuration, now } = c.var;
        const provider = providerFor({ configuration, now });
        const [names, triggers, people] = await Promise.all([
          registryContractOf(c).subdistrictNames(c.var.authorization),
          triggersOf(c.env.DB, episode.episodeId),
          displayNamesOf(c.env.DB, episode.decidedBy === null ? [] : [episode.decidedBy]),
        ]);
        const nameOf = namingOf(names);
        const subdistrict = (code: string) => ({ code, name: nameOf(code) });
        const rules = criteria.episode_rules.find(
          ({ version }) => version === episode.rulesVersion,
        );
        const { areaDescription, rulesVersion, decidedBy, ...standing } = episode;
        return c.json({
          ...standing,
          area: areaDescription ?? describeArea(episode.subdistrictCodes, names),
          decidedBy: decidedBy === null ? null : (people.get(decidedBy) ?? null),
          triggers: triggers.map(({ subdistrictCode, sourceId, ...reading }) => ({
            ...reading,
            subdistrict: subdistrict(subdistrictCode),
            source: {
              id: sourceId,
              name: sourceId === provider.sourceId ? provider.sourceName : null,
            },
          })),
          rules: {
            version: rulesVersion,
            synthetic: rules?.synthetic ?? null,
            startStatement: rules?.start.statement ?? null,
            endStatement: rules?.end.statement ?? null,
          },
          // What a decision is made from, given only to whoever may make it.
          decision:
            episode.status === 'proposed' && mayCoordinate(c.var.account)
              ? { subdistricts: subdistrictsOf(configuration).map(subdistrict) }
              : null,
        });
      },
    )
    .post(
      '/:episodeId/confirm',
      ...coordinatorOnly(CONFIRM),
      checkedBody(confirmEpisodeSchema, CONFIRM),
      zValidator('json', confirmEpisodeSchema),
      async (c) => {
        const { name, subdistrictCodes: chosen } = c.req.valid('json');
        const found = await visibleEpisode(c, c.req.param('episodeId'));
        if ('refusal' in found) return refuse(c, CONFIRM, found.refusal);
        const { episodeId } = found.episode;
        const inScope = subdistrictsOf(c.var.configuration);
        if (chosen.some((code) => !inScope.includes(code))) {
          return refuse(c, CONFIRM, { ...SUBDISTRICT_OUT_OF_SCOPE, target: episodeId });
        }
        const subdistrictCodes = inScope.filter((code) => chosen.includes(code));
        const names = await registryContractOf(c).subdistrictNames(c.var.authorization);
        await commitDecision(c, CONFIRM, {
          episodeId,
          status: 'confirmed',
          subdistrictCodes,
          changes: confirmationStatements(c.env.DB, {
            episodeId,
            name,
            area: { subdistrictCodes, description: describeArea(subdistrictCodes, names) },
            confirmedAt: new Date(c.var.now()).toISOString(),
            confirmedBy: c.var.account.userId,
          }),
        });
        return c.json({ episodeId, status: 'confirmed' as const });
      },
    )
    .post(
      '/:episodeId/dismiss',
      ...coordinatorOnly(DISMISS),
      checkedBody(dismissEpisodeSchema, DISMISS),
      zValidator('json', dismissEpisodeSchema),
      async (c) => {
        const { reason } = c.req.valid('json');
        const found = await visibleEpisode(c, c.req.param('episodeId'));
        if ('refusal' in found) return refuse(c, DISMISS, found.refusal);
        const { episodeId, subdistrictCodes } = found.episode;
        await commitDecision(c, DISMISS, {
          episodeId,
          status: 'dismissed',
          subdistrictCodes,
          changes: [
            dismissalStatement(c.env.DB, {
              episodeId,
              reason,
              dismissedAt: new Date(c.var.now()).toISOString(),
              dismissedBy: c.var.account.userId,
            }),
          ],
        });
        return c.json({ episodeId, status: 'dismissed' as const });
      },
    );

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type Pm25EpisodeRoutes = ReturnType<typeof episodeRoutes>;
