import { z } from 'zod';
import { calendarDateSchema, REGISTRATION_STATUSES } from './person';

/** The day it took effect: today when left out, never after today. */
const effectiveDate = calendarDateSchema.optional();

/**
 * Enrolling a Person in Individual Monitoring (Spec #3 story 56): the registry fact cited as
 * the confirmed health reason, by the handle the Person's PM2.5 section gave.
 */
export const enrollSchema = z
  .object({ reason: z.string().min(1).max(512), effectiveDate })
  .strict();
export type Enroll = z.infer<typeof enrollSchema>;

export const MAX_END_REASON_LENGTH = 500;

/**
 * Ending it, with the reason it is kept under (Spec #3 story 60). It names the enrollment the
 * page showed, so a page left open never ends a later one.
 */
export const endMonitoringSchema = z
  .object({
    enrollment: z.string().min(1).max(512),
    reason: z.string().trim().min(1).max(MAX_END_REASON_LENGTH),
    effectiveDate,
  })
  .strict();
export type EndMonitoring = z.infer<typeof endMonitoringSchema>;

/** What the registry says of a Person that ends it with nobody ending it by hand (#52). */
export const registryEndingSchema = z.union([
  z.literal('deceased'),
  z.enum(REGISTRATION_STATUSES).exclude(['active']),
]);
export type RegistryEnding = z.infer<typeof registryEndingSchema>;
