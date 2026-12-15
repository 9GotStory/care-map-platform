import type { HeldPermissionSet } from '@shared/schemas/access';
import type { SignedInAccount } from '../accounts/account-repository';
import { authorize, type ModulePermissions } from './authorization';

/** The permission set that deciding a Flood Event or a PM2.5 Episode needs besides the role's action (OI-52). */
export const COORDINATOR_SET = 'event_coordinator' satisfies HeldPermissionSet;

/** Whether this account is an Event Coordinator for a Module's action: the role's action and the permission set, both. */
export const isEventCoordinatorFor = (
  account: SignedInAccount,
  permissions: ModulePermissions,
  action: string,
): boolean =>
  account.permissionSets.includes(COORDINATOR_SET) &&
  authorize(account, { permissions, action }).allowed;
