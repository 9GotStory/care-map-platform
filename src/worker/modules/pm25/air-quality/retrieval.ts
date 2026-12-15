import { subdistrictsOf } from '../../../platform/configuration';
import type { ScheduledJobContext } from '../../../platform/modules/scheduled-jobs';
import type { AirQualityProvider, ProviderReading, SubdistrictResult } from './provider';
import { storeReadingStatement } from './reading-repository';
import { MINUTE_MS } from './reading-state';
import {
  lastRetrieval,
  recordOutcomeStatement,
  recordRetrievalStatement,
  type RetrievalOutcome,
} from './retrieval-repository';

/**
 * Whether a supplied value may be stored: a figure, not below nought, dated and not
 * in the future, from this provider. An explicit nought is a value (Product Owner,
 * 2026-12-15). An adapter is never trusted to have left the others out.
 */
const isUsable = (reading: ProviderReading, provider: AirQualityProvider, now: number) =>
  Number.isFinite(reading.value) &&
  reading.value >= 0 &&
  Date.parse(reading.dataTime) <= now &&
  reading.sourceId === provider.sourceId;

/** What a retrieval came to for one subdistrict: readings to store, or why there are none. */
function outcomeOf(
  result: SubdistrictResult | undefined,
  provider: AirQualityProvider,
  now: number,
): { readings: readonly ProviderReading[]; outcome: RetrievalOutcome } {
  if (!result) return { readings: [], outcome: 'missing_from_response' };
  if ('noUsableValue' in result) return { readings: [], outcome: result.noUsableValue };
  const readings = result.readings
    .filter((reading) => isUsable(reading, provider, now))
    // One way of writing a moment, so that the same reading is stored once and the latest is the latest.
    .map((reading) => ({ ...reading, dataTime: new Date(reading.dataTime).toISOString() }));
  return { readings, outcome: readings.length > 0 ? 'retrieved' : 'absent_or_invalid' };
}

/** Asks the provider; when it fails altogether, every subdistrict is left without a value. */
async function ask(
  provider: AirQualityProvider,
  subdistrictCodes: readonly string[],
): Promise<readonly SubdistrictResult[]> {
  try {
    return await provider.latest(subdistrictCodes);
  } catch {
    return subdistrictCodes.map((subdistrictCode) => ({
      subdistrictCode,
      noUsableValue: 'provider_failure',
    }));
  }
}

/**
 * Whether the source's update interval has passed since the last retrieval. The
 * scheduler ticks by the minute, a moment early or late, so whole minutes are
 * compared: a tick a moment early does not slip the round to the next.
 */
function isDue(lastStartedAt: string | null, updateIntervalMinutes: number, now: number): boolean {
  if (lastStartedAt === null) return true;
  const minuteOf = (moment: number) => Math.floor(moment / MINUTE_MS);
  return minuteOf(now) - minuteOf(Date.parse(lastStartedAt)) >= updateIntervalMinutes;
}

/**
 * Retrieves the latest readings of every subdistrict in the Geographic Scope, and
 * stores them, when the source may have something new. Says whether it did.
 */
export async function retrieveReadings(
  provider: AirQualityProvider,
  { db, configuration, now }: ScheduledJobContext,
): Promise<boolean> {
  const startedAt = now();
  const last = await lastRetrieval(db, provider.sourceId);
  if (!isDue(last?.at ?? null, provider.updateIntervalMinutes, startedAt)) return false;
  const at = new Date(startedAt).toISOString();
  const codes = subdistrictsOf(configuration);
  const results = await ask(provider, codes);
  const retrievalId = crypto.randomUUID();
  await db.batch([
    recordRetrievalStatement(db, { retrievalId, sourceId: provider.sourceId, startedAt: at }),
    ...codes.flatMap((code) => {
      const { readings, outcome } = outcomeOf(
        results.find((result) => result.subdistrictCode === code),
        provider,
        startedAt,
      );
      return [
        recordOutcomeStatement(db, retrievalId, code, outcome),
        ...readings.map((reading) => storeReadingStatement(db, code, reading, at)),
      ];
    }),
  ]);
  return true;
}
