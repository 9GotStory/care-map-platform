import { z } from 'zod';

/**
 * Data Disposition of a Person (ADR-0011; #25), as the registry's API answers and takes it.
 */

/** What starts the clock (GLOSSARY: Retention Trigger): never the day a record was last edited. */
export const RETENTION_TRIGGERS = [
  'death_confirmed',
  'moved_out',
  'inactive',
  'registered_in_error',
] as const;
export type RetentionTrigger = (typeof RETENTION_TRIGGERS)[number];

/** The version of a Data Retention Policy a Person is due under. */
export interface PolicyReference {
  policyId: string;
  version: string;
}

/** Why and since when a Person is due. Dates are calendar dates in Thailand. */
export interface DueUnder {
  policy: PolicyReference;
  trigger: RetentionTrigger;
  since: string;
  dueOn: string;
}

/** Whether a Module holds anything about a Person; unknown when it does not declare how to tell. */
export interface ModuleHoldings {
  moduleId: string;
  holds: 'yes' | 'no' | 'unknown';
}

/** When a Module confirmed that it disposed of what it held about a Person. */
export interface ModuleConfirmation {
  moduleId: string;
  confirmedAt: string;
}

/** What the registry holds about a Person, by kind, as how many records of each. */
export const HELD_KINDS = [
  'identity',
  'statuses',
  'residence',
  'care',
  'health',
  'contact',
  'work_items',
] as const;
export type HeldKind = (typeof HELD_KINDS)[number];
export type HeldRecords = Record<HeldKind, number>;

/** Why a Person's disposition may not start, though they are due. */
export const DISPOSITION_BLOCKERS = [
  /** A Retention Hold in force may cover them. */
  'retention_hold',
  /** Another Person's Care Network names them, now or in its history. */
  'named_in_care_network',
  /** Another ID leads to theirs, or theirs to another (#61). */
  'person_merge',
] as const;
export type DispositionBlocker = (typeof DISPOSITION_BLOCKERS)[number];

/**
 * Reviewing or approving a disposition: `seen` names the preview it is decided on, so that
 * what was read is what is disposed of.
 */
export const dispositionDecisionSchema = z.object({ seen: z.string().min(1).max(200) }).strict();
export type DispositionDecision = z.infer<typeof dispositionDecisionSchema>;
