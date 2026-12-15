import type { SignedInAccount } from '../../platform/accounts/account-repository';
import { authorize, type ModulePermissions } from '../../platform/authorization/authorization';

/**
 * The Flood Module's permissions (ADR-0009, ADR-0015). Service Unit Staff and District
 * Health Office Staff see Flood Events and their lists; a System Administrator does not.
 */
export const FLOOD_ACTIONS = {
  viewEvents: 'event.view',
  viewList: 'event.view-list',
  declareEvent: 'event.declare',
} as const;

const VIEWING = [FLOOD_ACTIONS.viewEvents, FLOOD_ACTIONS.viewList];

/** District Health Office Staff's, and only with the Event Coordinator permission set besides (OI-52). */
const COORDINATING = [FLOOD_ACTIONS.declareEvent];

export const FLOOD_PERMISSIONS: ModulePermissions = {
  namespace: 'flood',
  actions: [...VIEWING, ...COORDINATING],
  roleGrants: {
    service_unit_staff: VIEWING,
    district_health_office_staff: [...VIEWING, ...COORDINATING],
  },
};

/** The permission set that declaring needs besides the role's action. */
export const COORDINATOR_SET = 'event_coordinator';

/** Whether this account is an Event Coordinator here: the role's action and the permission set, both. */
export const mayCoordinate = (account: SignedInAccount): boolean =>
  account.permissionSets.includes(COORDINATOR_SET) &&
  authorize(account, { permissions: FLOOD_PERMISSIONS, action: FLOOD_ACTIONS.declareEvent })
    .allowed;
