import { z } from 'zod';
import { ADL_MAX_SCORE } from '../modules/adl-criteria';
import { calendarDateSchema } from './person';

/**
 * Where an ADL Assessment came from (#15; Product Owner, 2026-12-14). Staff choose
 * one of these on screen; `registration` is what a registration records (#12) and
 * `import` is kept for Import Profiles (ADR-0033). Stored by these stable codes.
 */
export const ADL_DATA_SOURCES = ['home_visit', 'at_service_unit', 'existing_record'] as const;
export type AdlDataSource = (typeof ADL_DATA_SOURCES)[number];
/** Every data source an assessment may be stored with, the system-only ones too. */
export type StoredAdlDataSource = AdlDataSource | 'registration' | 'import';

/**
 * A new ADL Assessment (#1 story 97): the total score, the day it was carried out,
 * who assessed (the recording account, or a person named as written), where it
 * came from, and the criteria version it was scored under. There is no level in
 * it: the Dependency Level is always worked out from the score (ADR-0005).
 */
export const recordAdlAssessmentSchema = z
  .object({
    totalScore: z.number().int().min(0).max(ADL_MAX_SCORE),
    carriedOutOn: calendarDateSchema,
    assessor: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('account') }).strict(),
      z.object({ kind: z.literal('named'), name: z.string().trim().min(1).max(200) }).strict(),
    ]),
    dataSource: z.enum(ADL_DATA_SOURCES),
    criteriaVersion: z.string().min(1).max(50),
  })
  .strict();
export type RecordAdlAssessment = z.infer<typeof recordAdlAssessmentSchema>;

/** The longest reason an ADL Assessment is marked recorded in error with. */
export const ADL_ERROR_REASON_MAX_LENGTH = 1000;

/**
 * Marking an ADL Assessment recorded in error (#1 story 99): why. An empty reason
 * is refused by the server as its own refusal, so the form can say so.
 */
export const markAdlInErrorSchema = z
  .object({ reason: z.string().max(ADL_ERROR_REASON_MAX_LENGTH) })
  .strict();
export type MarkAdlInError = z.infer<typeof markAdlInErrorSchema>;
