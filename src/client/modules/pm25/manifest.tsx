import { PM25_MODULE } from '@shared/modules/pm25';
import type { Role } from '@shared/schemas/access';
import type { FrontendModuleManifest } from '../manifest';
import { WatchPage } from './watch-page';

/** Who watches the air: the staff who work with people (information architecture §1). */
const WATCHERS: readonly Role[] = ['service_unit_staff', 'district_health_office_staff'];

/** The PM2.5 Module's frontend manifest: the watch view (#41). */
export const pm25Frontend: FrontendModuleManifest = {
  moduleId: PM25_MODULE.moduleId,
  navigation: [{ to: '/pm25', label: PM25_MODULE.displayName, roles: WATCHERS }],
  routes: [{ path: '/pm25', element: <WatchPage />, roles: WATCHERS }],
  homeTiles: [],
  personPageSections: [],
};
