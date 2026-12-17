import { z } from 'zod';
import { VULNERABILITY_GROUPS } from '../modules/adl-criteria';
import { recordAdlAssessmentSchema } from './adl';
import { serviceUnitIdSchema } from './master-data';
import { calendarDateSchema, dwellingChoiceSchema, responsibleUnitSchema } from './person';
import { REASON_MAX_LENGTH } from './work-queues';

/** Why a Registration Status changed, in words (ADR-0008); an empty one is refused, not malformed. */
const statusReasonSchema = z.string().max(REASON_MAX_LENGTH);

/** Recording Moved Out (#1 story 115): the day the Person left, and why. It ends nothing by itself. */
export const movedOutSchema = z
  .object({ movedOutOn: calendarDateSchema, reason: statusReasonSchema })
  .strict();

export type MovedOut = z.infer<typeof movedOutSchema>;

/** Ending something there is only one of: the checklist says what, so nothing else is stated. */
export const endOneSchema = z.object({}).strict();
/** Ending one of the Vulnerability Memberships of a Person who moved out. */
export const endMembershipSchema = z
  .object({ vulnerabilityGroup: z.enum(VULNERABILITY_GROUPS) })
  .strict();
/** Ending one of the Supporting Care Units of a Person who moved out. */
export const endSupportingUnitSchema = z.object({ serviceUnitId: serviceUnitIdSchema }).strict();

/** Where someone who returns will live: the Dwelling they last lived at, or one chosen as for anyone. */
export const returnDwellingSchema = z.union([
  z.object({ lastLivedAt: z.literal(true) }).strict(),
  dwellingChoiceSchema,
]);
export type ReturnDwelling = z.infer<typeof returnDwellingSchema>;

/**
 * Return to Active (#1 story 116): the day, why, and what the registration conditions still
 * need. Each is left out while it is in effect, and stated when it ended: where the Person lives
 * and who is responsible. A new ADL Assessment is needed only when the last one explains nothing.
 */
export const returnToActiveSchema = z
  .object({
    returnedOn: calendarDateSchema,
    reason: statusReasonSchema,
    dwelling: returnDwellingSchema.optional(),
    adl: recordAdlAssessmentSchema.optional(),
    responsibleUnit: responsibleUnitSchema.optional(),
  })
  .strict();
export type ReturnToActive = z.infer<typeof returnToActiveSchema>;

/** Set Inactive (Spec #1; GLOSSARY): from when, and what the review found. */
export const setInactiveSchema = z
  .object({ inactiveFrom: calendarDateSchema, reason: statusReasonSchema })
  .strict();

export type SetInactive = z.infer<typeof setInactiveSchema>;

/**
 * Marking a record Registered in Error, or reversing that (#1 story 117): why, and the
 * consequences it was confirmed for, as the opaque `seen` they were read with.
 */
export const registeredInErrorSchema = z
  .object({ reason: statusReasonSchema, seen: z.string().min(1).max(100) })
  .strict();
export type RegisteredInError = z.infer<typeof registeredInErrorSchema>;
