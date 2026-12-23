import { z } from 'zod';
import { reasonSchema } from './access';

/** Module Activation Status (ADR-0015). Every Module starts Not Activated. */
export const MODULE_ACTIVATION_STATUSES = [
  'not_activated',
  'activated',
  'suspended',
  'retired',
] as const;
export type ModuleActivationStatus = (typeof MODULE_ACTIVATION_STATUSES)[number];

/**
 * The changes the lifecycle allows from each status (ADR-0015). A Module is Retired only once
 * its normal work has stopped, and only while nothing is left in it (BEH-010, #25). Activated
 * to Activated approves a new Processing Declaration version, and nothing else (ADR-0040).
 */
export const ALLOWED_TRANSITIONS: Record<
  ModuleActivationStatus,
  readonly Exclude<ModuleActivationStatus, 'not_activated'>[]
> = {
  not_activated: ['activated'],
  activated: ['suspended', 'activated'],
  suspended: ['activated', 'retired'],
  retired: [],
};

/** A Module with no recorded change has never left Not Activated. */
export function statusAfter(
  history: readonly { toStatus: ModuleActivationStatus }[],
): ModuleActivationStatus {
  return history.at(-1)?.toStatus ?? 'not_activated';
}

/** How many review references one change may cite, and how long each may be. */
export const MAX_REVIEW_REFERENCES = 10;
export const MAX_REVIEW_REFERENCE_LENGTH = 100;

/** An approved change of status, with the evidence it was approved on. */
export const moduleStatusChangeSchema = z
  .object({
    status: z.enum(['activated', 'suspended', 'retired']),
    /** The Processing Declaration version the approval is tied to. */
    processingDeclarationVersion: z.string().trim().min(1).max(50),
    /** References to the reviews and approval: references only, never personal data. */
    reviewReferences: z
      .array(z.string().trim().min(1).max(MAX_REVIEW_REFERENCE_LENGTH))
      .min(1)
      .max(MAX_REVIEW_REFERENCES),
    reason: reasonSchema,
  })
  .strict();
export type ModuleStatusChange = z.infer<typeof moduleStatusChangeSchema>;
