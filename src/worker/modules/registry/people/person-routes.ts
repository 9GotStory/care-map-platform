import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import {
  MEMBERSHIP_STARTED,
  PERSON_REGISTERED,
  PERSON_RELOCATED,
  REGISTRY_MODULE,
} from '@shared/modules/registry';
import {
  peopleListQuerySchema,
  registerPersonSchema,
  relocationSchema,
  type PersonSection,
  type RegisterPerson,
  type ResponsibleUnit,
} from '@shared/schemas/person';
import type { AuditedAction } from '../../../platform/audit/audit-log';
import { displayNamesOf } from '../../../platform/accounts/account-repository';
import type { OrganizationScope } from '../../../platform/authorization/authorization';
import { requirePermission } from '../../../platform/authorization/require-permission';
import type { AppEnv } from '../../../platform/http/app-env';
import { checkedBody, checkedQuery, refuse, type Refusal } from '../../../platform/http/refusal';
import { commitChange } from '../../../platform/transactions';
import { exists } from '../master-data/master-data-repository';
import { PERSON_ACTIONS, REGISTRY_PERMISSIONS } from '../permissions';
import { CURRENT_ADL_CRITERIA } from '@shared/modules/adl-criteria';
import { adlStateOf, mayMarkInError, membershipHistoryOf, type MembershipVersion } from './adl';
import { assessmentHistory, membershipVersions, type HistoryRow } from './adl-repository';
import { adlRoutes } from './adl-routes';
import { ageOf, dateOfBirthFrom, effectiveTimeOn, thaiDateOf, todayInThailand } from './person-age';
import { createdDwellingStatements, settleDwelling } from './dwelling-choice';
import { addressView } from './address-view';
import {
  currentResidence,
  findPerson,
  listPeople,
  personDetails,
  registrationStatements,
  residenceStatement,
  responsibleUnitOf,
  type ListedPersonRow,
  type PersonDetailsRows,
  type PersonRow,
  type RecordedRow,
} from './person-repository';

/** How many Persons one page of a people list holds. */
export const PEOPLE_PAGE_SIZE = 50;

const action = (name: string): AuditedAction => ({
  moduleId: REGISTRY_MODULE.moduleId,
  action: name,
});

/** The actions Person work records in the Audit Log. */
const ACTION = {
  register: action(PERSON_ACTIONS.register),
  read: action(PERSON_ACTIONS.read),
  list: action(PERSON_ACTIONS.list),
  relocate: action(PERSON_ACTIONS.relocate),
} satisfies Record<string, AuditedAction>;

/**
 * What registration writes and the person page shows: identity, the Dwelling, the
 * Primary Responsible Unit and the Dependency Level (Field-level Access, ADR-0009).
 */
const PERSON_PAGE_FIELDS = ['identity', 'residence', 'care', 'health'] as const;

/** What a refused or unknown handle gets: nothing that says whether a Person exists. */
const PERSON_NOT_FOUND = {
  code: 'PERSON_NOT_FOUND',
  message: 'No such Person in reach',
  status: 404,
} as const;

/** The age a row's recorded facts give, as of now. */
const ageFrom = (row: PersonRow | ListedPersonRow, now: number) =>
  ageOf(
    dateOfBirthFrom(row.birthDatePrecision, row.birthDate),
    row.recordedAgeYears === null || row.recordedAgeAsOf === null
      ? null
      : { years: row.recordedAgeYears, asOf: row.recordedAgeAsOf },
    now,
  );

