import { z } from 'zod';
import { serviceUnitIdSchema } from './master-data';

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
