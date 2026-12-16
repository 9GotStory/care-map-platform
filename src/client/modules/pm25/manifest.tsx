import { PM25_EPISODE_PATH, PM25_MODULE, PM25_SECTION_PATH } from '@shared/modules/pm25';
import type { Role } from '@shared/schemas/access';
import type { FrontendModuleManifest } from '../manifest';
import { EpisodePage } from './episode-page';
import { MonitoringSection } from './monitoring-section';
import { WatchPage } from './watch-page';

/** Who watches the air: the staff who work with people (information architecture §1). */
const WATCHERS: readonly Role[] = ['service_unit_staff', 'district_health_office_staff'];

/** The PM2.5 Module's frontend manifest: the watch view (#41), each episode (#43) and its section of the person page (#44). */
export const pm25Frontend: FrontendModuleManifest = {
  moduleId: PM25_MODULE.moduleId,
  navigation: [{ to: PM25_SECTION_PATH, label: PM25_MODULE.displayName, roles: WATCHERS }],
  routes: [
    { path: PM25_SECTION_PATH, element: <WatchPage />, roles: WATCHERS },
    // The server keeps a proposal from all but an Event Coordinator.
    { path: PM25_EPISODE_PATH, element: <EpisodePage />, roles: WATCHERS },
  ],
  homeTiles: [],
  personPageSections: [
    {
      key: 'pm25-monitoring',
      section: ({ handle }) => <MonitoringSection handle={handle} />,
      roles: WATCHERS,
    },
  ],
};
