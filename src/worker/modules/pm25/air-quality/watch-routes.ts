import { PM25_MODULE } from '@shared/modules/pm25';
import { Hono } from 'hono';
import { requirePermission } from '../../../platform/authorization/require-permission';
import { subdistrictsOf } from '../../../platform/configuration';
import type { AppEnv } from '../../../platform/http/app-env';
import { registryContractOf } from '../../registry/public-contract';
import { PM25_PERMISSIONS, READING_ACTIONS } from '../permissions';
import type { ProviderSource } from './provider';
import { latestReadings } from './reading-repository';
import { lastRetrieval } from './retrieval-repository';
import { freshnessOf } from './reading-state';

const viewReadings = requirePermission(PM25_PERMISSIONS, READING_ACTIONS.view, {
  moduleId: PM25_MODULE.moduleId,
  action: READING_ACTIONS.view,
});

/** The watch view (Spec #3 stories 1–7): the latest reading of every subdistrict in the Geographic Scope. */
export const watchRoutes = (providerFor: ProviderSource) =>
  new Hono<AppEnv>().get('/', viewReadings, async (c) => {
    const { configuration, now } = c.var;
    const provider = providerFor({ configuration, now });
    const codes = subdistrictsOf(configuration);
    const [names, stored, retrieved] = await Promise.all([
      registryContractOf(c).subdistrictNames(c.var.authorization),
      latestReadings(c.env.DB, provider.sourceId),
      lastRetrieval(c.env.DB, provider.sourceId),
    ]);
    const nameOf = new Map(names.map(({ code, name }) => [code, name]));
    return c.json({
      // No health criteria are approved (OI-26), so no reading is given a level. #43 declares them.
      criteria: 'not_approved' as const,
      lastRetrieval: retrieved,
      subdistricts: codes.map((code) => ({
        code,
        name: nameOf.get(code) ?? null,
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
