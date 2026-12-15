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

/** What the mock air-quality provider can be told to play; a local run or a test chooses. */
export const MOCK_SCRIPTS = [
  'current',
  'partial',
  'absent',
  'invalid',
  'future',
  'zero',
  'repeated',
  'failure',
  'old',
  'rising',
  'falling',
] as const;
export type MockScript = (typeof MOCK_SCRIPTS)[number];
