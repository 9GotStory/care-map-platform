import type { AuditedAction } from '../../../platform/audit/audit-log';
import type {
  AuthorizationContext,
  OrganizationScope,
} from '../../../platform/authorization/authorization';
import { whereFrom } from '../work-queues/queue-row';
import {
  checkedContext,
  recordRefusal,
  refuseCommand,
  refuseQuery,
  type ContractCall,
  type ContractRequest,
} from '../../../platform/modules/public-contract';
import { aliasesOf, resolveIds } from '../aliases/alias-repository';
import { digestOf, POSSIBLE_DUPLICATE, tellingOf } from '../duplicates/duplicate-detection';
import {
  exists,
  listServiceUnitNames,
  listSubdistricts,
} from '../master-data/master-data-repository';
import { adlStateFrom } from '../people/adl';
import {
  careNetworkContactRows,
  type CareNetworkContactRow,
} from '../people/care-network-repository';
import { noneStartedStatement, startedAmong } from '../disposition/disposition-started';
import { DISPOSITION_STARTED, DISPOSITION_STARTED_MEANWHILE } from '../people/person-operation';
import { dwellingsInReach } from '../people/dwelling-repository';
import { deviceDependencyFrom, factStateOf, type FactState } from '../people/fact-state';
import { ageOf, dateOfBirthFrom } from '../people/person-age';
import {
  deviceDependenciesOf,
  deviceEntriesOf,
  dwellingLocationsOf,
  dwellingsOf,
  latestStatusesOf,
  membershipsOf,
  personIdsInVillages,
  personStatesOf,
  responsibleUnitsOf,
  summariesOf,
  type SummaryRow,
} from '../people/person-repository';
import { requestMembership } from '../people/membership-request';
import { registerPerson } from '../people/registration';
import { endTemporaryReason } from '../people/temporary-reason';
import type { RegistryWriter } from '../registry-writer';
import { openItemsAbout } from '../work-items/open-items';
import {
  possibleDuplicateStatement,
  raiseItemStatement,
  type PairedPerson,
  type WorkItemSubject,
} from '../work-items/work-item-repository';
import {
  CONTRACT_LIMIT,
  type MaybeAlias,
  type PageRequest,
  type PersonCareNetworkContact,
  type PersonBatch,
  type PersonSummary,
  type RecordedPersonIds,
  type RegistryContract,
} from '../public-contract';

/** Each call, as the Audit Log records it, and the protected fields it reads (#24 Q4). */
const CALL = {
  // Master data, so no protected field of a Person is read (#41).
  subdistrictNames: { action: 'contract.registry.subdistrict-names', fields: [] },
  subdistricts: { action: 'contract.registry.subdistricts', fields: [] },
  serviceUnitNames: { action: 'contract.registry.service-unit-names', fields: [] },
  serviceUnitExists: { action: 'contract.registry.service-unit-exists', fields: [] },
  // A Person's standing in the registry is identity (Product Owner, 2026-12-15, #116).
  personStates: { action: 'contract.registry.person-states', fields: ['identity'] },
  // Refused or not, it says something of their standing in the registry, as personStates does.
  newReferences: { action: 'contract.registry.new-references', fields: ['identity'] },
  canonicalPersons: { action: 'contract.registry.canonical-persons', fields: ['identity'] },
  recordedPersonIds: { action: 'contract.registry.recorded-person-ids', fields: ['identity'] },
  standingDwellings: { action: 'contract.registry.standing-dwellings', fields: ['residence'] },
  latestStatuses: { action: 'contract.registry.latest-statuses', fields: ['identity'] },
  // Name, age and statuses; the village; the Dependency Level.
  personSummaries: {
    action: 'contract.registry.person-summaries',
    fields: ['identity', 'residence', 'health'],
  },
  dwellings: { action: 'contract.registry.dwellings', fields: ['residence'] },
  dwellingLocations: { action: 'contract.registry.dwelling-locations', fields: ['residence'] },
  responsibleUnits: { action: 'contract.registry.responsible-units', fields: ['care'] },
  // A Vulnerability Membership follows from the ADL Assessment: it says how dependent a Person is.
  memberships: { action: 'contract.registry.memberships', fields: ['health'] },
  medicalDeviceDependencies: {
    action: 'contract.registry.medical-device-dependencies',
    fields: ['health'],
  },
  medicalDeviceEntries: {
    action: 'contract.registry.medical-device-entries',
    fields: ['health'],
  },
  personsByArea: { action: 'contract.registry.persons-by-area', fields: ['residence'] },
  // Contact numbers are their own field; the Care Network is care (#16).
  careNetworkContact: {
    action: 'contract.registry.care-network-contact',
    fields: ['care', 'contact'],
  },
  // That something about a Person or where they live is questioned, not what (#55).
  openDataQualityItems: {
    action: 'contract.registry.open-data-quality-items',
    fields: ['identity', 'residence'],
  },
  raiseDataQualityItems: {
    action: 'contract.registry.raise-data-quality-items',
    fields: ['identity', 'residence'],
  },
  raisePossibleDuplicates: {
    action: 'contract.registry.raise-possible-duplicates',
    fields: ['identity'],
  },
  // What registration writes (#114), as the registry's own form is decided on.
  registerInEmergency: {
    action: 'contract.registry.register-in-emergency',
    fields: ['identity', 'residence', 'care', 'health'],
  },
  // Why a Person is in the registry is identity, as personStates is; whether a review follows
  // says if a Vulnerability Membership explains them, which is health.
  endTemporaryReason: {
    action: 'contract.registry.end-temporary-reason',
    fields: ['identity', 'health'],
  },
  // What is decided says how dependent a Person is, as their memberships do; a refusal says
  // that they are Deceased, as latestStatuses does.
  requestMembership: {
    action: 'contract.registry.request-membership',
    fields: ['identity', 'health'],
  },
} as const satisfies Record<string, ContractCall>;

