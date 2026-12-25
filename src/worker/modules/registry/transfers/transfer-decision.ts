import type { Context } from 'hono';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import type { AppEnv } from '../../../platform/http/app-env';
import { refuse, type Refusal } from '../../../platform/http/refusal';
import { commitChange, type ExpectedRefusal } from '../../../platform/transactions';
import {
  PERSON_DECEASED,
  PERSON_NOT_ACTIVE,
  recordedBy,
  registryAction,
} from '../people/person-operation';
import {
  isOfUnits,
  TRANSFER_MEANWHILE,
  transferResolvedEvent,
  transferTo,
  UNIT_CHANGED,
} from '../people/transfer';
import { transferOutcomeStatement } from '../people/transfer-repository';
import { TRANSFER_ACTIONS, TRANSFER_DECISION_ACTIONS } from '../permissions';
import { ITEM_NOT_FOUND } from '../work-items/decision';
import { ALREADY_DECIDED } from '../work-items/work-item-repository';
import { findTransfer, type TransferRow } from './transfer-queue';

/** How each answer to a request, or its withdrawal, is recorded in the Audit Log. */
export const SETTLEMENT_ACTION = {
  approved: registryAction(TRANSFER_DECISION_ACTIONS.approve),
  rejected: registryAction(TRANSFER_DECISION_ACTIONS.reject),
  withdrawn: registryAction(TRANSFER_ACTIONS.withdraw),
} satisfies Record<string, AuditedAction>;

/** Two answers at once: the database keeps the first (story 18). */
const DECIDED_MEANWHILE: ExpectedRefusal = {
  matches: /UNIQUE constraint failed: registry_transfer_outcome\./,
  ...ALREADY_DECIDED,
};

type FoundTransfer = { row: TransferRow } | { refusal: Refusal };

/** The Transfer request behind a handle, or the refusal that says there is none. */
export async function transferBehind(c: Context<AppEnv>, handle: string): Promise<FoundTransfer> {
  const requestId = await c.var.handles.resolve('transfer-request', handle);
  const row = requestId ? await findTransfer(c.env.DB, requestId) : null;
  return row ? { row } : { refusal: { ...ITEM_NOT_FOUND, target: requestId } };
}

/** The same, of the requests the caller's unit made: another unit's is no such request to it. */
async function ownTransferBehind(c: Context<AppEnv>, handle: string): Promise<FoundTransfer> {
  const found = await transferBehind(c, handle);
  if ('refusal' in found || isOfUnits(c.var.organizationScope, found.row.requestingUnitId)) {
    return found;
  }
  return { refusal: { ...ITEM_NOT_FOUND, target: found.row.requestId } };
}

/**
 * Why a pending request can no longer be approved as it was asked, if it cannot: it then waits to
 * be rejected, shown with how the Person stands now (Spec #4 story 117).
 */
export function approvalRefusal(row: TransferRow) {
  if (row.vitalStatus === 'deceased') return PERSON_DECEASED;
  if (row.registrationStatus !== 'active') return PERSON_NOT_ACTIVE;
  return row.serviceUnitId === row.currentUnitId
    ? null
    : ({ ...UNIT_CHANGED, status: 409 } as const);
}

/**
 * Settles a pending request with a reason (Spec #4 stories 10, 110, 112, 113): approved, the
 * receiving unit becomes the Primary Responsible Unit from now on; rejected or withdrawn, nothing
 * about the Person changes.
 */
async function settleTransfer(
  c: Context<AppEnv>,
  outcome: keyof typeof SETTLEMENT_ACTION,
  found: FoundTransfer,
  stated: string,
) {
  const audited = SETTLEMENT_ACTION[outcome];
  if ('refusal' in found) return refuse(c, audited, found.refusal);
  const { row } = found;
  const refused = (refusal: Refusal) => refuse(c, audited, { ...refusal, target: row.personId });
  if (row.outcome !== null) return refused({ ...ALREADY_DECIDED, status: 409 });
  const reason = stated.trim();
  if (reason === '') {
    return refused({
      code: 'REASON_REQUIRED',
      message:
        outcome === 'withdrawn'
          ? 'State the reason for this withdrawal'
          : 'State the reason for this decision',
      status: 422,
    });
  }
  const outdated = outcome === 'approved' ? approvalRefusal(row) : null;
  if (outdated) return refused(outdated);
  const recorded = recordedBy(c);
  const moved = outcome === 'approved' ? transferTo(c, row, { ...row, reason }, recorded) : null;
  await commitChange(c.env.DB, {
    changes: [
      transferOutcomeStatement(c.env.DB, {
        requestId: row.requestId,
        outcome,
        reason,
        ...recorded,
      }),
      ...(moved ? [moved.change] : []),
    ],
    events: [transferResolvedEvent(c, row.requestId, outcome), ...(moved ? [moved.event] : [])],
    audit: c.var.audit,
    // Traced with its reason (Spec #4 story 120); never the units before or after.
    entry: { ...audited, outcome: 'granted', targetReference: row.personId, reason },
    refusals: [DECIDED_MEANWHILE, ...TRANSFER_MEANWHILE],
  });
  return c.json({ decided: true as const });
}

/** The office's answer to a request (Spec #4 stories 112, 113). */
export const decideTransfer = async (
  c: Context<AppEnv>,
  outcome: 'approved' | 'rejected',
  handle: string,
  reason: string,
) => settleTransfer(c, outcome, await transferBehind(c, handle), reason);

/** A unit taking back a request of its own (Spec #4 story 110). */
export const withdrawTransfer = async (c: Context<AppEnv>, handle: string, reason: string) =>
  settleTransfer(c, 'withdrawn', await ownTransferBehind(c, handle), reason);
