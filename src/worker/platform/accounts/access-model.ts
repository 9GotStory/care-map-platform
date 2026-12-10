import type { Access, PermissionSet, Role } from '@shared/schemas/access';

/** Permission sets that only make sense on top of certain roles. */
const REQUIRES: Record<PermissionSet, readonly Role[] | undefined> = {
  event_coordinator: ['district_health_office_staff'],
  registry_steward: ['district_health_office_staff'],
  identifier_reveal: ['service_unit_staff', 'district_health_office_staff'],
  identifier_search: ['service_unit_staff', 'district_health_office_staff'],
  audit_viewer: undefined,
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

/** The grants only a second System Administrator may give (ADR-0038). */
type GuardedGrant = 'system_administrator' | 'audit_viewer';

/** Whether these roles include the System Administrator role. */
export function isSystemAdministrator(access: Pick<Access, 'roles'>): boolean {
  return access.roles.some((assignment) => assignment.role === 'system_administrator');
}

function guardedGrants(access: Access): GuardedGrant[] {
  const grants: GuardedGrant[] = [];
  if (isSystemAdministrator(access)) {
    grants.push('system_administrator');
  }
  if (access.permissionSets.includes('audit_viewer')) grants.push('audit_viewer');
  return grants;
}

/** Whether this access holds a grant that only a second System Administrator may give. */
export function holdsGuardedGrant(access: Access): boolean {
  return guardedGrants(access).length > 0;
}

/** Whether going from one access to the other gives a guarded grant not held before. */
export function addsGuardedGrant(current: Access, proposed: Access): boolean {
  const held = guardedGrants(current);
  return guardedGrants(proposed).some((grant) => !held.includes(grant));
}
