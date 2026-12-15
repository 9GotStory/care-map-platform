import { z } from 'zod';
import { calendarDateSchema } from './person';

/**
 * A Caregiver's role (#1 story 106). Provisional until the Product Owner supplies
 * the list (Spec #1, Further Notes; Product Owner, 2026-12-15): stored by these
 * stable codes, so the wording can change without touching recorded facts.
 */
export const CAREGIVER_ROLES = [
  'spouse',
  'child',
  'other_relative',
  'hired_caregiver',
  'trained_caregiver',
  'neighbour_or_other',
] as const;
export type CaregiverRole = (typeof CAREGIVER_ROLES)[number];

/** The longest name a Care Network member is written with. */
export const CARE_NETWORK_NAME_MAX_LENGTH = 200;

/**
 * When a change took effect: a calendar date, today when left out, never after
 * today (#1 story 111). The server turns it into the Effective Time.
 */
const effectiveDate = calendarDateSchema.optional();

/**
 * Adding a Caregiver (#1 story 106): someone named as written, or a Person already
 * in the registry, chosen by their session-bound handle so they are never retyped.
 */
export const addCaregiverSchema = z
  .object({
    who: z.union([
      z.object({ name: z.string().trim().min(1).max(CARE_NETWORK_NAME_MAX_LENGTH) }).strict(),
      z.object({ person: z.string().min(1).max(512) }).strict(),
    ]),
    role: z.enum(CAREGIVER_ROLES),
    /** Whether they become the Primary Caregiver. */
    primary: z.boolean().optional(),
    effectiveDate,
  })
  .strict();
export type AddCaregiver = z.infer<typeof addCaregiverSchema>;

/** Recording that there is none (#1 stories 107, 108): when that was so. */
export const recordNoneSchema = z.object({ effectiveDate }).strict();
export type RecordNone = z.infer<typeof recordNoneSchema>;

/** Ending a member of the Care Network, a device or a number: when it ended. */
export const endFactSchema = z.object({ effectiveDate }).strict();
export type EndFact = z.infer<typeof endFactSchema>;

/** Setting the Primary Caregiver (#1 story 106): from when. */
export const setPrimaryCaregiverSchema = z.object({ effectiveDate }).strict();
export type SetPrimaryCaregiver = z.infer<typeof setPrimaryCaregiverSchema>;

/**
 * Adding a Health Volunteer (#1 story 106): named as written until the Product
 * Owner decides whether they come from master data (Spec #1, Further Notes).
 */
export const addHealthVolunteerSchema = z
  .object({ name: z.string().trim().min(1).max(CARE_NETWORK_NAME_MAX_LENGTH), effectiveDate })
  .strict();
export type AddHealthVolunteer = z.infer<typeof addHealthVolunteerSchema>;