/** The person page header (#1 story 92): who, how old, whose care, and both statuses apart. */
function personView(row: PersonRow, now: number) {
  return {
    fullName: row.fullName,
    sex: row.sex,
    age: ageFrom(row, now),
    // As recorded: a Recorded Age is never turned into a Date of Birth (GLOSSARY).
    dateOfBirth: dateOfBirthFrom(row.birthDatePrecision, row.birthDate),
    recordedAge:
      row.recordedAgeYears === null ||
      row.recordedAgeAsOf === null ||
      row.recordedAgeSource === null
        ? null
        : {
            years: row.recordedAgeYears,
            asOf: row.recordedAgeAsOf,
            source: row.recordedAgeSource,
          },
    responsibleUnit: responsibleUnitOf(row),
    registrationStatus: row.registrationStatus,
    vitalStatus: row.vitalStatus,
  };
}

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
 * The sections a person page asks to complete, in the order the spec names them
 * (Spec #1, Completeness). Caregiver and Medical Device Dependency are not
 * recorded until their tickets, and the national ID number not until #13.
 */
function toComplete(row: PersonRow, more: PersonDetailsRows): PersonSection[] {
  return [
    row.birthDatePrecision === 'unknown' && 'date_of_birth',
    more.nationalId !== null && 'national_id',
    (more.dwelling === null || more.dwelling.locationState === 'none') && 'dwelling_location',
    'caregiver',
    more.assessment === null && 'adl',
    'medical_device_dependency',
    row.serviceUnitId === null && 'responsible_unit',
  ].filter((section): section is PersonSection => section !== false);
}

/** The person page below its header: health, Dwelling, the national ID answer, what is left. */
function detailsView(
  row: PersonRow,
  more: PersonDetailsRows,
  names: Map<string, string>,
  dwellingHandle: string | null,
  adl: {
    history: readonly (HistoryRow & { handle: string; canMarkInError: boolean })[];
    memberships: readonly MembershipVersion[];
  },
) {
  const stamp = (recorded: RecordedRow | null) =>
    recorded && { at: recorded.recordedAt, by: names.get(recorded.recordedBy) ?? null };
  const { dwelling } = more;
  return {
    // Not Assessed, Assessment Unknown or a confirmed result: never one passed off as another.
    adl: adlStateOf(more.assessment),
    // Bed-bound and Home-bound, as the Current Assessment began and ended them.
    memberships: membershipHistoryOf(adl.memberships),
    // Every ADL Assessment, the one carried out last first: none is ever edited or removed.
    adlHistory: adl.history.map((entry) => {
      const result = adlStateOf(entry);
      return {
        // The assessment's own session-bound handle, to mark it recorded in error.
        handle: entry.handle,
        carriedOutOn: entry.carriedOutOn,
        totalScore: entry.totalScore,
        level: result.state === 'assessed' ? result.level : null,
        provisional: result.state === 'assessed' && result.provisional,
        current: entry.isCurrent === 1,
        assessor:
          entry.assessorKind === 'account'
            ? { kind: 'account' as const, name: names.get(entry.assessor) ?? null }
            : { kind: 'named' as const, name: entry.assessor },
        dataSource: entry.dataSource,
        recorded: stamp(entry),
        // Whether the reader may mark it recorded in error now, so the page offers it to them only.
        canMarkInError: entry.canMarkInError,
        inError:
          entry.errorReason === null ||
          entry.errorRecordedAt === null ||
          entry.errorRecordedBy === null
            ? null
            : {
                reason: entry.errorReason,
                recorded: stamp({
                  recordedAt: entry.errorRecordedAt,
                  recordedBy: entry.errorRecordedBy,
                }),
              },
      };
    }),
    dwelling:
      dwelling && dwellingHandle
        ? {
            // The Dwelling's own session-bound handle, for its correction (#17).
            handle: dwellingHandle,
            ...addressView(dwelling),
            // The day the Person began living here, in Thailand.
            residenceFrom: thaiDateOf(dwelling.residenceFrom),
            dataQualityReviews: more.dwellingReviews,
          }
        : null,
    nationalId: more.nationalId && {
      answer: 'reason' as const,
      reason: more.nationalId.noNumberReason,
    },
    // When each section was last recorded, and by whom (brief: every fact shows when it was last confirmed).
    recorded: {
      identity: stamp({ recordedAt: row.identityRecordedAt, recordedBy: row.identityRecordedBy }),
      nationalId: stamp(more.nationalId),
      dwelling: stamp(more.dwelling),
      health: stamp(more.assessment),
      responsibleUnit: stamp({ recordedAt: row.careRecordedAt, recordedBy: row.careRecordedBy }),
    },
    toComplete: toComplete(row, more),
    // Who was responsible from when, newest first: an assignment is kept, never overwritten.
    careHistory: more.careHistory.map((entry) => ({
      responsibleUnit: responsibleUnitOf(entry),
      from: entry.effectiveFrom,
      recordedBy: names.get(entry.recordedBy) ?? null,
      reason: entry.reason,
    })),
  };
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
        return refuse(c, ACTION.register, {
          code: 'SERVICE_UNIT_NOT_FOUND',
          message: 'The Service Unit is not in master data',
          status: 422,
        });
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
      const personId = c.var.newId();
      const recorded = {
        at: new Date(c.var.now()).toISOString(),
        by: c.var.account.userId,
        source: 'registration',
      };
      await commitChange(c.env.DB, {
        changes: [
          ...createdDwellingStatements(c, dwelling, recorded),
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
      });
      return c.json({ handle: await c.var.handles.issue('person', personId) }, 201);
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
      const people = await Promise.all(
        rows.map(async (row) => ({
          handle: await c.var.handles.issue('person', row.personId),
          fullName: row.fullName,
          age: ageFrom(row, now),
          responsibleUnit: responsibleUnitOf(row),
          village: {
            code: row.villageCode,
            villageNumber: row.villageNumber,
            name: row.villageName,
          },
          // A Dwelling with no location stays in the list, marked (#1 story 70).
          location: row.locationState,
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
      const more = await personDetails(c.env.DB, row.personId);
      const adl = {
        history: await Promise.all(
          (await assessmentHistory(c.env.DB, row.personId)).map(async (entry) => ({
            ...entry,
            handle: await c.var.handles.issue('adl-assessment', entry.assessmentId),
            canMarkInError:
              entry.errorReason === null && mayMarkInError(entry, c.var.account, c.var.now()),
          })),
        ),
        memberships: await membershipVersions(c.env.DB, row.personId),
      };
      const names = await displayNamesOf(
        c.env.DB,
        [
          row.identityRecordedBy,
          row.careRecordedBy,
          more.nationalId?.recordedBy,
          more.dwelling?.recordedBy,
          more.assessment?.recordedBy,
          ...more.careHistory.map((entry) => entry.recordedBy),
          ...adl.history.flatMap((entry) =>
            entry.assessorKind === 'account'
              ? [entry.recordedBy, entry.assessor, entry.errorRecordedBy]
              : [entry.recordedBy, entry.errorRecordedBy],
          ),
        ].filter((userId): userId is string => typeof userId === 'string'),
      );
      const dwellingHandle =
        more.dwelling && (await c.var.handles.issue('dwelling', more.dwelling.dwellingId));
      c.header('Cache-Control', 'no-store');
      return c.json({
        person: {
          ...personView(row, c.var.now()),
          ...detailsView(row, more, names, dwellingHandle, adl),
        },
      });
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
      const residence = await currentResidence(c.env.DB, row.personId);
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
      if (relocation.effectiveDate < thaiDateOf(residence.effectiveFrom)) {
        return refuse(c, ACTION.relocate, {
          code: 'BEFORE_CURRENT_RESIDENCE',
          message: 'A Relocation is dated on or after the current Residence began',
          status: 422,
        });
      }
      const dwelling = await settleDwelling(c, relocation.dwelling);
      if ('refusal' in dwelling) return refuse(c, ACTION.relocate, dwelling.refusal);
      if (dwelling.dwellingId === residence.dwellingId) {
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
            effectiveFrom: effectiveTimeOn(relocation.effectiveDate, now, residence.effectiveFrom),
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
      });
      return c.json({ relocated: true as const });
    },
  )
  .route('/:handle/adl-assessments', adlRoutes);

/** The routes' type, for the client's Hono RPC client (codegen-free). */
export type PersonRoutes = typeof personRoutes;
