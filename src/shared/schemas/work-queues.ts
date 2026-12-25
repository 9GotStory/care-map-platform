import { z } from 'zod';
import {
  serviceUnitIdSchema,
  subdistrictCodeSchema,
  unitFilterSchema,
  villageCodeSchema,
} from './master-data';

/** The longest reason a queue decision takes. */
export const REASON_MAX_LENGTH = 1000;

/**
 * Assigning a unit to one Unassigned Person (Spec #4 story 91): the Service Unit and
 * why. An empty reason is refused by the server as its own refusal (story 10).
 */
export const unitAssignmentSchema = z
  .object({
    serviceUnitId: serviceUnitIdSchema,
    reason: z.string().max(REASON_MAX_LENGTH),
  })
  .strict();
export type UnitAssignment = z.infer<typeof unitAssignmentSchema>;

/** An item waiting for a decision, or decided. "Waiting for a unit" arrives with #57. */
export const ITEM_STATES = ['open', 'resolved'] as const;
export type ItemState = (typeof ITEM_STATES)[number];

/** How an item was resolved: the record confirmed as it stands, or corrected by a named operation. */
export const ITEM_OUTCOMES = ['confirmed', 'corrected'] as const;
export type ItemOutcome = (typeof ITEM_OUTCOMES)[number];

/** How a pair of possible duplicates was resolved: marked as not the same Person (story 58). */
export type PairOutcome = 'not_same';

export const ITEM_SORTS = ['longest_waiting', 'newest'] as const;

/** A page of the Data Quality Review queue, filtered and sorted (stories 6, 7): the open items, or the resolved ones (story 12). */
export const dataQualityListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    state: z.enum(ITEM_STATES).default('open'),
    /** The owning Module and its item type, as `moduleId.itemType`. */
    type: z
      .string()
      .max(200)
      .regex(/^[a-z0-9_]+\.[a-z0-9_]+$/)
      .optional(),
    subdistrict: subdistrictCodeSchema.optional(),
    village: villageCodeSchema.optional(),
    /** Items about anyone this unit is responsible for, or about anyone with no unit. */
    unit: unitFilterSchema.optional(),
    /** Unstated: the longest waiting first, or the latest decision first for decided items. */
    sort: z.enum(ITEM_SORTS).optional(),
  })
  .strict();
export type DataQualityListQuery = z.infer<typeof dataQualityListQuerySchema>;

/** Which items a queue lists, and in what order, whichever queue it is. */
export type QueueOrder = Pick<DataQualityListQuery, 'state' | 'sort'>;

/**
 * A page of the possible duplicates (Spec #4 story 56), filtered and sorted as the Data
 * Quality Review queue is: a pair is listed when either Person meets every filter.
 */
export const duplicateListQuerySchema = dataQualityListQuerySchema.omit({ type: true });
export type DuplicateListQuery = z.infer<typeof duplicateListQuerySchema>;

/**
 * How a Transfer request ended (GLOSSARY: Transfer): decided by the office, withdrawn by the unit
 * that asked, or cancelled because its Person died or was Registered in Error.
 */
export const TRANSFER_OUTCOMES = ['approved', 'rejected', 'withdrawn', 'cancelled'] as const;
export type TransferOutcome = (typeof TRANSFER_OUTCOMES)[number];

/** Why a pending Transfer request was cancelled with nobody deciding it. */
export type TransferCancellation = 'deceased' | 'registered_in_error';

/**
 * Deciding a Transfer request (stories 112, 113): why it is approved, or why not. An empty reason
 * is refused by the server as its own refusal (story 10).
 */
export const transferDecisionSchema = z
  .object({ reason: z.string().max(REASON_MAX_LENGTH) })
  .strict();
export type TransferDecision = z.infer<typeof transferDecisionSchema>;

/** A page of the Transfer requests (#59), filtered and sorted as the possible duplicates are. */
export const transferListQuerySchema = duplicateListQuerySchema;
export type TransferListQuery = z.infer<typeof transferListQuerySchema>;

/**
 * Marking a pair as not the same Person (story 58): why. An empty reason is refused by the
 * server as its own refusal (story 10).
 */
export const notTheSameSchema = z.object({ reason: z.string().max(REASON_MAX_LENGTH) }).strict();
export type NotTheSame = z.infer<typeof notTheSameSchema>;

/**
 * Confirming a record as it stands (story 43): why, and the version of the Dwelling's
 * address the reviewer was shown, so that nothing is confirmed that changed since. An
 * empty reason is refused by the server as its own refusal (story 10).
 */
export const itemConfirmationSchema = z
  .object({
    reason: z.string().max(REASON_MAX_LENGTH),
    version: z.number().int().min(1).nullable(),
  })
  .strict();
export type ItemConfirmation = z.infer<typeof itemConfirmationSchema>;
