import type { Context } from 'hono';
import { REGISTRY_MODULE } from '@shared/modules/registry';
import type { RegistrationStatus, VitalStatus } from '@shared/schemas/person';
import type { AuthorizationContext } from '../../platform/authorization/authorization';
import type { AppEnv } from '../../platform/http/app-env';

/**
 * The registry's Public Contract for Feature Modules (ADR-0013, #24): the only
 * part of the registry another Module may import. Every call carries the
 * AuthorizationContext the central service issued for the request, and the
 * registry applies its Organization Scope inside each query. Persons are named
 * by Person ID here; a Module's own routes give the browser handles instead.
 */

export const REGISTRY_CONTRACT = REGISTRY_MODULE.moduleId;

/** The most Persons one page or one batch holds. */
export const CONTRACT_LIMIT = 100;

/** Which page, counted from 1, of at most CONTRACT_LIMIT Persons. */
export interface PageRequest {
  number: number;
  size: number;
}

/** One page of Person IDs, and whether another page follows. */
export interface PersonIdPage {
  personIds: string[];
  hasMore: boolean;
}

/** A Person's standing in the registry, as a Feature Module checks it before it acts. */
export interface PersonState {
  personId: string;
  registrationStatus: RegistrationStatus;
  vitalStatus: VitalStatus;
}

export interface RegistryContract {
  /**
   * Person exists and is in an allowed state: the state of each Person in scope,
   * at most CONTRACT_LIMIT in one call. A Person outside the scope is left out,
   * as one who never existed is.
   */
  personStates(
    context: AuthorizationContext,
    query: { personIds: readonly string[] },
  ): Promise<PersonState[]>;
  /**
   * Persons by area: one page of the Active, not Deceased Persons in scope whose
   * Primary Residence is in the villages, as the People list counts them.
   */
  personsByArea(
    context: AuthorizationContext,
    query: { villageCodes: readonly string[]; page: PageRequest },
  ): Promise<PersonIdPage>;
}

/** The registry's contract for a Module that declared `registry` among its dependencies. */
export const registryContractOf = (c: Context<AppEnv>) =>
  c.var.publicContracts.get(REGISTRY_CONTRACT) as RegistryContract;
