import { z } from 'zod';

/** The fixed roles (ADR-0009). There is no role editor; changing this list is a code change. */
export const ROLES = [
  'service_unit_staff',
  'district_health_office_staff',
  'system_administrator',
] as const;
export type Role = (typeof ROLES)[number];

/** The fixed permission sets. Rows still open in OI-52 are not built. */
export const PERMISSION_SETS = [
  'event_coordinator',
  'registry_steward',
  'identifier_reveal',
  'identifier_search',
  'audit_viewer',
] as const;
export type PermissionSet = (typeof PERMISSION_SETS)[number];

export type RoleAssignment =
  | { role: 'service_unit_staff'; serviceUnitId: string }
  | { role: 'district_health_office_staff' | 'system_administrator' };

export const roleAssignmentSchema = z.discriminatedUnion('role', [
  z
    .object({
      role: z.literal('service_unit_staff'),
      serviceUnitId: z.string().trim().min(1).max(50),
    })
    .strict(),
  z.object({ role: z.enum(['district_health_office_staff', 'system_administrator']) }).strict(),
]);

export const accessSchema = z.object({
  roles: z.array(roleAssignmentSchema).min(1).max(ROLES.length),
  permissionSets: z.array(z.enum(PERMISSION_SETS)).max(PERMISSION_SETS.length),
});

export type Access = z.infer<typeof accessSchema>;

/** Why a reason is required: every account change is recorded with who, when and why. */
export const reasonSchema = z.string().trim().min(1).max(500);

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

/** The order the home follows: District Health Office Staff, Service Unit Staff, System Administrator. */
export const HOME_ORDER: readonly Role[] = [
  'district_health_office_staff',
  'service_unit_staff',
  'system_administrator',
];
