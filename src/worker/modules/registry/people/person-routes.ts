import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { itemTypeKey } from '@shared/schemas/data-quality';
import { CURRENT_ADL_CRITERIA } from '@shared/modules/adl-criteria';
import { MEMBERSHIP_STARTED, PERSON_REGISTERED, PERSON_RELOCATED } from '@shared/modules/registry';
import { subdistrictCodeOf } from '@shared/schemas/master-data';
import {
  peopleListQuerySchema,
  registerPersonSchema,
  relocationSchema,
  type RegisterPerson,
  type ResponsibleUnit,
} from '@shared/schemas/person';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import type { OrganizationScope } from '../../../platform/authorization/authorization';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, checkedQuery, refuse, type Refusal } from '../../../platform/http/refusal';
import { ChangeRefusedError, commitChange } from '../../../platform/transactions';
import { effectiveTimeOn, thaiDateOf, todayInThailand } from '../../../platform/thai-calendar';
import {
  checkForDuplicates,
  refuseAsPossibleDuplicate,
  wereShown,
} from '../duplicates/duplicate-detection';
import { REGISTERED_SINCE } from '../duplicates/found-person';
import { peopleSearchRoutes } from '../duplicates/people-search-routes';
import { exists, SERVICE_UNIT_NOT_FOUND } from '../master-data/master-data-repository';
import { PERSON_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { openItemsAbout, openPossibleDuplicates } from '../work-items/open-items';
import { possibleDuplicateStatement } from '../work-items/work-item-repository';
import { adlRoutes } from './adl-routes';
import { careNetworkRoutes } from './care-network-routes';
import { contactNumberRoutes } from './contact-number-routes';
import { deathCorrectionRoutes } from './death-correction-routes';
import { deathRoutes } from './death-routes';
import { deviceRoutes } from './device-routes';
import { createdDwellingStatements, settleDwelling } from './dwelling-choice';
import { ageFrom } from './person-age';
import {
  DECEASED_MEANWHILE,
  PERSON_DECEASED,
  PERSON_NOT_FOUND,
  registryAction,
} from './person-operation';
import { personPageOf } from './person-page';
import {
  findPerson,
  lastResidence,
  listPeople,
  registrationStatements,
  residenceStatement,
  responsibleUnitOf,
} from './person-repository';
import { whereFrom } from '../work-queues/queue-row';
import { transferRoutes } from './transfer-routes';

/** How many Persons one page of a people list holds. */
export const PEOPLE_PAGE_SIZE = 50;

/** How often a registration looks again when others are registered as it is saved. */
const REGISTRATION_TRIES = 3;

/** The actions Person work records in the Audit Log. */
const ACTION = {
  register: registryAction(PERSON_ACTIONS.register),
  read: registryAction(PERSON_ACTIONS.read),
  list: registryAction(PERSON_ACTIONS.list),
  relocate: registryAction(PERSON_ACTIONS.relocate),
} satisfies Record<string, AuditedAction>;

/**
 * What registration writes and the person page shows: identity, the Dwelling, the
 * Primary Responsible Unit and the Dependency Level (Field-level Access, ADR-0009).
 */
const PERSON_PAGE_FIELDS = ['identity', 'residence', 'care', 'health'] as const;

/**
 * Who becomes responsible for a new Person (ADR-0007): a Service Unit Staff
 * member's own unit, or for District Health Office Staff the unit they choose or
 * Unassigned. The office itself is never the unit, so nothing is assumed.
 */
function responsibleUnitFor(
  scope: OrganizationScope,
  requested: ResponsibleUnit | undefined,
): { serviceUnitId: string | null } | { refusal: Refusal } {
  if (scope.kind === 'geographic-scope') {
    if (!requested) return { refusal: RESPONSIBLE_UNIT_REQUIRED };
    return { serviceUnitId: requested.kind === 'unit' ? requested.serviceUnitId : null };
  }
  if (!requested) {
    const [only, ...others] = scope.serviceUnitIds;
    return only !== undefined && others.length === 0
      ? { serviceUnitId: only }
      : { refusal: RESPONSIBLE_UNIT_REQUIRED };
  }
  return requested.kind === 'unit' && scope.serviceUnitIds.includes(requested.serviceUnitId)
    ? { serviceUnitId: requested.serviceUnitId }
    : {
        refusal: {
          code: 'NOT_YOUR_UNIT',
          message: 'Service Unit Staff register Persons for their own unit only',
          status: 403,
        },
      };
}

const RESPONSIBLE_UNIT_REQUIRED: Refusal = {
  code: 'RESPONSIBLE_UNIT_REQUIRED',
  message: 'Choose the Primary Responsible Unit, or Unassigned',
  status: 422,
};

/** Whether anything the registration dates falls after today (GLOSSARY: Effective Time). */
function datesAfter(today: string, person: RegisterPerson): boolean {
  const { dateOfBirth, recordedAge, adl } = person;
  return (
    (dateOfBirth.precision === 'date' && dateOfBirth.date > today) ||
    (dateOfBirth.precision === 'year' && dateOfBirth.year > Number(today.slice(0, 4))) ||
    (recordedAge !== undefined && recordedAge.asOf > today) ||
    adl.carriedOutOn > today
  );
}

/**
 * The registry's application service for Persons (ADR-0032; #12). Every request
 * is decided by the central authorization service; addresses and requests carry
 * session-bound handles, never a Person ID (BEH-051).
 */
export const personRoutes = new Hono<AppEnv>()
  .post(
    '/',
    requirePermission(
      REGISTRY_PERMISSIONS,
      PERSON_ACTIONS.register,
      ACTION.register,
      PERSON_PAGE_FIELDS,
    ),
    checkedBody(registerPersonSchema, ACTION.register),
    zValidator('json', registerPersonSchema),
    async (c) => {
      const person = c.req.valid('json');
      if (datesAfter(todayInThailand(c.var.now()), person)) {
        return refuse(c, ACTION.register, {
          code: 'FUTURE_DATE',
          message: 'Nothing is recorded as happening after today',
          status: 422,
        });
      }
      const unit = responsibleUnitFor(c.var.organizationScope, person.responsibleUnit);
      if ('refusal' in unit) return refuse(c, ACTION.register, unit.refusal);
      const { serviceUnitId } = unit;
      if (serviceUnitId !== null && !(await exists(c.env.DB, 'service-unit', serviceUnitId))) {
        return refuse(c, ACTION.register, SERVICE_UNIT_NOT_FOUND);
      }
      const level = CURRENT_ADL_CRITERIA.levelOf(person.adl.totalScore);
      if (level === 'socially_active') {
        return refuse(c, ACTION.register, {
          code: 'NO_REGISTRY_REASON',
          message: 'This ADL Assessment places the Person in no Vulnerability Group',
          status: 422,
        });
      }
      const dwelling = await settleDwelling(c, person.dwelling);
      if ('refusal' in dwelling) return refuse(c, ACTION.register, dwelling.refusal);
      const candidate = {
        fullName: person.fullName,
        dateOfBirth: person.dateOfBirth,
        subdistrictCode: subdistrictCodeOf(dwelling.villageCode),
      };
      for (let tries = 1; ; tries += 1) {
        // Duplicate Detection only warns: the one registering decides, and nothing is merged (ADR-0006).
        const { matches, nobodyElse } = await checkForDuplicates(c, candidate);
        if (matches.length > 0 && !(await wereShown(c, matches, person.registerAnyway?.seen))) {
          return refuseAsPossibleDuplicate(c, matches);
        }
        const personId = c.var.newId();
        const recorded = {
          at: new Date(c.var.now()).toISOString(),
          by: c.var.account.userId,
          source: 'registration',
        };
        try {
          await commitChange(c.env.DB, {
            changes: [
              nobodyElse,
              ...createdDwellingStatements(c, dwelling, recorded),
              ...matches.map((match) =>
                possibleDuplicateStatement(c.env.DB, {
                  itemId: c.var.newId(),
                  person: { personId, sourceRecord: null },
                  mayBe: { personId: match.personId, sourceRecord: null },
                  origin: 'registration',
                  opened: recorded,
                }),
              ),
              ...registrationStatements(c.env.DB, {
                personId,
                dwellingId: dwelling.dwellingId,
                assessmentId: c.var.newId(),
                person,
                serviceUnitId,
                criteriaVersion: CURRENT_ADL_CRITERIA.version,
                vulnerabilityGroup: level,
                recorded,
              }),
            ],
            events: [
              c.var.outbox.event({
                ...PERSON_REGISTERED,
                aggregateId: personId,
                aggregateVersion: 1,
                payload: {},
              }),
              // The registration's ADL Assessment begins its first membership (Spec #1, Domain Events).
              c.var.outbox.event({
                ...MEMBERSHIP_STARTED,
                aggregateId: personId,
                aggregateVersion: 1,
                payload: { vulnerabilityGroup: level },
              }),
            ],
            audit: c.var.audit,
            entry: { ...ACTION.register, outcome: 'granted', targetReference: personId },
            refusals: [REGISTERED_SINCE],
          });
        } catch (error) {
          // Someone was registered meanwhile: look again, for they may be the same individual.
          if (
            error instanceof ChangeRefusedError &&
            error.code === REGISTERED_SINCE.code &&
            tries < REGISTRATION_TRIES
          ) {
            continue;
          }
          throw error;
        }
        return c.json({ handle: await c.var.handles.issue('person', personId) }, 201);
      }
    },
  )
  .get(
    '/',
    requirePermission(REGISTRY_PERMISSIONS, PERSON_ACTIONS.list, ACTION.list, [
      'identity',
      'residence',
    ]),
    checkedQuery(peopleListQuerySchema, ACTION.list),
    zValidator('query', peopleListQuerySchema),
    async (c) => {
      const { page } = c.req.valid('query');
      const { rows, hasMore } = await listPeople(c.env.DB, c.var.organizationScope, {
        number: page,
        size: PEOPLE_PAGE_SIZE,
      });
      // A list read records the list, its filters and the count, before anything is returned.
      await c.var.audit.record({
        ...ACTION.list,
        outcome: 'granted',
        details: { list: 'people', filters: { page }, resultCount: rows.length },
      });
      const now = c.var.now();
      const reviews = await openItemsAbout(
        c.env.DB,
        c.var.organizationScope,
        rows.map((row) => row.personId),
      );
      const duplicates = await openPossibleDuplicates(
        c.env.DB,
        c.var.organizationScope,
        rows.map((row) => row.personId),
      );
      const people = await Promise.all(
        rows.map(async (row) => ({
          handle: await c.var.handles.issue('person', row.personId),
          fullName: row.fullName,
          age: ageFrom(row, now),
          responsibleUnit: responsibleUnitOf(row),
          // Null for someone with no Residence, as one whose mistaken death was corrected (#21).
          village: whereFrom(row).village,
          // A Dwelling with no location stays in the list, marked (#1 story 70).
          location: row.locationState ?? 'none',
          // What about them waits for the office to review, flagged and never hidden (#55).
          dataQualityReviews: (reviews.get(row.personId) ?? []).map(itemTypeKey),
          // Registered despite a possible duplicate, until the office decides (#14).
          possibleDuplicate: duplicates.has(row.personId),
        })),
      );
      c.header('Cache-Control', 'no-store');
      return c.json({ people, page, pageSize: PEOPLE_PAGE_SIZE, hasMore });
    },
  )
  .get(
    '/:handle',
    requirePermission(REGISTRY_PERMISSIONS, PERSON_ACTIONS.read, ACTION.read, PERSON_PAGE_FIELDS),
    async (c) => {
      const personId = await c.var.handles.resolve('person', c.req.param('handle'));
      const row = personId ? await findPerson(c.env.DB, personId, c.var.organizationScope) : null;
      // A Person outside the scope is answered as none, but the attempt names them (BEH-006).
      if (!row) return refuse(c, ACTION.read, { ...PERSON_NOT_FOUND, target: personId });
      // A protected read is recorded before anything is returned (ADR-0029).
      await c.var.audit.record({
        ...ACTION.read,
        outcome: 'granted',
        targetReference: row.personId,
      });
      const person = await personPageOf(c, row);
      c.header('Cache-Control', 'no-store');
      return c.json({ person });
    },
  )
  .post(
    '/:handle/relocation',
    requirePermission(REGISTRY_PERMISSIONS, PERSON_ACTIONS.relocate, ACTION.relocate, [
      'residence',
    ]),
    checkedBody(relocationSchema, ACTION.relocate),
    zValidator('json', relocationSchema),
    async (c) => {
      const personId = await c.var.handles.resolve('person', c.req.param('handle'));
      const row = personId ? await findPerson(c.env.DB, personId, c.var.organizationScope) : null;
      if (!row) return refuse(c, ACTION.relocate, { ...PERSON_NOT_FOUND, target: personId });
      if (row.vitalStatus === 'deceased') {
        return refuse(c, ACTION.relocate, { ...PERSON_DECEASED, target: personId });
      }
      // The one it follows: where they live now, or the last one a mistaken death ended (#21).
      const residence = await lastResidence(c.env.DB, row.personId);
      if (!residence) return refuse(c, ACTION.relocate, { ...PERSON_NOT_FOUND, target: personId });
      const relocation = c.req.valid('json');
      const now = c.var.now();
      if (relocation.effectiveDate > todayInThailand(now)) {
        return refuse(c, ACTION.relocate, {
          code: 'FUTURE_DATE',
          message: 'Nothing is recorded as happening after today',
          status: 422,
        });
      }
      // A Residence cannot end before it began.
      if (relocation.effectiveDate < thaiDateOf(residence.endedFrom ?? residence.effectiveFrom)) {
        return refuse(c, ACTION.relocate, {
          code: 'BEFORE_CURRENT_RESIDENCE',
          message: 'A Relocation is dated on or after the current Residence began',
          status: 422,
        });
      }
      const dwelling = await settleDwelling(c, relocation.dwelling);
      if ('refusal' in dwelling) return refuse(c, ACTION.relocate, dwelling.refusal);
      if (residence.endedFrom === null && dwelling.dwellingId === residence.dwellingId) {
        return refuse(c, ACTION.relocate, {
          code: 'ALREADY_LIVES_THERE',
          message: 'The Person already lives at this Dwelling',
          status: 422,
        });
      }
      const version = residence.version + 1;
      const recorded = {
        at: new Date(now).toISOString(),
        by: c.var.account.userId,
        source: 'relocation',
      };
      await commitChange(c.env.DB, {
        changes: [
          ...createdDwellingStatements(c, dwelling, recorded),
          // The next Residence ends the one before it; the Dwellings themselves do not change.
          residenceStatement(c.env.DB, row.personId, version, dwelling.dwellingId, {
            ...recorded,
            effectiveFrom: effectiveTimeOn(
              relocation.effectiveDate,
              now,
              residence.endedFrom ?? residence.effectiveFrom,
            ),
          }),
        ],
        events: [
          c.var.outbox.event({
            ...PERSON_RELOCATED,
            aggregateId: row.personId,
            aggregateVersion: version,
            payload: {},
          }),
        ],
        audit: c.var.audit,
        entry: { ...ACTION.relocate, outcome: 'granted', targetReference: row.personId },
        refusals: [DECEASED_MEANWHILE],
      });
      return c.json({ relocated: true as const });
    },
  )
  .route('/', peopleSearchRoutes)
  .route('/:handle/adl-assessments', adlRoutes)
  .route('/:handle', transferRoutes)
  .route('/:handle', careNetworkRoutes)
  .route('/:handle', deviceRoutes)
  .route('/:handle', contactNumberRoutes)
  .route('/:handle', deathRoutes)
  .route('/:handle/death-correction', deathCorrectionRoutes);

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type PersonRoutes = typeof personRoutes;
