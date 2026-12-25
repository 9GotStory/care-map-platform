import type { Context } from 'hono';
import { CARE_RESPONSIBILITY_CHANGED } from '@shared/modules/registry';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import type { AppEnv } from '../../../platform/http/app-env';
import { refuse, type Refusal } from '../../../platform/http/refusal';
import { commitChange, type ExpectedRefusal } from '../../../platform/transactions';
import {
  DECEASED_MEANWHILE,
  DISPOSITION_STARTED_MEANWHILE,
  NOT_ACTIVE_MEANWHILE,
  PERSON_DECEASED,
  PERSON_NOT_ACTIVE,
  recordedBy,
  registryAction,
} from '../people/person-operation';
import { transferResolvedEvent, UNIT_CHANGED, UNIT_CHANGED_MEANWHILE } from '../people/transfer';
import { transferOutcomeStatement } from '../people/transfer-repository';
import { TRANSFER_DECISION_ACTIONS } from '../permissions';
import { ITEM_NOT_FOUND } from '../work-items/decision';
import { ALREADY_DECIDED } from '../work-items/work-item-repository';
import { assignmentStatement } from '../work-queues/unassigned-repository';
import { findTransfer, type TransferRow } from './transfer-queue';

/** How each answer to a request is recorded in the Audit Log. */
export const DECISION_ACTION = {
  approved: registryAction(TRANSFER_DECISION_ACTIONS.approve),
  rejected: registryAction(TRANSFER_DECISION_ACTIONS.reject),
} satisfies Record<string, AuditedAction>;

/** Two answers at once: the database keeps the first (story 18). */
const DECIDED_MEANWHILE: ExpectedRefusal = {
  matches: /UNIQUE constraint failed: registry_transfer_outcome\./,
  ...ALREADY_DECIDED,
};

/** The Transfer request behind a handle, or the refusal that says there is none. */
export async function transferBehind(
  c: Context<AppEnv>,
  handle: string,
): Promise<{ row: TransferRow } | { refusal: Refusal }> {
  const requestId = await c.var.handles.resolve('transfer-request', handle);
  const row = requestId ? await findTransfer(c.env.DB, requestId) : null;
  return row ? { row } : { refusal: { ...ITEM_NOT_FOUND, target: requestId } };
}

/**
 * Why a pending request can no longer be approved as it was asked, if it cannot: it then waits to
 * be rejected, shown with how the Person stands now (Spec #4 story 118).
 */
export function approvalRefusal(row: TransferRow): Refusal | null {
  if (row.vitalStatus === 'deceased') return PERSON_DECEASED;
  if (row.registrationStatus !== 'active') return PERSON_NOT_ACTIVE;
  return row.serviceUnitId === row.currentUnitId ? null : { ...UNIT_CHANGED, status: 409 };
}

/**
 * Answers a pending request with a reason (Spec #4 stories 10, 112, 113): approved, the receiving
 * unit becomes the Primary Responsible Unit from now on; rejected, nothing about the Person changes.
 */
export async function decideTransfer(
  c: Context<AppEnv>,
  outcome: keyof typeof DECISION_ACTION,
  handle: string,
  stated: string,
) {
  const audited = DECISION_ACTION[outcome];
  const found = await transferBehind(c, handle);
  if ('refusal' in found) return refuse(c, audited, found.refusal);
  const { row } = found;
  const refused = (refusal: Refusal) => refuse(c, audited, { ...refusal, target: row.personId });
  if (row.outcome !== null) return refused({ ...ALREADY_DECIDED, status: 409 });
  const reason = stated.trim();
  if (reason === '') {
    return refused({
      code: 'REASON_REQUIRED',
      message: 'State the reason for this decision',
      status: 422,
    });
  }
  const outdated = outcome === 'approved' ? approvalRefusal(row) : null;
  if (outdated) return refused(outdated);
  const recorded = recordedBy(c);
  await commitChange(c.env.DB, {
    changes: [
      transferOutcomeStatement(c.env.DB, {
        requestId: row.requestId,
        outcome,
        reason,
        ...recorded,
      }),
      ...(outcome === 'approved'
        ? [
            assignmentStatement(c.env.DB, {
              personId: row.personId,
              version: row.careVersion + 1,
              serviceUnitId: row.receivingUnitId,
              reason,
              effectiveFrom: recorded.recordedAt,
              source: 'transfer',
              at: recorded.recordedAt,
              by: recorded.recordedBy,
            }),
          ]
        : []),
    ],
    events: [
      transferResolvedEvent(c, row.requestId, outcome),
      ...(outcome === 'approved'
        ? [
            c.var.outbox.event({
              ...CARE_RESPONSIBILITY_CHANGED,
              aggregateId: row.personId,
              aggregateVersion: row.careVersion + 1,
              payload: {},
            }),
          ]
        : []),
    ],
    audit: c.var.audit,
    // Traced with its reason (Spec #4 story 120); never the units before or after.
    entry: { ...audited, outcome: 'granted', targetReference: row.personId, reason },
    refusals: [
      DECIDED_MEANWHILE,
      UNIT_CHANGED_MEANWHILE,
      DECEASED_MEANWHILE,
      NOT_ACTIVE_MEANWHILE,
      DISPOSITION_STARTED_MEANWHILE,
    ],
  });
  return c.json({ decided: true as const });
}
