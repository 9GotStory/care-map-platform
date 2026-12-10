import { REGISTRY_MODULE } from '@shared/modules/registry';
import type { BackendModuleManifest } from '../../platform/modules/manifest';

/**
 * The Vulnerable Person Registry as the Core Module. It is subject to the same
 * activation as any other Module and starts Not Activated. Its tables, routes
 * and contracts arrive with its tickets (#12 onwards).
 */
export const registryModule: BackendModuleManifest = {
  ...REGISTRY_MODULE,
  dependencies: [],
  publicContracts: [],
  ownedTables: { prefix: 'registry_', tables: [] },
  permissions: { namespace: 'registry', actions: [] },
  eventSubscriptions: [],
  lifecycleHandlers: [],
  scheduledJobs: [],
  processingDeclaration: {
    // A draft until the Purpose and Legal Basis Review (OI-08, OI-09); Synthetic Data only.
    version: 'registry-draft-1',
    purpose: 'ระบุและติดตามดูแลกลุ่มเปราะบางในอำเภอ',
    legalBasis: 'รอการทบทวนวัตถุประสงค์และฐานทางกฎหมาย (OI-08, OI-09)',
    requiredData: [],
    recipients: [],
    retention: 'รอนโยบายการเก็บรักษาข้อมูล (OI-12)',
  },
};
