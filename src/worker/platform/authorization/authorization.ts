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
  | { kind: 'geographic-scope' }
  | {
      kind: 'service-units';
      serviceUnitIds: readonly string[];
      /** The villages bounded grants reach besides, whichever unit their Persons are with (#115). */
      villageCodes: readonly string[];
    };

/**
 * The parts of a record whose access is decided field by field. Contact numbers
 * are their own field (#1, Authorization service; #16).
 */
export const PROTECTED_FIELDS = ['identity', 'residence', 'care', 'health', 'contact'] as const;
export type ProtectedField = (typeof PROTECTED_FIELDS)[number];

/** A Module's permissions (ADR-0015): its actions, in its own namespace, and who holds each. */
export interface ModulePermissions {
  namespace: string;
  actions: readonly string[];
  /** Those of them that take data out of the platform: a bounded grant never adds one (#115). */
  exportActions?: readonly string[];
  /** Those of them a bounded grant may add: none unless the Module opens them (BEH-007, #115). */
  grantableActions?: readonly string[];
  /** The actions each role holds in this Module; a role not named here holds none. */
  roleGrants?: Partial<Record<Role, readonly string[]>>;
}

/** What a bounded grant in force adds for the user who holds it (BEH-007, #115). */
export interface BoundedGrant {
  grantId: string;
  /** The permissions of the Module whose event it is for. */
  permissions: ModulePermissions;
  /** That event, by the Module's own reference. */
  eventReference: string;
  villageCodes: readonly string[];
  fields: readonly ProtectedField[];
  actions: readonly string[];
}

/** Whether a bounded grant may ever add this action of the Module: denied by default. */
export const isGrantable = (permissions: ModulePermissions, action: string): boolean =>
  permissions.grantableActions?.includes(action) === true &&
  permissions.exportActions?.includes(action) !== true;

export interface AuthorizationRequest {
  /** The Module the request is for: its permissions decide, and no other Module's. */
  permissions: ModulePermissions;
  action: string;
  fields?: readonly ProtectedField[];
  /** The Module's event the request is within; a bounded grant adds nothing without one (#115). */
  event?: string;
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
  | {
      allowed: true;
      organizationScope: OrganizationScope;
      context: AuthorizationContext;
      /** The bounded grants that widened it, by their IDs: each use is recorded (#115). */
      grantsUsed: readonly string[];
    }
  | { allowed: false };

const DENIED: AuthorizationDecision = { allowed: false };

/**
 * The Persons a role reaches (Spec #1 role table, the working baseline for OI-52).
 * A System Administrator reaches none (BEH-004).
 */
function personsReachedBy(
  assignment: RoleAssignment,
): { kind: 'geographic-scope' } | { kind: 'service-unit'; serviceUnitId: string } | undefined {
  switch (assignment.role) {
    case 'service_unit_staff':
      return { kind: 'service-unit', serviceUnitId: assignment.serviceUnitId };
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

/** Makes the context of an allowed request, frozen like the scope it is given. */
function issue(
  { permissions, action, fields = [] }: AuthorizationRequest,
  organizationScope: OrganizationScope,
): AuthorizationContext {
  const context: AuthorizationContext = Object.freeze({
    namespace: permissions.namespace,
    action,
    fields: Object.freeze([...fields]),
    organizationScope,
  });
  ISSUED.set(context, permissions);
  return context;
}

const NOBODY: OrganizationScope = Object.freeze({
  kind: 'service-units',
  serviceUnitIds: Object.freeze([]),
  villageCodes: Object.freeze([]),
});

/**
 * Decides an action that is about no Person, such as managing accounts, by the role alone (#97).
 * Its context covers no protected field and reaches nobody, so a System Administrator may ask a
 * Public Contract what says nothing of any Person, and nothing else (BEH-004).
 */
export function authorizeAboutNoPerson(
  { roles }: Pick<SignedInAccount, 'roles'>,
  { permissions, action }: Pick<AuthorizationRequest, 'permissions' | 'action'>,
): AuthorizationDecision {
  const held =
    permissions.actions.includes(action) &&
    roles.some(({ role }) => permissions.roleGrants?.[role]?.includes(action));
  if (!held) return DENIED;
  const context = issue({ permissions, action }, NOBODY);
  return { allowed: true, organizationScope: NOBODY, context, grantsUsed: [] };
}

export function authorize(
  account: Pick<SignedInAccount, 'roles' | 'boundedGrants'>,
  request: AuthorizationRequest,
): AuthorizationDecision {
  const { permissions, action, fields = [], event } = request;
  if (!permissions.actions.includes(action)) return DENIED;
  const scopes = account.roles
    .filter((assignment) => permissions.roleGrants?.[assignment.role]?.includes(action))
    .filter((assignment) =>
      fields.every((field) => FIELDS_BY_ROLE[assignment.role].includes(field)),
    )
    .map(personsReachedBy)
    .filter((scope) => scope !== undefined);
  const grants = (account.boundedGrants ?? []).filter(
    (grant) =>
      grant.permissions === permissions &&
      grant.eventReference === event &&
      grant.actions.includes(action) &&
      isGrantable(permissions, action) &&
      fields.every((field) => grant.fields.includes(field)),
  );
  if (scopes.length === 0 && grants.length === 0) return DENIED;
  // Whoever reaches everyone already is widened by no grant.
  const everyone = scopes.some((scope) => scope.kind === 'geographic-scope');
  // Frozen all the way down: a Module that holds the context cannot widen it.
  const organizationScope: OrganizationScope = Object.freeze(
    everyone
      ? { kind: 'geographic-scope' }
      : {
          kind: 'service-units',
          serviceUnitIds: Object.freeze([
            ...new Set(
              scopes.flatMap((scope) =>
                scope.kind === 'service-unit' ? [scope.serviceUnitId] : [],
              ),
            ),
          ]),
          villageCodes: Object.freeze([
            ...new Set(grants.flatMap(({ villageCodes }) => villageCodes)),
          ]),
        },
  );
  const context = issue(request, organizationScope);
  const grantsUsed = everyone ? [] : grants.map(({ grantId }) => grantId);
  return { allowed: true, organizationScope, context, grantsUsed };
}
