import { z } from 'zod';
import { VULNERABILITY_GROUPS } from '../modules/adl-criteria';
import { serviceUnitIdSchema } from './master-data';
import { calendarDateSchema } from './person';
import { REASON_MAX_LENGTH } from './work-queues';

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

/** Correcting a mistaken record of death, or a report that proved untrue (#1 story 114): why. */
export const deathCorrectionSchema = z
  .object({ reason: z.string().max(REASON_MAX_LENGTH) })
  .strict();
export type DeathCorrection = z.infer<typeof deathCorrectionSchema>;

/** Restoring something there is only one of: the checklist says what, so nothing else is stated. */
export const restoreOneSchema = z.object({}).strict();
/** Restoring one of the Vulnerability Memberships the death ended. */
export const restoreMembershipSchema = z
  .object({ vulnerabilityGroup: z.enum(VULNERABILITY_GROUPS) })
  .strict();
/** Restoring one of the Supporting Care Units the death ended. */
export const restoreSupportingUnitSchema = z
  .object({ serviceUnitId: serviceUnitIdSchema })
  .strict();

/**
 * Where an item of the checklist stands: waiting for someone to confirm it, or settled,
 * because it was restored or something else has taken its place since.
 */
export type RestorableState = 'to_confirm' | 'settled';
