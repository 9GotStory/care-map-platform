import { REGISTRY_MODULE } from '@shared/modules/registry';
import type { FrontendModuleManifest } from '../manifest';

/** The registry's frontend manifest; its screens arrive with its tickets (#12 onwards). */
export const registryFrontend: FrontendModuleManifest = {
  moduleId: REGISTRY_MODULE.moduleId,
  navigation: [],
  routes: [],
  homeTiles: [],
  personPageSections: [],
  openEventEntries: [],
};
