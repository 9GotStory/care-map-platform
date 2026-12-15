import type { AveragingPeriod, NoValueReason, ReadingNature } from '@shared/schemas/air-quality';
import type { PlatformConfiguration } from '../../../platform/configuration';

/**
 * The air-quality provider port (ADR-0012, ADR-0025): one provider supplies every
 * Air Quality Reading, and is told nothing but subdistrict codes (Spec #3 story 89).
 * An adapter keeps its source's format, time zone and absent values to itself.
 */
export interface AirQualityProvider {
  sourceId: string;
  /** The source as staff read it. */
  sourceName: string;
  /** How often the source normally updates: retrieval follows it, and Stale is twice it. */
  updateIntervalMinutes: number;
  /** The averaging periods it supplies, so that a missing one can be said to be missing. */
  averagingPeriods: readonly AveragingPeriod[];
  /**
   * The latest it has, with one result for each subdistrict. An adapter that calls out
   * limits how long it waits, and answers `timeout` past that.
   */
  latest(subdistrictCodes: readonly string[]): Promise<readonly SubdistrictResult[]>;
}

/** What the provider has for one subdistrict: readings, or why it has no usable value. */
export type SubdistrictResult =
  | { subdistrictCode: string; readings: readonly ProviderReading[] }
  | { subdistrictCode: string; noUsableValue: NoValueReason };

/** One value a provider supplied, saying what it is. */
export interface ProviderReading {
  /** Micrograms per cubic metre. */
  value: number;
  averagingPeriod: AveragingPeriod;
  /** The time of the data, as an ISO timestamp. */
  dataTime: string;
  sourceId: string;
  sourceName: string;
  nature: ReadingNature;
}

/** How the Module gets its one provider: built for this deployment, on this clock. */
export type ProviderSource = (deployment: {
  configuration: PlatformConfiguration;
  now: () => number;
}) => AirQualityProvider;
