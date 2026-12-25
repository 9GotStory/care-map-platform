import type { Context } from 'hono';
import { TRANSFER_REQUEST_RESOLVED } from '@shared/modules/registry';
import type { TransferOutcome } from '@shared/schemas/work-queues';
import { authorize } from '../../../platform/authorization/authorization';
import type { AppEnv } from '../../../platform/http/app-env';
import type { ExpectedRefusal } from '../../../platform/transactions';
import { REGISTRY_PERMISSIONS, TRANSFER_ACTIONS, TRANSFER_DECISION_ACTIONS } from '../permissions';
import type { PersonRow } from './person-repository';

/** The unit a Transfer would take the Person from is no longer the one responsible for them. */
export const UNIT_CHANGED = {
  code: 'RESPONSIBLE_UNIT_CHANGED',
  message: 'Another unit became the Primary Responsible Unit',
} as const;

/** It changed while a Transfer was being requested, approved or performed. */
export const UNIT_CHANGED_MEANWHILE: ExpectedRefusal = {
  matches:
    /a transfer is requested from the unit responsible|UNIQUE constraint failed: registry_care_responsibility_version\./,
  ...UNIT_CHANGED,
};

/** Whether a Person has a responsibility left to transfer: not once Deceased or Registered in Error (Spec #4). */
export const hasResponsibilityToTransfer = (
  row: Pick<PersonRow, 'serviceUnitId' | 'vitalStatus' | 'registrationStatus'>,
): boolean =>
  row.serviceUnitId !== null &&
  row.vitalStatus !== 'deceased' &&
  row.registrationStatus !== 'registered_in_error';

/** Whether a Transfer can begin now: the Person is Active, has a unit, and nothing is pending. */
const transferable = (row: PersonRow, pending: boolean): boolean =>
  hasResponsibilityToTransfer(row) && row.registrationStatus === 'active' && !pending;

/**
 * Whether the person page offers this reader to request a Transfer: staff of the
 * Primary Responsible Unit, while the Person is Active and nothing is pending. No unit can
 * begin to be responsible for someone who is not Active (#22). The request decides again.
 */
export function mayRequestTransfer(
  account: Parameters<typeof authorize>[0],
  row: PersonRow,
  pending: boolean,
): boolean {
  const decision = authorize(account, {
    permissions: REGISTRY_PERMISSIONS,
    action: TRANSFER_ACTIONS.request,
    fields: ['care'],
  });
  return (
    decision.allowed &&
    decision.organizationScope.kind === 'service-units' &&
    decision.organizationScope.serviceUnitIds.some((unit) => unit === row.serviceUnitId) &&
    transferable(row, pending)
  );
}

/** Whether the person page offers this reader to transfer the Person directly: the office alone (#59). */
export const mayTransfer = (
  account: Parameters<typeof authorize>[0],
  row: PersonRow,
  pending: boolean,
): boolean =>
  authorize(account, {
    permissions: REGISTRY_PERMISSIONS,
    action: TRANSFER_DECISION_ACTIONS.perform,
    fields: ['care'],
  }).allowed && transferable(row, pending);

/** The event that tells a request was settled, and how. */
export const transferResolvedEvent = (
  c: Context<AppEnv>,
  requestId: string,
  outcome: TransferOutcome,
) =>
  c.var.outbox.event({
    ...TRANSFER_REQUEST_RESOLVED,
    aggregateId: requestId,
    // A request is settled once, so its outcome is its only version.
    aggregateVersion: 1,
    payload: { outcome },
  });
