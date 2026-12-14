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
import { adlStateOf } from '../people/adl';
import { ageOf, dateOfBirthFrom } from '../people/person-age';
import {
  dwellingsOf,
  latestStatusesOf,
  membershipsOf,
  personIdsInVillages,
  personStatesOf,
  responsibleUnitsOf,
  summariesOf,
  type SummaryRow,
} from '../people/person-repository';
import {
  CONTRACT_LIMIT,
  type PageRequest,
  type PersonBatch,
  type PersonSummary,
  type RegistryContract,
} from '../public-contract';

/** Each call, as the Audit Log records it, and the protected fields it reads (#24 Q4). */
const CALL = {
  // A Person's standing in the registry, read as identity until #116 settles it.
  personStates: { action: 'contract.registry.person-states', fields: ['identity'] },
  latestStatuses: { action: 'contract.registry.latest-statuses', fields: ['identity'] },
  // Name, age and statuses; the village; the Dependency Level.
  personSummaries: {
    action: 'contract.registry.person-summaries',
    fields: ['identity', 'residence', 'health'],
  },
  dwellings: { action: 'contract.registry.dwellings', fields: ['residence'] },
  responsibleUnits: { action: 'contract.registry.responsible-units', fields: ['care'] },
  // A Vulnerability Membership follows from the ADL Assessment: it says how dependent a Person is.
  memberships: { action: 'contract.registry.memberships', fields: ['health'] },
  personsByArea: { action: 'contract.registry.persons-by-area', fields: ['residence'] },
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
    registrationStatus: row.registrationStatus,
    vitalStatus: row.vitalStatus,
  };
}

/** The registry's Public Contract, built for one request of one calling Module. */
export function registryContract(request: ContractRequest): RegistryContract {
  return {
    personStates: (context, query) =>
      batched(request, CALL.personStates, context, query, personStatesOf),
    latestStatuses: (context, query) =>
      batched(request, CALL.latestStatuses, context, query, latestStatusesOf),
    personSummaries: (context, query) =>
      batched(request, CALL.personSummaries, context, query, async (...read) =>
        (await summariesOf(...read)).map((row) => summaryOf(row, request.now())),
      ),
    dwellings: (context, query) => batched(request, CALL.dwellings, context, query, dwellingsOf),
    responsibleUnits: (context, query) =>
      batched(request, CALL.responsibleUnits, context, query, responsibleUnitsOf),
    memberships: (context, query) =>
      batched(request, CALL.memberships, context, query, membershipsOf),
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
