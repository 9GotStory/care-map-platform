import type { TransferDecision } from '@shared/schemas/work-queues';
import { unitTransfersClient } from '@/lib/api';
import { unwrap } from './work-queue-queries';

/** The root of what a unit reads of its own Transfer requests. */
export const UNIT_TRANSFERS_KEY = ['unit-transfers'] as const;

/** Takes back a request this unit made, with the reason (Spec #4 story 110). */
export const withdrawTransfer = async (handle: string, withdrawal: TransferDecision) =>
  unwrap(
    await unitTransfersClient[':handle'].withdrawal.$post({ param: { handle }, json: withdrawal }),
  );
