import { z } from 'zod';

/** A reviewer's retry of one failed delivery: the event and the subscribing Module. */
export const deliveryRetrySchema = z
  .object({
    eventId: z.string().uuid(),
    subscriber: z.string().trim().min(1).max(64),
  })
  .strict();
export type DeliveryRetry = z.infer<typeof deliveryRetrySchema>;
