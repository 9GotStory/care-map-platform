import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { requirePermission } from '../platform/authorization/require-permission';
import type {
  AuthorizationContext,
  ModulePermissions,
} from '../platform/authorization/authorization';
import type { AppEnv } from '../platform/http/app-env';
import type { BackendModuleManifest } from '../platform/modules/manifest';
import { registryContractOf } from '../modules/registry/public-contract';

/** Its own actions, in its own namespace: registry access grants none of them (#1 story 17). */
const EXAMPLE_PERMISSIONS: ModulePermissions = {
  namespace: 'example',
  actions: ['note.read', 'person.lookup', 'district.lookup'],
  roleGrants: {
    service_unit_staff: ['person.lookup'],
    district_health_office_staff: ['person.lookup', 'district.lookup'],
  },
};

/** The example Module's own check, before any registry call, for the fields its calls read. */
const lookup = requirePermission(
  EXAMPLE_PERMISSIONS,
  'person.lookup',
  { moduleId: 'example', action: 'person.lookup' },
  ['identity', 'residence'],
);

const NOTHING = { villageCodes: [], page: { number: 1, size: 1 } };

/** A context one request kept, to be carried into a later one (#24 Q3). */
let kept: AuthorizationContext | undefined;

/** The same action, decided on permissions written inline rather than declared in the manifest. */
const UNDECLARED_PERMISSIONS: ModulePermissions = {
  namespace: 'example',
  actions: ['person.lookup'],
  roleGrants: { service_unit_staff: ['person.lookup'] },
};

const LOOKUP_ACTION = { moduleId: 'example', action: 'person.lookup' };

/** The check each refused case passes before its call, so that only the contract can refuse it. */
const REFUSED_CASE_CHECKS = {
  'without-context': lookup,
  'made-up-context': lookup,
  'kept-context': lookup,
  'registry-context': requirePermission(
    {
      namespace: 'registry',
      actions: ['person.list'],
      roleGrants: { service_unit_staff: ['person.list'] },
    },
    'person.list',
    LOOKUP_ACTION,
    ['identity', 'residence'],
  ),
  'undeclared-permissions': requirePermission(
    UNDECLARED_PERMISSIONS,
    'person.lookup',
    LOOKUP_ACTION,
    ['identity', 'residence'],
  ),
  // Each call is given a context without the one field it reads.
  'uncovered-fields-area': requirePermission(EXAMPLE_PERMISSIONS, 'person.lookup', LOOKUP_ACTION, [
    'identity',
  ]),
  'uncovered-fields-states': requirePermission(
    EXAMPLE_PERMISSIONS,
    'person.lookup',
    LOOKUP_ACTION,
    ['residence'],
  ),
} as const;

const refusedCaseCheck = createMiddleware<AppEnv>(async (c, next) => {
  const key =
    c.req.param('case') === 'uncovered-fields'
      ? `uncovered-fields-${c.req.query('call')}`
      : c.req.param('case');
  const check = REFUSED_CASE_CHECKS[key as keyof typeof REFUSED_CASE_CHECKS];
  if (!check) return c.json({ error: 'no such case' }, 404);
  return check(c, next);
});

/** The context a refused case carries into its call. */
function contextFor(c: Context<AppEnv>): AuthorizationContext {
  switch (c.req.param('case')) {
    case 'without-context':
      return undefined as unknown as AuthorizationContext;
    case 'made-up-context':
      return { ...c.var.authorization, organizationScope: { kind: 'geographic-scope' } };
    case 'kept-context':
      return kept as AuthorizationContext;
    default:
      return c.var.authorization;
  }
}

/** Makes the call the request names, `area` or `states`, with this context. */
async function callWith(c: Context<AppEnv>, context: AuthorizationContext) {
  const contract = registryContractOf(c);
  if (c.req.query('call') === 'states') return contract.personStates(context, { personIds: [] });
  return contract.personsByArea(context, NOTHING);
}

/**
 * The test-only example Module (OI-40): added through the test composition root
 * alone, with no change to the registry's or the platform's code or schema
 * (BEH-021). It depends on the registry and exercises each call of its Public
 * Contract (#24).
 */
export const exampleModule: BackendModuleManifest = {
  moduleId: 'example',
  displayName: 'โมดูลตัวอย่าง',
  dependencies: ['registry'],
  publicContracts: [],
  ownedTables: { prefix: 'example_', tables: [] },
  routes: new Hono<AppEnv>()
    .get('/notes', (c) => c.json({ notes: [] as string[] }))
    .get('/people', lookup, async (c) => {
      const page = {
        number: Number(c.req.query('page') ?? '1'),
        size: Number(c.req.query('size') ?? '50'),
      };
      const { personIds, hasMore } = await registryContractOf(c).personsByArea(
        c.var.authorization,
        { villageCodes: [c.req.query('village') ?? ''], page },
      );
      const people = await Promise.all(
        personIds.map(async (personId) => ({
          handle: await c.var.handles.issue('person', personId),
        })),
      );
      return c.json({ people, hasMore });
    })
    // An action only District Health Office Staff hold here, whatever registry access others have.
    .get(
      '/district-people',
      requirePermission(EXAMPLE_PERMISSIONS, 'district.lookup', {
        moduleId: 'example',
        action: 'district.lookup',
      }),
      (c) => c.json({ people: [] }),
    )
    .get('/people/states', lookup, async (c) => {
      const handles = (c.req.query('handles') ?? '').split(',').filter(Boolean);
      const personIds = await Promise.all(
        handles.map((handle) => c.var.handles.resolve('person', handle)),
      );
      const states = await registryContractOf(c).personStates(c.var.authorization, {
        personIds: personIds.filter((id): id is string => id !== null),
      });
      const byId = new Map(states.map((state) => [state.personId, state]));
      return c.json({
        states: handles.map((handle, index) => {
          const state = byId.get(personIds[index] ?? '');
          return state
            ? {
                handle,
                found: true,
                registrationStatus: state.registrationStatus,
                vitalStatus: state.vitalStatus,
              }
            : { handle, found: false };
        }),
      });
    })
    // Calls a Module must never make, each against every call of the contract (BEH-062).
    .get('/refused/:case', refusedCaseCheck, async (c) => {
      await callWith(c, contextFor(c));
      return c.json({ called: true });
    })
    .get('/keep-context', lookup, (c) => {
      kept = c.var.authorization;
      return c.json({ kept: true });
    })
    // A Module that changes the context it was given reaches no further with it.
    .get('/people/widened', lookup, async (c) => {
      const context = c.var.authorization as unknown as {
        organizationScope: { kind: string };
        fields: string[];
      };
      try {
        context.organizationScope.kind = 'geographic-scope';
      } catch {
        // A frozen context refuses the change.
      }
      try {
        context.fields.push('health');
      } catch {
        // As above.
      }
      const { personIds } = await registryContractOf(c).personsByArea(c.var.authorization, {
        villageCodes: [c.req.query('village') ?? ''],
        page: { number: 1, size: 50 },
      });
      return c.json({ count: personIds.length });
    }),
  permissions: EXAMPLE_PERMISSIONS,
  eventSubscriptions: [],
  lifecycleHandlers: [],
  scheduledJobs: [],
  processingDeclaration: {
    version: 'example-1',
    purpose: 'ทดสอบการเพิ่มโมดูล (ข้อมูลสมมติ)',
    legalBasis: 'ไม่มี: ใช้ข้อมูลสมมติเท่านั้น',
    requiredData: [],
    recipients: [],
    retention: 'ไม่เก็บข้อมูล',
  },
};
