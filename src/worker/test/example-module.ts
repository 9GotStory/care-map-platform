import { REGISTRY_MODULE } from '@shared/modules/registry';
import { moduleIdSchema } from '@shared/schemas/modules';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { requirePermission } from '../platform/authorization/require-permission';
import type {
  AuthorizationContext,
  ModulePermissions,
  ProtectedField,
} from '../platform/authorization/authorization';
import { errorBody, type AppEnv } from '../platform/http/app-env';
import type { BackendModuleManifest } from '../platform/modules/manifest';
import type { OpenEvent, OpenEventViewer } from '../platform/modules/open-events';
import {
  registryContractOf,
  type EmergencyRegistration,
  type PersonBatch,
  type RegistryContract,
} from '../modules/registry/public-contract';
import { named } from './registry';

/** Its own actions, in its own namespace: registry access grants none of them (#1 story 17). */
const EXAMPLE_PERMISSIONS: ModulePermissions = {
  namespace: 'example',
  actions: ['note.read', 'person.lookup', 'district.lookup'],
  roleGrants: {
    service_unit_staff: ['person.lookup'],
    district_health_office_staff: ['person.lookup', 'district.lookup'],
  },
};

const ALL_FIELDS: readonly ProtectedField[] = [
  'identity',
  'residence',
  'care',
  'health',
  'contact',
];

const LOOKUP_ACTION = { moduleId: 'example', action: 'person.lookup' };

/** The example Module's own check, before any registry call, for the fields its calls read. */
const lookup = requirePermission(EXAMPLE_PERMISSIONS, 'person.lookup', LOOKUP_ACTION, ALL_FIELDS);

const NO_REASON = { personId: '', eventReference: 'EVENT-SYN', reason: 'ข้อมูลสมมติ' };
const SOMEONE_FOUND: EmergencyRegistration = {
  person: {
    ...named('นางสมมติ ไม่ควรถูกบันทึก'),
    sex: 'unknown',
    dateOfBirth: { precision: 'unknown' },
    dwelling: { dwellingId: null },
    nationalId: { answer: 'reason', reason: 'not_yet_known' },
  },
  temporaryReason: { eventReference: 'EVENT-SYN' },
};
const NOTHING = { villageCodes: [], page: { number: 1, size: 1 } };

/** The events the example Module reports as open, as a test arranges them for each viewer (#26). */
type ExampleOpenEvents = (viewer: OpenEventViewer) => readonly OpenEvent[];
let openEvents: ExampleOpenEvents = () => [];

export function setExampleOpenEvents(events: readonly OpenEvent[] | ExampleOpenEvents) {
  openEvents = typeof events === 'function' ? events : () => events;
}

/** A context one request kept, to be carried into a later one (#24 Q3). */
let kept: AuthorizationContext | undefined;

/** The same action, decided on permissions written inline rather than declared in the manifest. */
const UNDECLARED_PERMISSIONS: ModulePermissions = {
  namespace: 'example',
  actions: ['person.lookup'],
  roleGrants: { service_unit_staff: ['person.lookup'] },
};

/** A batched query of the contract, answering with rows that each name their Person. */
type BatchedQuery = (
  context: AuthorizationContext,
  query: PersonBatch,
) => Promise<{ personId: string }[]>;

/**
 * Each call of the contract the example Module makes, by the name its routes take:
 * a protected field the call reads, and for a batched query, the query.
 */
const CALLS: Record<
  string,
  { field: ProtectedField; batched?: (contract: RegistryContract) => BatchedQuery }
> = {
  area: { field: 'residence' },
  states: { field: 'identity', batched: (contract) => contract.personStates },
  'canonical-persons': { field: 'identity', batched: (contract) => contract.canonicalPersons },
  'recorded-ids': { field: 'identity', batched: (contract) => contract.recordedPersonIds },
  summaries: { field: 'health', batched: (contract) => contract.personSummaries },
  dwellings: { field: 'residence', batched: (contract) => contract.dwellings },
  'dwelling-locations': { field: 'residence', batched: (contract) => contract.dwellingLocations },
  'responsible-units': { field: 'care', batched: (contract) => contract.responsibleUnits },
  memberships: { field: 'health', batched: (contract) => contract.memberships },
  'device-dependencies': {
    field: 'health',
    batched: (contract) => contract.medicalDeviceDependencies,
  },
  'device-entries': { field: 'health', batched: (contract) => contract.medicalDeviceEntries },
  statuses: { field: 'identity', batched: (contract) => contract.latestStatuses },
  // Contact numbers are behind Field-level Access of their own (#16).
  'care-network-contact': {
    field: 'contact',
    batched: (contract) => contract.careNetworkContact,
  },
  'open-items': { field: 'identity', batched: (contract) => contract.openDataQualityItems },
  'new-references': { field: 'identity' },
  'standing-dwellings': { field: 'residence' },
  'raise-items': { field: 'identity' },
  'raise-duplicates': { field: 'identity' },
  'register-in-emergency': { field: 'care' },
  'end-temporary-reason': { field: 'health' },
  'request-membership': { field: 'identity' },
};

/** For each call, a check that issues a context with every field but one that call reads. */
const UNCOVERED_FIELD_CHECKS = Object.fromEntries(
  Object.entries(CALLS).map(([call, { field }]) => [
    call,
    requirePermission(
      EXAMPLE_PERMISSIONS,
      'person.lookup',
      LOOKUP_ACTION,
      ALL_FIELDS.filter((covered) => covered !== field),
    ),
  ]),
);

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
} as const;

