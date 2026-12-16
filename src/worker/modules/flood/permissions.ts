import type { SignedInAccount } from '../../platform/accounts/account-repository';
import type { ModulePermissions } from '../../platform/authorization/authorization';
import { isEventCoordinatorFor } from '../../platform/authorization/event-coordinator';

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

/** Whether this account is an Event Coordinator here. */
export const mayCoordinate = (account: SignedInAccount): boolean =>
  isEventCoordinatorFor(account, FLOOD_PERMISSIONS, FLOOD_ACTIONS.declareEvent);
