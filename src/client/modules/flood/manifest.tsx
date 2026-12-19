import {
  FLOOD_ADD_PERSON_PATH,
  FLOOD_DECLARE_PATH,
  FLOOD_EVENT_PATH,
  FLOOD_MODULE,
  FLOOD_SECTION_PATH,
} from '@shared/modules/flood';
import type { Role } from '@shared/schemas/access';
import type { FrontendModuleManifest } from '../manifest';
import { AddPersonPage } from './add-person-page';
import { DeclarePage } from './declare-page';
import { EventListHome, FloodEventPage } from './event-list';
import { FloodPage } from './flood-page';

/** Who works with Flood Events: the staff who work with people (information architecture §1). */
const RESPONDERS: readonly Role[] = ['service_unit_staff', 'district_health_office_staff'];

/** The Flood Module's frontend manifest: its events (#27), and each one's list (#28). */
export const floodFrontend: FrontendModuleManifest = {
  moduleId: FLOOD_MODULE.moduleId,
  navigation: [{ to: FLOOD_SECTION_PATH, label: FLOOD_MODULE.displayName, roles: RESPONDERS }],
  routes: [
    { path: FLOOD_SECTION_PATH, element: <FloodPage />, roles: RESPONDERS },
    { path: FLOOD_EVENT_PATH, element: <FloodEventPage />, roles: RESPONDERS },
    { path: FLOOD_ADD_PERSON_PATH, element: <AddPersonPage />, roles: RESPONDERS },
    // The server lets only an Event Coordinator further; the role is what the shell can tell.
    { path: FLOOD_DECLARE_PATH, element: <DeclarePage />, roles: ['district_health_office_staff'] },
  ],
  homeTiles: [],
  eventHome: ({ key }) => <EventListHome eventId={key} />,
  personPageSections: [],
};
