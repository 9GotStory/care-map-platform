import { z } from 'zod';
import { recordedStampSchema } from './recorded-stamp';

/** The levels an Evacuation Priority can take, most urgent first (DESIGN.md, Priority Mark). */
export const PRIORITY_LEVELS = ['high', 'mid', 'low'] as const;
export type PriorityLevel = (typeof PRIORITY_LEVELS)[number];

/** Why a priority cannot be worked out: no criteria in force, or a fact they need is not recorded. */
export const PRIORITY_GAPS = [
  'no_criteria',
  'devices_not_recorded',
  'adl_not_assessed',
  'caregiver_not_recorded',
] as const;
export type PriorityGap = (typeof PRIORITY_GAPS)[number];

/** A calculated Evacuation Priority: a level under a criteria version, or why there is none. */
export type CalculatedPriority =
  | { state: 'calculated'; level: PriorityLevel; criteriaVersion: string }
  | { state: 'not_calculable'; reasons: PriorityGap[]; criteriaVersion: string | null };

export const MAX_OVERRIDE_REASON_LENGTH = 200;
const reasonSchema = z.string().trim().min(1).max(MAX_OVERRIDE_REASON_LENGTH);
/** The Person, by the handle the event's list gave. */
const personSchema = z.string().min(1).max(512);

/**
 * Replacing a Person's calculated priority within one event, with a reason (story 56). It
 * names a level; the calculated value is never sent, and never changed (BEH-040).
 */
export const recordPriorityOverrideSchema = z.strictObject({
  person: personSchema,
  level: z.enum(PRIORITY_LEVELS),
  reason: reasonSchema,
});
export type RecordPriorityOverride = z.infer<typeof recordPriorityOverrideSchema>;

/** Withdrawing the override in force, with a reason (story 58). */
export const withdrawPriorityOverrideSchema = z.strictObject({
  person: personSchema,
  reason: reasonSchema,
});
export type WithdrawPriorityOverride = z.infer<typeof withdrawPriorityOverrideSchema>;

/** The override in force: its level, why, and who made it (story 57). */
export const priorityOverrideViewSchema = z.object({
  level: z.enum(PRIORITY_LEVELS),
  reason: z.string(),
  recorded: recordedStampSchema,
});
export type PriorityOverrideView = z.infer<typeof priorityOverrideViewSchema>;
