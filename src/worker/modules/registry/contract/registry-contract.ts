import type {
  AuthorizationContext,
  OrganizationScope,
} from '../../../platform/authorization/authorization';
import {
  checkedContext,
  refuseQuery,
  type ContractCall,
  type ContractRequest,
} from '../../../platform/modules/public-contract';
import type { MedicalDevice } from '@shared/schemas/medical-device';
import { aliasesAmong } from '../aliases/alias-repository';
import { listServiceUnitNames, listSubdistricts } from '../master-data/master-data-repository';
import { adlStateOf } from '../people/adl';
import {
  careNetworkContactRows,
  type CareNetworkContactRow,
} from '../people/care-network-repository';
import { dwellingsInReach } from '../people/dwelling-repository';
import { factStateOf, medicalDeviceDependencyOf, type FactState } from '../people/fact-state';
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
  type DeviceDependencyRow,
  type SummaryRow,
} from '../people/person-repository';
import { openItemsAbout } from '../work-items/open-items';
import {
  possibleDuplicateStatement,
  raiseItemStatement,
  type WorkItemSubject,
} from '../work-items/work-item-repository';
import {
  CONTRACT_LIMIT,
  type GivenAlias,
  type MaybeAlias,
  type PageRequest,
  type PersonCareNetworkContact,
  type PersonBatch,
  type PersonSummary,
  type RegistryContract,
} from '../public-contract';

/** Each call, as the Audit Log records it, and the protected fields it reads (#24 Q4). */
const CALL = {
  // Master data, so no protected field of a Person is read (#41).
  subdistrictNames: { action: 'contract.registry.subdistrict-names', fields: [] },
  subdistricts: { action: 'contract.registry.subdistricts', fields: [] },
  serviceUnitNames: { action: 'contract.registry.service-unit-names', fields: [] },
  // A Person's standing in the registry is identity (Product Owner, 2026-12-15, #116).
  personStates: { action: 'contract.registry.person-states', fields: ['identity'] },
  canonicalPersons: { action: 'contract.registry.canonical-persons', fields: ['identity'] },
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
  const aliases = await aliasesAmong(request.db, 'person', query.personIds);
  const standing = query.personIds.map((id) => aliases.get(id) ?? id);
  const rows = await read(request.db, authorization.organizationScope, standing);
  if (aliases.size === 0) return rows;
  const asked = new Set(query.personIds);
  return rows.flatMap((row) => [
    ...(asked.has(row.personId) ? [row] : []),
    ...[...aliases]
      .filter(([, standingId]) => standingId === row.personId)
      .map(([personId, aliasOf]) => ({ ...row, personId, aliasOf })),
  ]);
}

const deviceDependencyFrom = (row: DeviceDependencyRow) =>
  medicalDeviceDependencyOf(JSON.parse(row.devicesJson) as MedicalDevice[], row.noDeviceState);

/** A Person summary from what the registry holds, with the age as of now. */
function summaryOf(row: SummaryRow, now: number): PersonSummary {
  const adl = adlStateOf(
    row.totalScore === null || row.criteriaVersion === null || row.carriedOutOn === null
      ? null
      : {
          totalScore: row.totalScore,
          criteriaVersion: row.criteriaVersion,
          carriedOutOn: row.carriedOutOn,
        },
  );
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
    village: { code: row.villageCode, villageNumber: row.villageNumber, name: row.villageName },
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

/** These subjects as they stand, one for each, and which were given by an ID merged away (#113). */
async function standingSubjects(
  db: D1Database,
  subjects: readonly WorkItemSubject[],
): Promise<{ standing: WorkItemSubject[]; aliases: GivenAlias[] }> {
  const idsOf = (kind: WorkItemSubject['kind']) =>
    subjects.flatMap((subject) => (subject.kind === kind ? [subject.id] : []));
  const leadsTo = {
    person: await aliasesAmong(db, 'person', idsOf('person')),
    dwelling: await aliasesAmong(db, 'dwelling', idsOf('dwelling')),
  };
  return {
    standing: subjects.map(({ kind, id }) => ({ kind, id: leadsTo[kind].get(id) ?? id })),
    aliases: (['person', 'dwelling'] as const).flatMap((kind) =>
      [...leadsTo[kind]].map(([id, aliasOf]) => ({ kind, id, aliasOf })),
    ),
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
    personStates: (context, query) =>
      batched(request, CALL.personStates, context, query, personStatesOf),
    canonicalPersons: async (context, query) =>
      (await batched(request, CALL.canonicalPersons, context, query, personStatesOf)).map(
        ({ personId, aliasOf }) => ({ personId, canonicalPersonId: aliasOf ?? personId }),
      ),
    async standingDwellings(context, { dwellingIds }) {
      const call = CALL.standingDwellings;
      const { organizationScope } = await checkedContext(request, call, context);
      if (dwellingIds.length > CONTRACT_LIMIT) return refuseQuery(request, call);
      const aliases = await aliasesAmong(request.db, 'dwelling', dwellingIds);
      const answers = dwellingIds.map((dwellingId) => ({
        dwellingId,
        standingDwellingId: aliases.get(dwellingId) ?? dwellingId,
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
      const { standing, aliases } = await standingSubjects(
        request.db,
        items.map(({ subject }) => subject),
      );
      if (!(await reachesEach(request.db, organizationScope, standing))) {
        return refuseQuery(request, call);
      }
      const statements = items.flatMap((item, index) => {
        const itemTypeVersion = declared.get(item.itemType);
        const subject = standing[index];
        if (itemTypeVersion === undefined || subject === undefined) return [];
        const ownerModuleId = request.callerModuleId;
        return [
          raiseItemStatement(request.db, { ...item, subject, ownerModuleId, itemTypeVersion }),
        ];
      });
      return { statements, aliases };
    },
    async raisePossibleDuplicates(context, given) {
      const call = CALL.raisePossibleDuplicates;
      const { organizationScope } = await checkedContext(request, call, context);
      if (given.length > CONTRACT_LIMIT) return refuseQuery(request, call);
      const personIds = given.flatMap(({ person, mayBe }) => [person.personId, mayBe.personId]);
      const aliases = await aliasesAmong(request.db, 'person', personIds);
      const asStanding = <T extends { personId: string }>(person: T): T => ({
        ...person,
        personId: aliases.get(person.personId) ?? person.personId,
      });
      const pairs = given.map((pair) => ({
        ...pair,
        person: asStanding(pair.person),
        mayBe: asStanding(pair.mayBe),
      }));
      if (
        pairs.some(({ person, mayBe }) => person.personId === mayBe.personId) ||
        !(await reachesEach(
          request.db,
          organizationScope,
          pairs.flatMap(({ person, mayBe }) =>
            [person, mayBe].map(({ personId }) => ({ kind: 'person' as const, id: personId })),
          ),
        ))
      ) {
        return refuseQuery(request, call);
      }
      return {
        statements: pairs.map((pair) => possibleDuplicateStatement(request.db, pair)),
        aliases: [...aliases].map(([id, aliasOf]) => ({ kind: 'person', id, aliasOf })),
      };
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
