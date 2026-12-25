import { z } from 'zod';
import { serviceUnitIdSchema } from './master-data';
import { REASON_MAX_LENGTH, transferDecisionSchema } from './work-queues';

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

/** Transferring directly, by the office (#4 story 114): the unit that takes the Person over, and why. */
export const directTransferSchema = transferRequestSchema;
export type DirectTransfer = z.infer<typeof directTransferSchema>;

/** Withdrawing a request (#4 story 110): why, as deciding one asks it. */
export const transferWithdrawalSchema = transferDecisionSchema;
export type TransferWithdrawal = z.infer<typeof transferWithdrawalSchema>;

/** A page of the requests a unit made (#4 story 115). */
export const ownTransferListQuerySchema = z
  .object({ page: z.coerce.number().int().min(1).max(10_000).default(1) })
  .strict();
