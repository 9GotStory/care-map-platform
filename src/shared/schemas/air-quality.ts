import { z } from 'zod';

/**
 * What an Air Quality Reading (GLOSSARY) is said to be, shared by the Worker and
 * the watch view (#41, ADR-0025).
 */

/** How long a value is averaged over. Two periods are two measures, never combined. */
export const AVERAGING_PERIODS = ['1h', '24h'] as const;
export type AveragingPeriod = (typeof AVERAGING_PERIODS)[number];

/** What kind of data a value is. */
export const READING_NATURES = ['satellite_derived'] as const;
export type ReadingNature = (typeof READING_NATURES)[number];

/** Why a retrieval had no usable value for a subdistrict (Spec #3, the provider port). */
export const NO_VALUE_REASONS = [
  'provider_failure',
  'timeout',
  'missing_from_response',
  'absent_or_invalid',
] as const;
export type NoValueReason = (typeof NO_VALUE_REASONS)[number];

/** How far back a subdistrict's reading history goes (#42; Product Owner, 2026-12-25). */
export const HISTORY_SPANS = ['24h', '7d', '30d'] as const;
export type HistorySpan = (typeof HISTORY_SPANS)[number];
export const DEFAULT_HISTORY_SPAN: HistorySpan = '7d';

export const readingHistoryQuerySchema = z.strictObject({
  span: z.enum(HISTORY_SPANS).default(DEFAULT_HISTORY_SPAN),
});
