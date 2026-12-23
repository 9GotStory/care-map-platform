import { registryContractFrom, REGISTRY_CONTRACT } from './modules/registry/public-contract';
import { ACCOUNT_PERMISSIONS } from './platform/accounts/permissions';
import type { ServiceUnitSource } from './platform/accounts/service-unit-directory';
import { PLATFORM_MODULE_ID } from './platform/audit/audit-log';
import type { BackendModuleManifest } from './platform/modules/manifest';
import { currentStandings, type ModuleStatusSource } from './platform/modules/module-status';
import { contractsFor } from './platform/modules/public-contract';

/** Account management as a caller of the registry's Public Contract: it reads, and no more. */
const ACCOUNT_MANAGEMENT = {
  moduleId: PLATFORM_MODULE_ID,
  permissions: ACCOUNT_PERMISSIONS,
  dependencies: [REGISTRY_CONTRACT],
};

/**
 * Account management's Service Units, wired here in the composition root (#97): the registry's
 * master data, read through its Public Contract on the context of the request, and only while the
 * registry is Activated.
 */
export function registryServiceUnits(
  modules: readonly BackendModuleManifest[],
  statuses: ModuleStatusSource,
): ServiceUnitSource {
  const registered = modules.filter(({ moduleId }) => moduleId === REGISTRY_CONTRACT);
  const contracts = contractsFor(ACCOUNT_MANAGEMENT, modules);
  return async (c) => {
    const standings = await currentStandings(statuses, c.env.DB, registered);
    if (standings.get(REGISTRY_CONTRACT) !== 'activated') return undefined;
    const { audit, now, authorization } = c.var;
    const registry = registryContractFrom(
      contracts({ db: c.env.DB, audit, now, currentContext: () => authorization }),
    );
    return {
      exists: (serviceUnitId) => registry.serviceUnitExists(authorization, serviceUnitId),
      names: () => registry.serviceUnitNames(authorization),
    };
  };
}