const refusedCaseCheck = createMiddleware<AppEnv>(async (c, next) => {
  const check =
    c.req.param('case') === 'uncovered-fields'
      ? UNCOVERED_FIELD_CHECKS[c.req.query('call') ?? '']
      : REFUSED_CASE_CHECKS[c.req.param('case') as keyof typeof REFUSED_CASE_CHECKS];
  if (!check) return c.json(errorBody('NOT_FOUND', 'No such refused case'), 404);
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

/** Makes the call the request names, `area` or a batched query, with this context. */
async function callWith(c: Context<AppEnv>, context: AuthorizationContext) {
  const contract = registryContractOf(c);
  const call = c.req.query('call') ?? '';
  if (call === 'area') return contract.personsByArea(context, NOTHING);
  if (call === 'subdistrict-names') return contract.subdistrictNames(context);
  if (call === 'standing-dwellings')
    return contract.standingDwellings(context, { dwellingIds: [] });
  if (call === 'new-references') return contract.newReferences(context, { personIds: [] });
  if (call === 'raise-items') return contract.raiseDataQualityItems(context, []);
  if (call === 'raise-duplicates') return contract.raisePossibleDuplicates(context, []);
  if (call === 'register-in-emergency') return contract.registerInEmergency(context, SOMEONE_FOUND);
  if (call === 'end-temporary-reason') return contract.endTemporaryReason(context, NO_REASON);
  if (call === 'request-membership') {
    return contract.requestMembership(context, { personId: '', vulnerabilityGroup: 'bed_bound' });
  }
  if (call === 'subdistricts') return contract.subdistricts(context);
  if (call === 'service-unit-names') return contract.serviceUnitNames(context);
  if (call === 'service-unit-exists') return contract.serviceUnitExists(context, 'SU-SYN');
  const query = CALLS[call]?.batched;
  if (!query) throw new Error(`The example Module makes no ${call} call`);
  return query(contract)(context, { personIds: [] });
}

/** What the Module keeps about the Persons enrolled in it: in memory, for it owns no table. */
const enrolments = new Map<string, { note: string }>();

/** The Person a session-bound handle names, if the registry says this reader reaches them. */
async function reachedPerson(c: Context<AppEnv>): Promise<string | null> {
  const personId = await c.var.handles.resolve('person', c.req.param('handle') ?? '');
  if (personId === undefined) return null;
  const [state] = await registryContractOf(c).personStates(c.var.authorization, {
    personIds: [personId],
  });
  return state?.personId ?? null;
}

const personNotFound = errorBody('PERSON_NOT_FOUND', 'No such Person in reach');

/**
 * The test-only example Module (OI-40): added through the test composition root
 * alone, with no change to the registry's or the platform's code or schema
 * (BEH-021). It depends on the registry and exercises each call of its Public
 * Contract (#24).
 */
export const exampleModule: BackendModuleManifest = {
  moduleId: moduleIdSchema.parse('example'),
  displayName: 'โมดูลตัวอย่าง',
  dependencies: [REGISTRY_MODULE.moduleId],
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
    .get('/people/batch/:query', lookup, async (c) => {
      const query = CALLS[c.req.param('query')]?.batched;
      if (!query) return c.json(errorBody('NOT_FOUND', 'No such batched query'), 404);
      const handles = (c.req.query('handles') ?? '').split(',').filter(Boolean);
      const personIds = await Promise.all(
        handles.map((handle) => c.var.handles.resolve('person', handle)),
      );
      const rows = await query(registryContractOf(c))(c.var.authorization, {
        personIds: personIds.filter((id): id is string => id !== null),
      });
      const byId = new Map(rows.map(({ personId, ...row }) => [personId, row]));
      return c.json({
        results: handles.flatMap((handle, index) => {
          const row = byId.get(personIds[index] ?? '');
          return row ? [{ handle, ...row }] : [];
        }),
      });
    })
    .get('/service-units/:serviceUnitId/exists', lookup, async (c) => {
      const exists = await registryContractOf(c).serviceUnitExists(
        c.var.authorization,
        c.req.param('serviceUnitId'),
      );
      return c.json({ exists });
    })
    .get('/dwellings/standing', lookup, async (c) => {
      const handles = (c.req.query('handles') ?? '').split(',').filter(Boolean);
      const dwellingIds = await Promise.all(
        handles.map(async (handle) => (await c.var.handles.resolve('dwelling', handle)) ?? ''),
      );
      return c.json({
        dwellings: await registryContractOf(c).standingDwellings(c.var.authorization, {
          dwellingIds,
        }),
      });
    })
    // Its section of the person page (#20): its own route, asked with the page's own handle.
    .post('/people/:handle/enrolment', lookup, async (c) => {
      const personId = await reachedPerson(c);
      if (personId === null) return c.json(personNotFound, 404);
      enrolments.set(personId, await c.req.json<{ note: string }>());
      return c.json({ enrolled: true }, 201);
    })
    .get('/people/:handle/section', lookup, async (c) => {
      const personId = await reachedPerson(c);
      if (personId === null) return c.json(personNotFound, 404);
      return c.json({ section: enrolments.get(personId) ?? null });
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
  raisedEvents: [],
  eventSubscriptions: [],
  lifecycleHandlers: [],
  scheduledJobs: [],
  openEvents: async ({ viewer }) => openEvents(viewer),
  processingDeclaration: {
    version: 'example-1',
    purpose: 'ทดสอบการเพิ่มโมดูล (ข้อมูลสมมติ)',
    legalBasis: 'ไม่มี: ใช้ข้อมูลสมมติเท่านั้น',
    requiredData: [],
    recipients: [],
    retention: 'ไม่เก็บข้อมูล',
  },
};
