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

/** A Module ID as it may appear in an address. */
export const moduleIdSchema = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);

/** An approved change of status, with the evidence it was approved on. */
export const moduleStatusChangeSchema = z
  .object({
    status: z.enum(['activated', 'suspended', 'retired']),
    /** The Processing Declaration version the approval is tied to. */
    processingDeclarationVersion: z.string().trim().min(1).max(50),
    /** References to the reviews and approval: references only, never personal data. */
    reviewReferences: z.array(z.string().trim().min(1).max(100)).min(1).max(10),
    reason: reasonSchema,
  })
  .strict();
export type ModuleStatusChange = z.infer<typeof moduleStatusChangeSchema>;
