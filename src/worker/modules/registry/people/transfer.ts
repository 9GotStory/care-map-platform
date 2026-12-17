import { authorize } from '../../../platform/authorization/authorization';
import { REGISTRY_PERMISSIONS, TRANSFER_ACTIONS } from '../permissions';
import type { PersonRow } from './person-repository';

/** Whether a Person has a responsibility left to transfer: not once Deceased or Registered in Error (Spec #4). */
export const hasResponsibilityToTransfer = (
  row: Pick<PersonRow, 'serviceUnitId' | 'vitalStatus' | 'registrationStatus'>,
): boolean =>
  row.serviceUnitId !== null &&
  row.vitalStatus !== 'deceased' &&
  row.registrationStatus !== 'registered_in_error';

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
    hasResponsibilityToTransfer(row) &&
    row.registrationStatus === 'active' &&
    !pending
  );
}
