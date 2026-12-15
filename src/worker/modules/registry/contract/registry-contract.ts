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
import { listSubdistricts } from '../master-data/master-data-repository';
import { adlStateOf } from '../people/adl';
import {
  careNetworkContactRows,
  type CareNetworkContactRow,
} from '../people/care-network-repository';
import { factStateOf, medicalDeviceDependencyOf, type FactState } from '../people/fact-state';
import { ageOf, dateOfBirthFrom } from '../people/person-age';
import {
  deviceDependenciesOf,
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
import {
  CONTRACT_LIMIT,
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
  // A Person's standing in the registry is identity (Product Owner, 2026-12-15, #116).
  personStates: { action: 'contract.registry.person-states', fields: ['identity'] },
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
  personsByArea: { action: 'contract.registry.persons-by-area', fields: ['residence'] },
  // Contact numbers are their own field; the Care Network is care (#16).
  careNetworkContact: {
    action: 'contract.registry.care-network-contact',
    fields: ['care', 'contact'],
  },
} as const satisfies Record<string, ContractCall>;

const servedPage = ({ number, size }: PageRequest) =>
  Number.isInteger(number) &&
  number >= 1 &&
  Number.isInteger(size) &&
  size >= 1 &&
  size <= CONTRACT_LIMIT;

/** A batched query: checked, bounded, then read with the context's scope inside the query. */
async function batched<T>(
  request: ContractRequest,
  call: ContractCall,
  context: AuthorizationContext,
  query: PersonBatch,
  read: (db: D1Database, scope: OrganizationScope, personIds: readonly string[]) => Promise<T>,
): Promise<T> {
  const authorization = await checkedContext(request, call, context);
  if (query.personIds.length > CONTRACT_LIMIT) return refuseQuery(request, call);
  return read(request.db, authorization.organizationScope, query.personIds);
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
    personStates: (context, query) =>
      batched(request, CALL.personStates, context, query, personStatesOf),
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
    memberships: (context, query) =>
      batched(request, CALL.memberships, context, query, membershipsOf),
    careNetworkContact: (context, query) =>
      batched(request, CALL.careNetworkContact, context, query, async (...read) =>
        (await careNetworkContactRows(...read)).map(careNetworkContactOf),
      ),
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
