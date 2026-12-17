import { FLOOD_EVENTS_PATH, FLOOD_MODULE } from '@shared/modules/flood';
import { REGISTRY_MODULE } from '@shared/modules/registry';
import { Hono } from 'hono';
import type { AppEnv } from '../../platform/http/app-env';
import type { BackendModuleManifest } from '../../platform/modules/manifest';
import { enrollmentRoutes } from './enrollment/enrollment-routes';
import { evacuationStatusRoutes } from './evacuation-status/status-routes';
import { eventListRoutes } from './event-list/event-list-routes';
import { openFloodEvents } from './event-list/open-events';
import { eventRoutes } from './events/event-routes';
import { FLOOD_PERMISSIONS } from './permissions';

/** The Flood Feature Module (Spec #2): Flood Events, declared and listed (#27), each one's list (#28), how
 * far each Person's evacuation has come (#29), and who is added during one (#34). */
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
      'flood_evacuation_location',
      'flood_evacuation_status',
    ],
  },
  routes: new Hono<AppEnv>()
    .route(FLOOD_EVENTS_PATH, eventRoutes)
    .route(FLOOD_EVENTS_PATH, eventListRoutes)
    .route(FLOOD_EVENTS_PATH, evacuationStatusRoutes)
    .route(FLOOD_EVENTS_PATH, enrollmentRoutes),
  permissions: FLOOD_PERMISSIONS,
  eventSubscriptions: [],
  // DEC-008: a confirmed death and Data Disposition are handled with #38, once #21 delivers them.
  lifecycleHandlers: [],
  scheduledJobs: [],
  openEvents: openFloodEvents,
  processingDeclaration: {
    // A draft until the Purpose and Legal Basis Review (OI-18); Synthetic Data only.
    version: 'flood-draft-3',
    purpose: 'เตรียมพร้อมและรับมือน้ำท่วมสำหรับคนที่โมดูลดูแล',
    legalBasis: { pending: 'OI-18' },
    // Every field its calls on the registry's Public Contract read (#116, #28, #55).
    requiredData: [
      'ที่อยู่',
      'พิกัดบ้าน',
      'การพึ่งพาอุปกรณ์ทางการแพทย์',
      'กลุ่มเปราะบาง',
      // Person summary carries it, though no Flood response does.
      'ระดับภาวะพึ่งพิง',
      'ชื่อและอายุ',
      'สถานะทะเบียนและสถานะการมีชีวิต',
      'หน่วยรับผิดชอบหลัก',
      'ผู้ดูแลและเบอร์ติดต่อ',
      // That something about the Person waits for review, and of what type; never the values.
      'ข้อมูลที่รอทบทวนคุณภาพ',
    ],
    recipients: ['เจ้าหน้าที่ตามสิทธิ์ของตน', 'ผู้ช่วยเหลือภายนอก ผ่านการส่งออกเพื่อส่งต่อภารกิจเท่านั้น'],
    retention: { pending: 'OI-12' },
  },
};
