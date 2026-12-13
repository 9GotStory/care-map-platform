import { Hono } from 'hono';
import { REGISTRY_MASTER_DATA_PATH, REGISTRY_MODULE } from '@shared/modules/registry';
import type { AppEnv } from '../../platform/http/app-env';
import type { BackendModuleManifest } from '../../platform/modules/manifest';
import { masterDataRoutes } from './master-data/master-data-routes';

/**
 * The Vulnerable Person Registry as the Core Module. It is subject to the same
 * activation as any other Module and starts Not Activated. Its tables, routes
 * and contracts arrive with its tickets: master data first (#9), then #12 onwards.
 */
export const registryModule: BackendModuleManifest = {
  ...REGISTRY_MODULE,
  dependencies: [],
  publicContracts: [],
  ownedTables: {
    prefix: 'registry_',
    tables: [
      'registry_subdistrict',
      'registry_subdistrict_version',
      'registry_village',
      'registry_village_version',
      'registry_service_unit',
      'registry_service_unit_version',
      'registry_service_area_version',
      'registry_service_area_village',
    ],
  },
  routes: new Hono<AppEnv>().route(REGISTRY_MASTER_DATA_PATH, masterDataRoutes),
  permissions: { namespace: 'registry', actions: [] },
  eventSubscriptions: [],
  lifecycleHandlers: [],
  scheduledJobs: [],
  processingDeclaration: {
    // A draft until the Purpose and Legal Basis Review (OI-08, OI-09); Synthetic Data only.
    version: 'registry-draft-1',
    purpose: 'ระบุและติดตามดูแลกลุ่มเปราะบางในอำเภอ',
    legalBasis: { pending: 'OI-08, OI-09' },
    requiredData: [],
    recipients: [],
    retention: { pending: 'OI-12' },
  },
};
