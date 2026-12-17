import { authorize } from '../../../platform/authorization/authorization';
import {
  INACTIVE_ACTIONS,
  MOVED_OUT_ACTIONS,
  REGISTERED_IN_ERROR_ACTIONS,
  REGISTRY_PERMISSIONS,
  RETURN_ACTIONS,
} from '../permissions';
import type { PersonRow } from './person-repository';
import type { StatusOperation } from './registration-status-repository';

type Account = Parameters<typeof authorize>[0] & { permissionSets: readonly string[] };

const ACTION_OF: Record<StatusOperation, string> = {
  moved_out: MOVED_OUT_ACTIONS.record,
  set_inactive: INACTIVE_ACTIONS.set,
  return_to_active: RETURN_ACTIONS.returnToActive,
  registered_in_error: REGISTERED_IN_ERROR_ACTIONS.mark,
  error_reversal: REGISTERED_IN_ERROR_ACTIONS.reverse,
};

/** What can follow the status a Person has: a death leaves only whether the record is in error. */
function changesAfter({ registrationStatus, vitalStatus }: PersonRow): StatusOperation[] {
  if (registrationStatus === 'registered_in_error') return ['error_reversal'];
  if (vitalStatus === 'deceased') return ['registered_in_error'];
  return registrationStatus === 'active'
    ? ['moved_out', 'set_inactive', 'registered_in_error']
    : ['return_to_active', 'registered_in_error'];
}

/**
 * The changes of Registration Status the person page offers this reader (#22). Each operation
 * decides again, also on what the page says may stand in its way.
 */
export const statusChangesOffered = (account: Account, row: PersonRow): StatusOperation[] =>
  changesAfter(row).filter(
    (operation) =>
      authorize(account, { permissions: REGISTRY_PERMISSIONS, action: ACTION_OF[operation] })
        .allowed &&
      ((operation !== 'registered_in_error' && operation !== 'error_reversal') ||
        account.permissionSets.includes('registry_steward')),
  );
