import { zValidator } from '@hono/zod-validator';
import { PM25_MODULE } from '@shared/modules/pm25';
import { readingHistoryQuerySchema, type HistorySpan } from '@shared/schemas/air-quality';
import { Hono } from 'hono';
import { requirePermission } from '../../../platform/authorization/require-permission';
import { subdistrictsOf } from '../../../platform/configuration';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedQuery, refuse, type Refusal } from '../../../platform/http/refusal';
import { registryContractOf } from '../../registry/public-contract';
import type { ProviderSource } from '../air-quality/provider';
import { intervalStart, withGaps } from '../air-quality/reading-history';
import { latestReadings, subdistrictReadingsSince } from '../air-quality/reading-repository';
import { statedReading } from '../air-quality/stated-reading';
import { versionsInForce, type DeclaredCriteria } from '../criteria/criteria';
import { namingOf } from '../episodes/area';
import { PM25_PERMISSIONS, READING_ACTIONS } from '../permissions';

const VIEW = { moduleId: PM25_MODULE.moduleId, action: READING_ACTIONS.view };

const HOUR_MS = 3_600_000;
const SPAN_HOURS: Record<HistorySpan, number> = { '24h': 24, '7d': 7 * 24, '30d': 30 * 24 };

const SUBDISTRICT_NOT_FOUND: Refusal = {
  code: 'SUBDISTRICT_NOT_FOUND',
  message: 'No such subdistrict in the Geographic Scope',
  status: 404,
};

/**
 * One subdistrict's readings over time, with the gaps where no data arrived (Spec #3 story 8),
 * for everyone who may open the watch view (Product Owner, 2026-12-25).
 */
export const historyRoutes = (providerFor: ProviderSource, criteria: DeclaredCriteria) =>
  new Hono<AppEnv>().get(
    '/:subdistrictCode/history',
    requirePermission(PM25_PERMISSIONS, READING_ACTIONS.view, VIEW),
    checkedQuery(readingHistoryQuerySchema, VIEW),
    zValidator('query', readingHistoryQuerySchema),
    async (c) => {
      const { configuration, now } = c.var;
      const code = c.req.param('subdistrictCode');
      if (!subdistrictsOf(configuration).includes(code)) {
        return refuse(c, VIEW, SUBDISTRICT_NOT_FOUND);
      }
      const { span } = c.req.valid('query');
      const provider = providerFor({ configuration, now });
      const { sourceId, sourceName, updateIntervalMinutes } = provider;
      const readAt = now();
      const from = intervalStart(readAt, updateIntervalMinutes) - SPAN_HOURS[span] * HOUR_MS;
      const since = new Date(from).toISOString();
      const [names, stored, latest] = await Promise.all([
        registryContractOf(c).subdistrictNames(c.var.authorization),
        subdistrictReadingsSince(c.env.DB, sourceId, code, since),
        latestReadings(c.env.DB, sourceId),
      ]);
      return c.json({
        subdistrict: { code, name: namingOf(names)(code) },
        span,
        from: since,
        to: new Date(readAt).toISOString(),
        source: { id: sourceId, name: sourceName },
        // While no level bands are approved (OI-26), no reading is given a level.
        approvedCriteria: versionsInForce(criteria, configuration),
        // Each averaging period on its own: two measures are never combined.
        history: provider.averagingPeriods.map((averagingPeriod) => ({
          averagingPeriod,
          latest: statedReading(
            latest.find(
              (row) => row.subdistrictCode === code && row.averagingPeriod === averagingPeriod,
            ),
            provider,
            readAt,
          ),
          entries: withGaps(
            stored.filter((reading) => reading.averagingPeriod === averagingPeriod),
            { from, now: readAt, updateIntervalMinutes },
          ),
        })),
      });
    },
  );

export type HistoryRoutes = ReturnType<typeof historyRoutes>;
