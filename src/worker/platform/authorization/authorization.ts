import type { Role, RoleAssignment } from '@shared/schemas/access';
import type { SignedInAccount } from '../accounts/account-repository';

/**
 * The central authorization service (ADR-0009, #1): deny by default, deciding
 * every request on its action, Organization Scope, Module Scope and Field-level
 * Access. A Module declares its actions and which roles may take them; the
 * Platform decides whose Persons each role reaches. Anything it cannot decide
 * is denied.
 */

/** Whose Persons a request may reach; applied inside each query, never afterwards. */
export type OrganizationScope =
  { kind: 'geographic-scope' } | { kind: 'service-units'; serviceUnitIds: readonly string[] };

/**
 * The parts of a record whose access is decided field by field. Contact numbers
 * are their own field (#1, Authorization service; #16).
 */
export type ProtectedField = 'identity' | 'residence' | 'care' | 'health' | 'contact';

/** A Module's permissions (ADR-0015): its actions, in its own namespace, and who holds each. */
export interface ModulePermissions {
  namespace: string;
  actions: readonly string[];
  /** The actions each role holds in this Module; a role not named here holds none. */
  roleGrants?: Partial<Record<Role, readonly string[]>>;
}

export interface AuthorizationRequest {
  /** The Module the request is for: its permissions decide, and no other Module's. */
  permissions: ModulePermissions;
  action: string;
  fields?: readonly ProtectedField[];
}

/**
 * A decision of this service, carried by every Public Contract call (ADR-0009,
 * ADR-0013): which Module's action was allowed, for which fields, over whose
 * Persons. Only this service makes one.
 */
export interface AuthorizationContext {
  readonly namespace: string;
  readonly action: string;
  readonly fields: readonly ProtectedField[];
  readonly organizationScope: OrganizationScope;
}

/**
 * The contexts this service made, each with the permissions it was decided on.
 * A copy, or one made up elsewhere, is not among them.
 */
const ISSUED = new WeakMap<AuthorizationContext, ModulePermissions>();

/** The permissions a context was decided on, if this service issued it (BEH-062). */
export const permissionsDeciding = (value: unknown): ModulePermissions | undefined =>
  typeof value === 'object' && value !== null
    ? ISSUED.get(value as AuthorizationContext)
    : undefined;

export type AuthorizationDecision =
  | { allowed: true; organizationScope: OrganizationScope; context: AuthorizationContext }
  | { allowed: false };

const DENIED: AuthorizationDecision = { allowed: false };

/**
 * The Persons a role reaches (Spec #1 role table, the working baseline for OI-52).
 * A System Administrator reaches none (BEH-004).
 */
function personsReachedBy(assignment: RoleAssignment): OrganizationScope | undefined {
  switch (assignment.role) {
    case 'service_unit_staff':
      return { kind: 'service-units', serviceUnitIds: [assignment.serviceUnitId] };
    case 'district_health_office_staff':
      return { kind: 'geographic-scope' };
    case 'system_administrator':
      return undefined;
  }
}

/** The fields each role may see of a Person it reaches. The full identifier waits for #13. */
const FIELDS_BY_ROLE: Record<Role, readonly ProtectedField[]> = {
  service_unit_staff: ['identity', 'residence', 'care', 'health', 'contact'],
  district_health_office_staff: ['identity', 'residence', 'care', 'health', 'contact'],
  system_administrator: [],
};

export function authorize(
  account: Pick<SignedInAccount, 'roles'>,
  request: AuthorizationRequest,
): AuthorizationDecision {
  const { permissions, action, fields = [] } = request;
  if (!permissions.actions.includes(action)) return DENIED;
  const scopes = account.roles
    .filter((assignment) => permissions.roleGrants?.[assignment.role]?.includes(action))
    .filter((assignment) =>
      fields.every((field) => FIELDS_BY_ROLE[assignment.role].includes(field)),
    )
    .map(personsReachedBy)
    .filter((scope) => scope !== undefined);
  if (scopes.length === 0) return DENIED;
  // Frozen all the way down: a Module that holds the context cannot widen it.
  const organizationScope: OrganizationScope = Object.freeze(
    scopes.some((scope) => scope.kind === 'geographic-scope')
      ? { kind: 'geographic-scope' }
      : {
          kind: 'service-units',
          serviceUnitIds: Object.freeze([
            ...new Set(
              scopes.flatMap((scope) =>
                scope.kind === 'service-units' ? scope.serviceUnitIds : [],
              ),
            ),
          ]),
        },
  );
  const context: AuthorizationContext = Object.freeze({
    namespace: permissions.namespace,
    action,
    fields: Object.freeze([...fields]),
    organizationScope,
  });
  ISSUED.set(context, permissions);
  return { allowed: true, organizationScope, context };
}
