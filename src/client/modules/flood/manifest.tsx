import { FLOOD_MODULE, FLOOD_SECTION_PATH } from '@shared/modules/flood';
import type { Role } from '@shared/schemas/access';
import type { FrontendModuleManifest } from '../manifest';
import { DeclarePage } from './declare-page';
import { DECLARE_PATH } from './flood-labels';
import { FloodPage } from './flood-page';

/** Who works with Flood Events: the staff who work with people (information architecture §1). */
const RESPONDERS: readonly Role[] = ['service_unit_staff', 'district_health_office_staff'];

/** The Flood Module's frontend manifest: its events (#27). */
export const floodFrontend: FrontendModuleManifest = {
  moduleId: FLOOD_MODULE.moduleId,
  navigation: [{ to: FLOOD_SECTION_PATH, label: FLOOD_MODULE.displayName, roles: RESPONDERS }],
  routes: [
    { path: FLOOD_SECTION_PATH, element: <FloodPage />, roles: RESPONDERS },
    // The server lets only an Event Coordinator further; the role is what the shell can tell.
    { path: DECLARE_PATH, element: <DeclarePage />, roles: ['district_health_office_staff'] },
  ],
  homeTiles: [],
  personPageSections: [],
};