const servedPage = ({ number, size }: PageRequest) =>
  Number.isInteger(number) &&
  number >= 1 &&
  Number.isInteger(size) &&
  size >= 1 &&
  size <= CONTRACT_LIMIT;

/**
 * A batched query: checked, bounded, then read with the context's scope inside the query. A
 * merged-away Person ID is answered for the Canonical Person ID, under the ID it was asked
 * by, and says so (BEH-018, #113).
 */
async function batched<T extends { personId: string } & MaybeAlias>(
  request: ContractRequest,
  call: ContractCall,
  context: AuthorizationContext,
  query: PersonBatch,
  read: (db: D1Database, scope: OrganizationScope, personIds: readonly string[]) => Promise<T[]>,
): Promise<T[]> {
  const authorization = await checkedContext(request, call, context);
  if (query.personIds.length > CONTRACT_LIMIT) return refuseQuery(request, call);
  const { standingOf, aliases } = await resolveIds(request.db, 'person', query.personIds);
  const standing = query.personIds.map(standingOf);
  const rows = await read(request.db, authorization.organizationScope, standing);
  if (aliases.length === 0) return rows;
  const asked = new Set(query.personIds);
  return rows.flatMap((row) => [
    ...(asked.has(row.personId) ? [row] : []),
    ...aliases
      .filter(({ aliasOf }) => aliasOf === row.personId)
      .map(({ id, aliasOf }) => ({ ...row, personId: id, aliasOf })),
  ]);
}

/** A Person summary from what the registry holds, with the age as of now. */
function summaryOf(row: SummaryRow, now: number): PersonSummary {
  const adl = adlStateFrom(row);
  return {
    personId: row.personId,
    fullName: row.fullName,
    age: ageOf(
      dateOfBirthFrom(row.birthDatePrecision, row.birthDate),
      row.recordedAgeYears === null || row.recordedAgeAsOf === null
        ? null
        : { years: row.recordedAgeYears, asOf: row.recordedAgeAsOf },
      now,
    ),
    village: whereFrom(row).village,
    adl:
      adl.state === 'assessed'
        ? { state: 'assessed', level: adl.level, provisional: adl.provisional }
        : adl,
    medicalDeviceDependency: deviceDependencyFrom(row),
    registrationStatus: row.registrationStatus,
    vitalStatus: row.vitalStatus,
  };
}

/** The Care Network's state as GLOSSARY names it: No Caregiver for "none". */
const CAREGIVER_STATE = {
  recorded: 'recorded',
  none: 'no_caregiver',
  not_recorded: 'not_recorded',
} as const satisfies Record<FactState, string>;

