import { z } from 'zod';
import { serviceUnitIdSchema } from './master-data';
import { REASON_MAX_LENGTH } from './work-queues';

/**
 * Requesting a Transfer from the person page (#1 story 96; #4 story 107): the
 * receiving Service Unit and why. The server refuses an empty reason itself.
 */
export const transferRequestSchema = z
  .object({
    receivingUnitId: serviceUnitIdSchema,
    reason: z.string().max(REASON_MAX_LENGTH),
  })
  .strict();
export type TransferRequest = z.infer<typeof transferRequestSchema>;
