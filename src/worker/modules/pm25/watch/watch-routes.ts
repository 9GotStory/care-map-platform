import { PM25_MODULE } from '@shared/modules/pm25';
import { Hono } from 'hono';
import { requirePermission } from '../../../platform/authorization/require-permission';
import { subdistrictsOf } from '../../../platform/configuration';
import type { AppEnv } from '../../../platform/http/app-env';
import { registryContractOf } from '../../registry/public-contract';
import { inForce, versionsInForce, type DeclaredCriteria } from '../criteria/criteria';
import { describeArea, namingOf } from '../episodes/area';
import { readingsMeetingStartRule } from '../episodes/detection';
import { currentEpisode } from '../episodes/episode-repository';
import { mayCoordinate, maySee, PM25_PERMISSIONS, READING_ACTIONS } from '../permissions';
import type { ProviderSource } from '../air-quality/provider';
import { latestReadings } from '../air-quality/reading-repository';
import { lastRetrieval } from '../air-quality/retrieval-repository';
import { freshnessOf } from '../air-quality/reading-state';

const viewReadings = requirePermission(PM25_PERMISSIONS, READING_ACTIONS.view, {
  moduleId: PM25_MODULE.moduleId,
  action: READING_ACTIONS.view,
});

/**
 * The watch view (Spec #3 stories 1–7): the latest reading of every subdistrict in the
 * Geographic Scope, with the criteria in force and the episode this reader may see (#43).
 */
export const watchRoutes = (providerFor: ProviderSource, criteria: DeclaredCriteria) =>
  new Hono<AppEnv>().get('/', viewReadings, async (c) => {
    const { configuration, now } = c.var;
    const provider = providerFor({ configuration, now });
    const codes = subdistrictsOf(configuration);
    const rules = inForce(criteria.episode_rules, configuration);
    const [names, stored, retrieved, current, triggers] = await Promise.all([
      registryContractOf(c).subdistrictNames(c.var.authorization),
      latestReadings(c.env.DB, provider.sourceId),
      lastRetrieval(c.env.DB, provider.sourceId),
      currentEpisode(c.env.DB),
      rules ? readingsMeetingStartRule(c.env.DB, rules, provider, now()) : [],
    ]);
    const episode = current && maySee(c.var.account, current.status) ? current : null;
    // Said to everyone only while an episode stands: before that it would give a proposal away
    // to staff who may not see one (story 16).
    const startRuleTold =
      rules !== undefined && (episode?.status === 'confirmed' || mayCoordinate(c.var.account));
    const nameOf = namingOf(names);
    return c.json({
      // No level bands are approved (OI-26), so no reading is given a level.
      criteria: 'not_approved' as const,
      approvedCriteria: versionsInForce(criteria, configuration),
      /** The rules an episode is proposed under; null means the system proposes none (story 20). */
      episodeRules: rules
        ? {
            version: rules.version,
            synthetic: rules.synthetic,
            // With the readings beside it, the rule in words says what meets it.
            startStatement: startRuleTold ? rules.start.statement : null,
          }
        : null,
      episode: episode && {
        episodeId: episode.episodeId,
        status: episode.status,
        name: episode.name,
        area: episode.areaDescription ?? describeArea(episode.subdistrictCodes, names),
        subdistrictCodes: episode.subdistrictCodes,
      },
      lastRetrieval: retrieved,
      subdistricts: codes.map((code) => ({
        code,
        name: nameOf(code),
        // Null when there is nothing to say of it to this reader.
        meetsStartRule: startRuleTold
          ? triggers.some(({ subdistrictCode }) => subdistrictCode === code)
          : null,
        // Each averaging period on its own: two measures are never combined.
        readings: provider.averagingPeriods.map((averagingPeriod) => {
          const reading = stored.find(
            (row) => row.subdistrictCode === code && row.averagingPeriod === averagingPeriod,
          );
          // Nothing usable was ever stored: said as Unavailable, with no figure at all.
          if (!reading) return { averagingPeriod, state: 'unavailable' as const };
          return {
            averagingPeriod,
            state: freshnessOf(reading.dataTime, provider.updateIntervalMinutes, now()),
            value: reading.value,
            dataTime: reading.dataTime,
            source: { id: provider.sourceId, name: provider.sourceName },
            nature: reading.nature,
          };
        }),
      })),
    });
  });

export type WatchRoutes = ReturnType<typeof watchRoutes>;
