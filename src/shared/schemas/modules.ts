import { z } from 'zod';
import { reasonSchema } from './access';

/**
 * A Module ID: permanent, and a segment of its Module's address, `/api/modules/<moduleId>`
 * (ADR-0015). A Module's own is declared through this schema; any other string is not one.
 */
export const moduleIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]{0,39}$/, {
    error: ({ input }) =>
      `"${String(input)}" is not a Module ID: a lowercase letter, then lowercase letters, digits or hyphens, 40 characters at most`,
  })
  .brand<'ModuleId'>();
export type ModuleId = z.infer<typeof moduleIdSchema>;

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

/** How long a review reference may be. */
export const MAX_REVIEW_REFERENCE_LENGTH = 100;

/** A reference to a review's record: a document number or code, never personal data. */
const reviewReferenceSchema = z.string().trim().min(1).max(MAX_REVIEW_REFERENCE_LENGTH);

/**
 * One reference for each review that becoming Activated requires (ADR-0015, ADR-0040). The
 * approver's own approval is the fourth requirement, and is the change itself.
 */
export const reviewReferencesSchema = z
  .object({
    purposeAndLegalBasisReview: reviewReferenceSchema,
    securityReview: reviewReferenceSchema,
    migrationVerification: reviewReferenceSchema,
  })
  .strict();
export type ReviewReferences = z.infer<typeof reviewReferencesSchema>;
export type ReviewKind = keyof ReviewReferences;

/** The reviews in the order ADR-0015 names them, which is the order they are asked and shown in. */
export const REVIEW_KINDS: readonly ReviewKind[] = reviewReferencesSchema.keyof().options;

/** What every change of status carries, whatever it changes to. */
const versionAndReason = {
  /** The Processing Declaration version the approval is tied to. */
  processingDeclarationVersion: z.string().trim().min(1).max(50),
  reason: reasonSchema,
};

/**
 * An approved change of status, with the evidence it was approved on. A suspension or a
 * Retirement stops the use of data rather than extending it, so it cites a reason and no
 * review (ADR-0040).
 */
export const moduleStatusChangeSchema = z.discriminatedUnion('status', [
  z
    .object({
      status: z.literal('activated'),
      ...versionAndReason,
      reviewReferences: reviewReferencesSchema,
    })
    .strict(),
  z.object({ status: z.enum(['suspended', 'retired']), ...versionAndReason }).strict(),
]);
export type ModuleStatusChange = z.infer<typeof moduleStatusChangeSchema>;
