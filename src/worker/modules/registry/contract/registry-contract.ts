import {
  checkedContext,
  refuseQuery,
  type ContractCall,
  type ContractRequest,
} from '../../../platform/modules/public-contract';
import { personIdsInVillages, personStatesIn } from '../people/person-repository';
import { CONTRACT_LIMIT, type PageRequest, type RegistryContract } from '../public-contract';

const CALL = {
  personStates: {
    action: 'contract.registry.person-states',
    // A Person's standing in the registry; it shows nothing of where they live or their care.
    fields: ['identity'],
  },
  personsByArea: { action: 'contract.registry.persons-by-area', fields: ['residence'] },
} as const satisfies Record<string, ContractCall>;

const servedPage = ({ number, size }: PageRequest) =>
  Number.isInteger(number) &&
  number >= 1 &&
  Number.isInteger(size) &&
  size >= 1 &&
  size <= CONTRACT_LIMIT;

/** The registry's Public Contract, built for one request of one calling Module. */
export function registryContract(request: ContractRequest): RegistryContract {
  return {
    async personStates(context, query) {
      const authorization = await checkedContext(request, CALL.personStates, context);
      if (query.personIds.length > CONTRACT_LIMIT) return refuseQuery(request, CALL.personStates);
      return personStatesIn(request.db, authorization.organizationScope, query.personIds);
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
