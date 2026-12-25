import type { Context } from 'hono';
import type { TransferCancellation } from '@shared/schemas/work-queues';
import type { AuditEntryInput } from '../../../platform/audit/audit-log';
import type { AppEnv } from '../../../platform/http/app-env';
import type { ExpectedRefusal } from '../../../platform/transactions';
import { CANCEL_TRANSFER_AUDIT_ACTION } from '../permissions';
import { recordedBy, registryAction } from './person-operation';
import { transferResolvedEvent } from './transfer';
import {
  noTransferPendingStatement,
  transferOutcomeStatement,
  type TransferRequestRow,
} from './transfer-repository';

/**
 * A death or a record Registered in Error leaves nothing to transfer, so it cancels what was asked
 * for the Person (Spec #4 story 117; #59): shown before it is confirmed, and saved with it.
 */

/** The receiving units of the requests that would be cancelled, as a page shows them beforehand. */
export const cancelledTransfersView = (pending: readonly TransferRequestRow[]) =>
  pending.map(({ receivingUnitId, receivingUnitName }) => ({
    serviceUnitId: receivingUnitId,
    name: receivingUnitName,
  }));

/** The same requests as parts of the token a confirmation gives back. */
export const cancelledTransfersSeen = (pending: readonly TransferRequestRow[]): string[] =>
  pending.map(({ requestId }) => `transfer ${requestId}`);

/** Cancels these requests with the change they are part of, which none may outlive. */
export function cancelTransfers(
  c: Context<AppEnv>,
  personId: string,
  pending: readonly TransferRequestRow[],
  cancelledBecause: TransferCancellation,
): { changes: D1PreparedStatement[]; events: D1PreparedStatement[]; entries: AuditEntryInput[] } {
  return {
    changes: [
      ...pending.map(({ requestId }) =>
        transferOutcomeStatement(c.env.DB, {
          requestId,
          outcome: 'cancelled',
          cancelledBecause,
          ...recordedBy(c),
        }),
      ),
      noTransferPendingStatement(c.env.DB, personId),
    ],
    events: pending.map(({ requestId }) => transferResolvedEvent(c, requestId, 'cancelled')),
    // The cause stays with the request: the Audit Log says no more than that it was cancelled.
    entries: pending.map(() => ({
      ...registryAction(CANCEL_TRANSFER_AUDIT_ACTION),
      outcome: 'granted',
      targetReference: personId,
    })),
  };
}

/** What was pending changed after it was shown: another was asked for, or one was decided. */
export const PENDING_TRANSFERS_CHANGED: ExpectedRefusal = {
  matches: /(UNIQUE|NOT NULL) constraint failed: registry_transfer_outcome\./,
  code: 'CONSEQUENCES_CHANGED',
  message: 'What this would cancel has changed; read it again',
};
