import { z } from 'zod';

/** The fixed roles (ADR-0009). There is no role editor; changing this list is a code change. */
export const ROLES = [
  'service_unit_staff',
  'district_health_office_staff',
  'system_administrator',
] as const;
export type Role = (typeof ROLES)[number];

/** The fixed permission sets account management grants. Rows still open in OI-52 are not built. */
export const PERMISSION_SETS = [
  'event_coordinator',
  'registry_steward',
  'identifier_reveal',
  'identifier_search',
  'audit_viewer',
  'module_activation_approver',
] as const;
export type PermissionSet = (typeof PERMISSION_SETS)[number];

/**
 * Permission sets an account may hold but account management cannot yet grant:
 * OI-52 has not named their holders, so only fixtures give them.
 */
export const UNGRANTABLE_PERMISSION_SETS = ['delivery_reviewer', 'disposition_approver'] as const;

/**
 * Every permission set an account may hold. The database takes a grant of these alone: a new
 * one also needs a migration that inserts it into `platform_permission_set` (#79).
 */
export const HELD_PERMISSION_SETS = [...PERMISSION_SETS, ...UNGRANTABLE_PERMISSION_SETS] as const;
export type HeldPermissionSet = (typeof HELD_PERMISSION_SETS)[number];

/** The order the home follows: District Health Office Staff, Service Unit Staff, System Administrator. */
export const HOME_ORDER: readonly Role[] = [
  'district_health_office_staff',
  'service_unit_staff',
  'system_administrator',
];

/** A role as it is held: Service Unit Staff always with their unit, the others without one. */
export const roleAssignmentSchema = z.discriminatedUnion('role', [
  z
    .object({
      role: z.literal('service_unit_staff'),
      serviceUnitId: z.string().trim().min(1).max(50),
    })
    .strict(),
  z.object({ role: z.enum(['district_health_office_staff', 'system_administrator']) }).strict(),
]);
export type RoleAssignment = z.infer<typeof roleAssignmentSchema>;

/** The role whose home an account starts on, by HOME_ORDER (information architecture §2). */
export function homeRoleOf(roles: readonly Pick<RoleAssignment, 'role'>[]): Role | undefined {
  return HOME_ORDER.find((role) => roles.some((held) => held.role === role));
}

/** The roles and permission sets a User Account holds. */
export const accessSchema = z.object({
  roles: z.array(roleAssignmentSchema).min(1).max(ROLES.length),
  permissionSets: z.array(z.enum(PERMISSION_SETS)).max(PERMISSION_SETS.length),
});
export type Access = z.infer<typeof accessSchema>;

/** The authority an actor acted under, as the Audit Log records it with each entry. */
export const authorizationContextSchema = z.object({
  roles: z.array(roleAssignmentSchema),
  permissionSets: z.array(z.enum(HELD_PERMISSION_SETS)),
});
export type AuthorizationContext = z.infer<typeof authorizationContextSchema>;

/** Every account change is recorded with who, when and why, so a reason is required. */
export const reasonSchema = z.string().trim().min(1).max(500);
