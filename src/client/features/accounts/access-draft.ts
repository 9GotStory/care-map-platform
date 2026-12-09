import type { RoleAssignment } from '@/features/session/queries';
import {
  PERMISSION_SET_LABEL,
  PERMISSION_SETS,
  ROLES,
  type PermissionSet,
  type Role,
} from './labels';
import type { Access } from './queries';

export interface AccessDraft {
  roles: Role[];
  serviceUnitId: string;
  permissionSets: PermissionSet[];
}

export function draftFrom(access: {
  roles: RoleAssignment[];
  permissionSets: readonly string[];
}): AccessDraft {
  const unit = access.roles.find((assignment) => assignment.role === 'service_unit_staff');
  return {
    roles: access.roles.map((assignment) => assignment.role),
    serviceUnitId: unit && 'serviceUnitId' in unit ? unit.serviceUnitId : '',
    permissionSets: access.permissionSets.filter(
      (set): set is PermissionSet => set in PERMISSION_SET_LABEL,
    ),
  };
}

export const EMPTY_DRAFT: AccessDraft = { roles: [], serviceUnitId: '', permissionSets: [] };

/** In the fixed order of the lists, as the server stores them. */
export function accessFrom(draft: AccessDraft): Access {
  const roles: RoleAssignment[] = ROLES.filter((role) => draft.roles.includes(role)).map((role) =>
    role === 'service_unit_staff' ? { role, serviceUnitId: draft.serviceUnitId.trim() } : { role },
  );
  return {
    roles,
    permissionSets: PERMISSION_SETS.filter((set) => draft.permissionSets.includes(set)),
  };
}
