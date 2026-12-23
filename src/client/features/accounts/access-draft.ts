import {
  PERMISSION_SETS,
  ROLES,
  type HeldPermissionSet,
  type PermissionSet,
  type Role,
  type RoleAssignment,
} from '@shared/schemas/access';
import type { Access } from '@shared/schemas/access';
import type { ShownRole } from './queries';

export interface AccessDraft {
  roles: Role[];
  serviceUnitId: string;
  permissionSets: PermissionSet[];
}

/**
 * A set account management cannot grant is left out: it is neither shown nor sent. Nor is a unit
 * master data does not hold, so that another has to be chosen (#97).
 */
export function draftFrom(access: {
  roles: ShownRole[];
  permissionSets: readonly HeldPermissionSet[];
}): AccessDraft {
  const unit = access.roles.find((assignment) => assignment.role === 'service_unit_staff');
  return {
    roles: access.roles.map((assignment) => assignment.role),
    serviceUnitId: unit && unit.serviceUnit.state !== 'unknown' ? unit.serviceUnitId : '',
    permissionSets: PERMISSION_SETS.filter((set) => access.permissionSets.includes(set)),
  };
}

export const EMPTY_DRAFT: AccessDraft = { roles: [], serviceUnitId: '', permissionSets: [] };

/** In the fixed order of the lists, as the server stores them. */
export function accessFrom(draft: AccessDraft): Access {
  const roles: RoleAssignment[] = ROLES.filter((role) => draft.roles.includes(role)).map((role) =>
    role === 'service_unit_staff' ? { role, serviceUnitId: draft.serviceUnitId } : { role },
  );
  return {
    roles,
    permissionSets: PERMISSION_SETS.filter((set) => draft.permissionSets.includes(set)),
  };
}
