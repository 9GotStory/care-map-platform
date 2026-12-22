import type { Access, PermissionSet, Role } from '@shared/schemas/access';

/** Permission sets that only make sense on top of certain roles. */
const REQUIRES: Record<PermissionSet, readonly Role[] | undefined> = {
  event_coordinator: ['district_health_office_staff'],
  registry_steward: ['district_health_office_staff'],
  identifier_reveal: ['service_unit_staff', 'district_health_office_staff'],
  identifier_search: ['service_unit_staff', 'district_health_office_staff'],
  audit_viewer: undefined,
  module_activation_approver: undefined,
};

/** Returns why this combination of roles and permission sets is not allowed, if it is not. */
export function accessProblem(access: Access): string | undefined {
  const roles = access.roles.map((assignment) => assignment.role);
  if (new Set(roles).size !== roles.length) return 'A role is given more than once';
  if (new Set(access.permissionSets).size !== access.permissionSets.length) {
    return 'A permission set is given more than once';
  }
  for (const set of access.permissionSets) {
    const needed = REQUIRES[set];
    if (needed && !needed.some((role) => roles.includes(role))) {
      return `The ${set} permission set needs one of the roles: ${needed.join(', ')}`;
    }
  }
  return undefined;
}

/** Whether these roles include the System Administrator role. */
export function isSystemAdministrator(access: Pick<Access, 'roles'>): boolean {
  return access.roles.some((assignment) => assignment.role === 'system_administrator');
}
