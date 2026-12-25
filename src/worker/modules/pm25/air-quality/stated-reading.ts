import type { AveragingPeriod } from '@shared/schemas/air-quality';
import type { AirQualityProvider } from './provider';
import type { StoredReading } from './reading-repository';
import { freshnessOf } from './reading-state';

/**
 * One subdistrict's latest reading as every screen states it: its source, nature, time and freshness beside
 * the figure (BEH-045). Nothing usable ever stored is Unavailable, with no figure at all.
 */
export function statedReading(
  latest: readonly StoredReading[],
  of: { subdistrictCode: string; averagingPeriod: AveragingPeriod },
  provider: AirQualityProvider,
  now: number,
) {
  const reading = latest.find(
    (row) =>
      row.subdistrictCode === of.subdistrictCode && row.averagingPeriod === of.averagingPeriod,
  );
  if (!reading) return { state: 'unavailable' as const };
  return {
    state: freshnessOf(reading.dataTime, provider.updateIntervalMinutes, now),
    value: reading.value,
    dataTime: reading.dataTime,
    source: { id: provider.sourceId, name: provider.sourceName },
    nature: reading.nature,
  };
}
