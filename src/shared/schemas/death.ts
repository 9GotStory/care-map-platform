import { z } from 'zod';
import { calendarDateSchema } from './person';

/** Where word of a death came from (#1 story 112): the declared list, stored by these stable codes. */
export const DEATH_SOURCES = [
  'civil_registration',
  'health_facility',
  'family_or_health_volunteer',
] as const;
export type DeathSource = (typeof DEATH_SOURCES)[number];

/** A report of death nobody has confirmed (#1 story 113): Vital Status becomes unknown, and nothing ends. */
export const deathReportSchema = z.object({ source: z.enum(DEATH_SOURCES) }).strict();
export type DeathReport = z.infer<typeof deathReportSchema>;

/**
 * Confirming a death (#1 story 112): its date, its source, and the consequences it was
 * confirmed for, as the opaque `seen` they were read with, so that nothing ends unannounced.
 */
export const deathConfirmationSchema = z
  .object({
    diedOn: calendarDateSchema,
    source: z.enum(DEATH_SOURCES),
    seen: z.string().min(1).max(100),
  })
  .strict();
export type DeathConfirmation = z.infer<typeof deathConfirmationSchema>;
