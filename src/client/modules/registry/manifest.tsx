import { REGISTRY_MODULE } from '@shared/modules/registry';
import type { FrontendModuleManifest } from '../manifest';
import { MasterDataPage } from './master-data-page';

/** The registry's frontend manifest: master data first (#9); its other screens arrive from #12. */
export const registryFrontend: FrontendModuleManifest = {
  moduleId: REGISTRY_MODULE.moduleId,
  navigation: [{ to: '/master-data', label: 'ข้อมูลหลัก', roles: ['system_administrator'] }],
  routes: [{ path: '/master-data', element: <MasterDataPage />, roles: ['system_administrator'] }],
  homeTiles: [],
  personPageSections: [],
  openEventEntries: [],
};
