import { FLOOD_EVENTS_PATH, FLOOD_MODULE, FLOOD_SECTION_PATH } from '@shared/modules/flood';
import { REGISTRY_MODULE } from '@shared/modules/registry';
import { Hono } from 'hono';
import type { AppEnv } from '../../platform/http/app-env';
import type { BackendModuleManifest } from '../../platform/modules/manifest';
import { listFloodEvents } from './events/event-repository';
import { eventRoutes } from './events/event-routes';
import { FLOOD_ACTIONS, FLOOD_PERMISSIONS } from './permissions';

/** The Flood Feature Module (Spec #2): Flood Events, declared and listed (#27). */
export const floodModule: BackendModuleManifest = {
  ...FLOOD_MODULE,
  dependencies: [REGISTRY_MODULE.moduleId],
  publicContracts: [],
  ownedTables: {
    prefix: 'flood_',
    tables: [
      'flood_event',
      'flood_event_area_version',
      'flood_event_area_village',
      'flood_enrollment',
    ],
  },
  routes: new Hono<AppEnv>().route(FLOOD_EVENTS_PATH, eventRoutes),
  permissions: FLOOD_PERMISSIONS,
  eventSubscriptions: [],
  // DEC-008: a confirmed death and Data Disposition are handled with #38, once #21 delivers them.
  lifecycleHandlers: [],
  scheduledJobs: [],
  // Name and area only, never a Person (Spec #2, What Flood offers others).
  openEvents: async ({ db }) =>
    (await listFloodEvents(db))
      .filter(({ closedAt }) => closedAt === null)
      .map(({ eventId, name, areaDescription, declaredAt }) => ({
        key: eventId,
        name,
        area: areaDescription,
        state: 'open',
        declaredAt,
        opens: { action: FLOOD_ACTIONS.viewEvents, path: FLOOD_SECTION_PATH },
      })),
  processingDeclaration: {
    // A draft until the Purpose and Legal Basis Review (OI-18); Synthetic Data only.
    version: 'flood-draft-1',
    purpose: 'เตรียมพร้อมและรับมือน้ำท่วมสำหรับคนที่โมดูลดูแล',
    legalBasis: { pending: 'OI-18' },
    // Every field its calls on the registry's Public Contract read (#116).
    requiredData: ['ที่อยู่', 'การพึ่งพาอุปกรณ์ทางการแพทย์', 'หน่วยรับผิดชอบหลัก'],
    recipients: ['เจ้าหน้าที่ตามสิทธิ์ของตน', 'ผู้ช่วยเหลือภายนอก ผ่านการส่งออกเพื่อส่งต่อภารกิจเท่านั้น'],
    retention: { pending: 'OI-12' },
  },
};