/** Who to call about a Person, from what the registry holds. */
function careNetworkContactOf(row: CareNetworkContactRow): PersonCareNetworkContact {
  return {
    personId: row.personId,
    contactNumbers: JSON.parse(row.numbersJson) as string[],
    caregiver: {
      state: CAREGIVER_STATE[factStateOf(row.caregiversInEffect, row.noCaregiverState)],
    },
    primaryCaregiver:
      row.primaryName === null || row.primaryRole === null
        ? null
        : {
            name: row.primaryName,
            role: row.primaryRole,
            contactNumbers: JSON.parse(row.primaryNumbersJson) as string[],
          },
  };
}

/** What a command writes with, once its context is checked: in the context's scope, and no wider. */
async function writerFor(
  request: ContractRequest,
  call: ContractCall,
  context: AuthorizationContext,
): Promise<RegistryWriter> {
  const { organizationScope } = await checkedContext(request, call, context);
  const { db, audit, now, writing } = request;
  if (writing === undefined) return refuseQuery(request, call);
  return { db, audit, now, organizationScope, ...writing };
}

/** What a command is recorded as: the calling Module's action, as its refusals are. */
const auditedAs = (request: ContractRequest, call: ContractCall): AuditedAction => ({
  moduleId: request.callerModuleId,
  action: call.action,
});

/** Whether the caller reaches every subject it raises an item about. */
async function reachesEach(
  db: D1Database,
  scope: OrganizationScope,
  subjects: readonly WorkItemSubject[],
): Promise<boolean> {
  const personIds = subjects.flatMap(({ kind, id }) => (kind === 'person' ? [id] : []));
  const dwellingIds = subjects.flatMap(({ kind, id }) => (kind === 'dwelling' ? [id] : []));
  const persons = await personStatesOf(db, scope, personIds);
  const dwellings = await dwellingsInReach(db, scope, dwellingIds);
  return (
    persons.length === new Set(personIds).size && dwellings.length === new Set(dwellingIds).size
  );
}

/** Where the subjects a command was given lead, of both kinds. */
async function resolveSubjects(db: D1Database, subjects: readonly WorkItemSubject[]) {
  const idsOf = (kind: WorkItemSubject['kind']) =>
    subjects.flatMap((subject) => (subject.kind === kind ? [subject.id] : []));
  const resolved = {
    person: await resolveIds(db, 'person', idsOf('person')),
    dwelling: await resolveIds(db, 'dwelling', idsOf('dwelling')),
  };
  return {
    standing: ({ kind, id }: WorkItemSubject): WorkItemSubject => ({
      kind,
      id: resolved[kind].standingOf(id),
    }),
    aliases: [...resolved.person.aliases, ...resolved.dwelling.aliases],
  };
}

