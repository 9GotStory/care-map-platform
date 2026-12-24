import type { SignedInAccount } from '../../platform/accounts/account-repository';
import {
  authorize,
  type AuthorizationDecision,
  type ModulePermissions,
  type ProtectedField,
} from '../../platform/authorization/authorization';
import {
  COORDINATOR_SET,
  isEventCoordinatorFor,
} from '../../platform/authorization/event-coordinator';

/**
 * The Flood Module's permissions (ADR-0009, ADR-0015). Service Unit Staff and District
 * Health Office Staff see Flood Events and their lists; a System Administrator does not.
 */
export const FLOOD_ACTIONS = {
  viewEvents: 'event.view',
  viewList: 'event.view-list',
  recordStatus: 'evacuation-status.record',
  enrolInEmergency: 'emergency-enrollment.record',
  declareEvent: 'event.declare',
  adjustArea: 'event.adjust-area',
  correctEvent: 'event.correct',
  overridePriority: 'priority-override.record',
} as const;

const VIEWING = [FLOOD_ACTIONS.viewEvents, FLOOD_ACTIONS.viewList];

/** Following people through an event: a unit its own, the District Health Office anyone (Spec #2 story 52). */
const FOLLOWING = [...VIEWING, FLOOD_ACTIONS.recordStatus, FLOOD_ACTIONS.enrolInEmergency];

/** District Health Office Staff's, and only with the Event Coordinator permission set besides (OI-52). */
const COORDINATING = [
  FLOOD_ACTIONS.declareEvent,
  FLOOD_ACTIONS.adjustArea,
  FLOOD_ACTIONS.correctEvent,
];

/**
 * Its own permission (Spec #2 story 59): District Health Office Staff's, for anyone in the
 * district ("ปรับโดย สสอ.", DESIGN.md). Provisional until OI-52 names the holder (Product
 * Owner, 2026-12-19, #31).
 */
const OVERRIDING = [FLOOD_ACTIONS.overridePriority];

/** How a withdrawal of an override is recorded in the Audit Log: it needs the same permission. */
export const WITHDRAW_OVERRIDE_AUDIT_ACTION = 'priority-override.withdraw';

export const FLOOD_PERMISSIONS: ModulePermissions = {
  namespace: 'flood',
  actions: [...FOLLOWING, ...COORDINATING, ...OVERRIDING],
  roleGrants: {
    service_unit_staff: FOLLOWING,
    district_health_office_staff: [...FOLLOWING, ...COORDINATING, ...OVERRIDING],
  },
};

/** Whether this account is an Event Coordinator here. */
export const mayCoordinate = (account: SignedInAccount): boolean =>
  isEventCoordinatorFor(account, FLOOD_PERMISSIONS, FLOOD_ACTIONS.declareEvent);

/**
 * Whether this account may add a Person found during an event, and among whom (GLOSSARY:
 * Emergency Enrollment): Service Unit Staff among their own, and District Health Office Staff
 * anywhere, but only as an Event Coordinator. Someone who is both, and no coordinator, adds as
 * the staff of their unit.
 */
export function decideEmergencyEnrollment(
  { roles, permissionSets }: SignedInAccount,
  fields: readonly ProtectedField[] = [],
): AuthorizationDecision {
  const coordinates = permissionSets.includes(COORDINATOR_SET);
  return authorize(
    { roles: roles.filter(({ role }) => coordinates || role !== 'district_health_office_staff') },
    { permissions: FLOOD_PERMISSIONS, action: FLOOD_ACTIONS.enrolInEmergency, fields },
  );
}

/** Whether this account may override an Evacuation Priority: its own permission (story 59). */
export const mayOverridePriority = ({ roles }: SignedInAccount): boolean =>
  authorize({ roles }, { permissions: FLOOD_PERMISSIONS, action: FLOOD_ACTIONS.overridePriority })
    .allowed;
