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
  lifecycleHandlers: [],
  scheduledJobs: [],
  // Name and area only, never a Person (Spec #2, What Flood offers others).
  openEvents: async ({ db }) =>
    (await listFloodEvents(db))
      .filter(({ closedAt }) => closedAt === null)
      .map(({ eventId, name, area, declaredAt }) => ({
        key: eventId,
        name,
        area,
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
    requiredData: [
      'ชื่อ อายุ และสถานะในทะเบียน',
      'ที่อยู่',
      'ระดับการพึ่งพิงและการพึ่งพาอุปกรณ์การแพทย์',
      'หน่วยรับผิดชอบหลัก',
    ],
    recipients: [],
    retention: { pending: 'OI-12' },
  },
};