/** The registry's Public Contract, built for one request of one calling Module. */
export function registryContract(request: ContractRequest): RegistryContract {
  return {
    async subdistrictNames(context) {
      await checkedContext(request, CALL.subdistrictNames, context);
      return (await listSubdistricts(request.db)).map(({ code, name }) => ({ code, name }));
    },
    async subdistricts(context) {
      await checkedContext(request, CALL.subdistricts, context);
      return listSubdistricts(request.db);
    },
    async serviceUnitNames(context) {
      await checkedContext(request, CALL.serviceUnitNames, context);
      return listServiceUnitNames(request.db);
    },
    async serviceUnitExists(context, serviceUnitId) {
      await checkedContext(request, CALL.serviceUnitExists, context);
      return exists(request.db, 'service-unit', serviceUnitId);
    },
    personStates: (context, query) =>
      batched(request, CALL.personStates, context, query, personStatesOf),
    async newReferences(context, { personIds }) {
      const call = CALL.newReferences;
      const { organizationScope } = await checkedContext(request, call, context);
      if (personIds.length > CONTRACT_LIMIT) return refuseQuery(request, call);
      const { standingOf } = await resolveIds(request.db, 'person', personIds);
      const named = [...new Set(personIds.map(standingOf))];
      const inReach = await personStatesOf(request.db, organizationScope, named);
      if (inReach.length !== named.length) return refuseQuery(request, call);
      const [started] = await startedAmong(request.db, named);
      if (started !== undefined) {
        return refuseCommand(request, call, { ...DISPOSITION_STARTED, target: started });
      }
      return {
        changes: [noneStartedStatement(request.db, named)],
        refusals: [DISPOSITION_STARTED_MEANWHILE],
      };
    },
    canonicalPersons: async (context, query) =>
      (await batched(request, CALL.canonicalPersons, context, query, personStatesOf)).map(
        ({ personId, aliasOf }) => ({ personId, canonicalPersonId: aliasOf ?? personId }),
      ),
    recordedPersonIds: async (context, query) =>
      (
        await batched(request, CALL.recordedPersonIds, context, query, async (db, scope, ids) => {
          const inReach = await personStatesOf(db, scope, ids);
          const standing = inReach.map(({ personId }) => personId);
          const aliases = await aliasesOf(db, 'person', standing);
          return standing.map((personId): RecordedPersonIds & MaybeAlias => ({
            personId,
            recordedIds: [
              personId,
              ...aliases.filter(({ aliasOf }) => aliasOf === personId).map(({ id }) => id),
            ],
          }));
        })
      ).map(({ personId, recordedIds }) => ({ personId, recordedIds })),
    async standingDwellings(context, { dwellingIds }) {
      const call = CALL.standingDwellings;
      const { organizationScope } = await checkedContext(request, call, context);
      if (dwellingIds.length > CONTRACT_LIMIT) return refuseQuery(request, call);
      const { standingOf } = await resolveIds(request.db, 'dwelling', dwellingIds);
      const answers = dwellingIds.map((dwellingId) => ({
        dwellingId,
        standingDwellingId: standingOf(dwellingId),
      }));
      const inReach = new Set(
        await dwellingsInReach(
          request.db,
          organizationScope,
          answers.map(({ standingDwellingId }) => standingDwellingId),
        ),
      );
      return answers.filter(({ standingDwellingId }) => inReach.has(standingDwellingId));
    },
    latestStatuses: (context, query) =>
      batched(request, CALL.latestStatuses, context, query, latestStatusesOf),
    personSummaries: (context, query) =>
      batched(request, CALL.personSummaries, context, query, async (...read) =>
        (await summariesOf(...read)).map((row) => summaryOf(row, request.now())),
      ),
    dwellings: (context, query) => batched(request, CALL.dwellings, context, query, dwellingsOf),
    dwellingLocations: (context, query) =>
      batched(request, CALL.dwellingLocations, context, query, dwellingLocationsOf),
    responsibleUnits: (context, query) =>
      batched(request, CALL.responsibleUnits, context, query, responsibleUnitsOf),
    medicalDeviceDependencies: (context, query) =>
      batched(request, CALL.medicalDeviceDependencies, context, query, async (...read) =>
        (await deviceDependenciesOf(...read)).map((row) => ({
          personId: row.personId,
          medicalDeviceDependency: deviceDependencyFrom(row),
        })),
      ),
    medicalDeviceEntries: (context, query) =>
      batched(request, CALL.medicalDeviceEntries, context, query, deviceEntriesOf),
    memberships: (context, query) =>
      batched(request, CALL.memberships, context, query, membershipsOf),
    careNetworkContact: (context, query) =>
      batched(request, CALL.careNetworkContact, context, query, async (...read) =>
        (await careNetworkContactRows(...read)).map(careNetworkContactOf),
      ),
    openDataQualityItems: (context, query) =>
      batched(request, CALL.openDataQualityItems, context, query, async (...read) =>
        [...(await openItemsAbout(...read))].map(([personId, items]) => ({
          personId,
          items: items.map(({ ownerModuleId, itemType, openedAt }) => ({
            ownerModuleId,
            itemType,
            openedAt,
          })),
        })),
      ),
    async raiseDataQualityItems(context, items) {
      const call = CALL.raiseDataQualityItems;
      const { organizationScope } = await checkedContext(request, call, context);
      const declared = new Map(
        request.callerItemTypes.map(({ itemType, version }) => [itemType, version]),
      );
      if (items.length > CONTRACT_LIMIT || items.some(({ itemType }) => !declared.has(itemType))) {
        return refuseQuery(request, call);
      }
      const { standing, aliases } = await resolveSubjects(
        request.db,
        items.map(({ subject }) => subject),
      );
      const raised = items.map((item) => ({ ...item, subject: standing(item.subject) }));
      const subjects = raised.map(({ subject }) => subject);
      if (!(await reachesEach(request.db, organizationScope, subjects))) {
        return refuseQuery(request, call);
      }
      const statements = raised.flatMap((item) => {
        const itemTypeVersion = declared.get(item.itemType);
        if (itemTypeVersion === undefined) return [];
        const ownerModuleId = request.callerModuleId;
        return [raiseItemStatement(request.db, { ...item, ownerModuleId, itemTypeVersion })];
      });
      return { statements, aliases };
    },
    async raisePossibleDuplicates(context, given) {
      const call = CALL.raisePossibleDuplicates;
      const { organizationScope } = await checkedContext(request, call, context);
      if (given.length > CONTRACT_LIMIT) return refuseQuery(request, call);
      const { standingOf, aliases } = await resolveIds(
        request.db,
        'person',
        given.flatMap(({ person, mayBe }) => [person.personId, mayBe.personId]),
      );
      const asStanding = (person: PairedPerson) => ({
        ...person,
        personId: standingOf(person.personId),
      });
      const pairs = given.map((pair) => ({
        ...pair,
        person: asStanding(pair.person),
        mayBe: asStanding(pair.mayBe),
      }));
      const subjects = pairs.flatMap(({ person, mayBe }) =>
        [person, mayBe].map(({ personId }) => ({ kind: 'person' as const, id: personId })),
      );
      if (
        pairs.some(({ person, mayBe }) => person.personId === mayBe.personId) ||
        !(await reachesEach(request.db, organizationScope, subjects))
      ) {
        return refuseQuery(request, call);
      }
      return {
        statements: pairs.map((pair) => possibleDuplicateStatement(request.db, pair)),
        aliases,
      };
    },
    async registerInEmergency(context, registration) {
      const { person, temporaryReason, withinVillages, seen, alongside } = registration;
      const call = CALL.registerInEmergency;
      const writer = await writerFor(request, call, context);
      if (temporaryReason.eventReference.trim() === '') return refuseQuery(request, call);
      const result = await registerPerson(writer, {
        person,
        temporaryReason: { moduleId: request.callerModuleId, ...temporaryReason },
        withinVillages,
        wereShown: async (matches) => seen !== undefined && seen === (await digestOf(matches)),
        action: auditedAs(request, call),
        alongside,
      });
      if ('refusal' in result) return refuseCommand(request, call, result.refusal);
      if ('possibleDuplicates' in result) {
        const { people, elsewhere, target } = tellingOf(result.possibleDuplicates);
        await recordRefusal(request, call, POSSIBLE_DUPLICATE, target);
        return {
          outcome: 'possible_duplicate',
          personIds: people.map(({ personId }) => personId),
          elsewhere,
          seen: await digestOf(result.possibleDuplicates),
        };
      }
      return { outcome: 'registered', personId: result.registered };
    },
    async endTemporaryReason(context, { personId, eventReference, reason, alongside }) {
      const call = CALL.endTemporaryReason;
      const writer = await writerFor(request, call, context);
      const result = await endTemporaryReason(writer, {
        personId,
        ended: { moduleId: request.callerModuleId, eventReference },
        reason,
        action: auditedAs(request, call),
        alongside,
      });
      return 'refusal' in result ? refuseCommand(request, call, result.refusal) : result;
    },
    async requestMembership(context, { personId, vulnerabilityGroup, alongside }) {
      const call = CALL.requestMembership;
      const writer = await writerFor(request, call, context);
      const result = await requestMembership(writer, {
        personId,
        vulnerabilityGroup,
        action: auditedAs(request, call),
        alongside,
      });
      return 'refusal' in result ? refuseCommand(request, call, result.refusal) : result;
    },
    async personsByArea(context, query) {
      const authorization = await checkedContext(request, CALL.personsByArea, context);
      if (!servedPage(query.page)) return refuseQuery(request, CALL.personsByArea);
      return personIdsInVillages(
        request.db,
        authorization.organizationScope,
        query.villageCodes,
        query.page,
      );
    },
  };
}
