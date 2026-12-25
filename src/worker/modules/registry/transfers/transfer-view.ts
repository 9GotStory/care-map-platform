import type { Context } from 'hono';
import { displayNamesOf } from '../../../platform/accounts/account-repository';
import type { AppEnv } from '../../../platform/http/app-env';
import { responsibleUnitOf } from '../people/person-repository';
import { stampOf } from '../people/stamp';
import { standingOf } from '../work-items/queue-list';
import { whereFrom } from '../work-queues/queue-row';
import { approvalRefusal } from './transfer-decision';
import type { TransferRow } from './transfer-queue';

/** What became of a request: its outcome, why, who and when (Spec #4 story 12). */
function resolutionOf(row: TransferRow, names: Map<string, string>) {
  const { outcome, outcomeReason, cancelledBecause, decidedAt, decidedBy } = row;
  if (outcome === null || decidedAt === null || decidedBy === null) return null;
  return {
    outcome,
    reason: outcomeReason,
    cancelledBecause,
    decided: stampOf({ recordedAt: decidedAt, recordedBy: decidedBy }, names),
  };
}

/**
 * A Transfer request as the office decides it (Spec #4 stories 8, 111): who asked and why, from
 * which unit to which, and how the Person stands now, which may have changed since.
 */
export async function transferView(c: Context<AppEnv>, row: TransferRow) {
  const names = await displayNamesOf(
    c.env.DB,
    [row.openedBy, row.decidedBy].filter((userId) => userId !== null),
  );
  const { state, waitedDays } = standingOf(row, c.var.now());
  return {
    request: {
      state,
      opened: stampOf({ recordedAt: row.openedAt, recordedBy: row.openedBy }, names),
      waitedDays,
      requestingUnit: { serviceUnitId: row.requestingUnitId, name: row.requestingUnitName },
      currentUnit: { serviceUnitId: row.currentUnitId, name: row.currentUnitName },
      receivingUnit: { serviceUnitId: row.receivingUnitId, name: row.receivingUnitName },
      reason: row.reason,
      resolution: resolutionOf(row, names),
    },
    person: {
      handle: await c.var.handles.issue('person', row.personId),
      fullName: row.fullName,
      ...whereFrom(row),
      responsibleUnit: responsibleUnitOf(row),
      vitalStatus: row.vitalStatus,
      registrationStatus: row.registrationStatus,
    },
    // Why this can no longer be approved, only rejected; null while it can, or once decided.
    cannotApprove: state === 'open' ? (approvalRefusal(row)?.code ?? null) : null,
  };
}
