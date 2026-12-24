import {
  EVACUATION_STATUS_RECORDED,
  FLOOD_EVENTS_PATH,
  FLOOD_EVENT_DECLARED,
  FLOOD_MODULE,
} from '@shared/modules/flood';
import { REGISTRY_MODULE } from '@shared/modules/registry';
import { Hono } from 'hono';
import type { AppEnv } from '../../platform/http/app-env';
import type { BackendModuleManifest } from '../../platform/modules/manifest';
import { floodRecordsAbout } from './disposition-repository';
import { enrollmentRoutes } from './enrollment/enrollment-routes';
import { evacuationStatusRoutes } from './evacuation-status/status-routes';
import { eventListRoutes } from './event-list/event-list-routes';
import { openFloodEvents } from './event-list/open-events';
import { FLOOD_EVENT_OPEN } from './events/event-repository';
import { eventChangeRoutes } from './events/change-routes';
import { eventRoutes } from './events/event-routes';
import { FLOOD_PERMISSIONS } from './permissions';
import { DECLARED_PRIORITY_CRITERIA, type PriorityCriteria } from './priority/criteria';
import { priorityOverrideRoutes } from './priority/override-routes';
import { floodEventSubscriptions, floodLifecycleHandlers } from './registry-lifecycle';

/**
 * The Flood Feature Module (Spec #2): Flood Events, declared and listed (#27), each one's list (#28), how
 * far each Person's evacuation has come (#29), who is added during one (#34), and the Evacuation
 * Priority the list is ordered by, with its overrides (#31), under the criteria it is given.
 */
export const createFloodModule = (
  priorityCriteria: readonly PriorityCriteria[] = DECLARED_PRIORITY_CRITERIA,
): BackendModuleManifest => ({
  ...FLOOD_MODULE,
  dependencies: [REGISTRY_MODULE.moduleId],
  publicContracts: [],
  ownedTables: {
    prefix: 'flood_',
    tables: [
      'flood_event',
      'flood_event_area_version',
      'flood_event_area_village',
      'flood_event_correction',
      'flood_enrollment',
      'flood_evacuation_location',
      'flood_evacuation_status',
      'flood_priority_override',
      'flood_person_disposition',
    ],
  },
  routes: new Hono<AppEnv>()
    .route(FLOOD_EVENTS_PATH, eventRoutes)
    .route(FLOOD_EVENTS_PATH, eventChangeRoutes)
    .route(FLOOD_EVENTS_PATH, eventListRoutes(priorityCriteria))
    .route(FLOOD_EVENTS_PATH, evacuationStatusRoutes)
    .route(FLOOD_EVENTS_PATH, enrollmentRoutes)
    .route(FLOOD_EVENTS_PATH, priorityOverrideRoutes(priorityCriteria)),
  permissions: FLOOD_PERMISSIONS,
  raisedEvents: [FLOOD_EVENT_DECLARED, EVACUATION_STATUS_RECORDED],
  eventSubscriptions: floodEventSubscriptions,
  lifecycleHandlers: floodLifecycleHandlers,
  recordsAbout: floodRecordsAbout,
  scheduledJobs: [],
  openEvents: openFloodEvents,
  hasOpenEvent: FLOOD_EVENT_OPEN,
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
      // The Evacuation Priority is worked out from it (#31), though no Flood response carries it.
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
});

export const floodModule = createFloodModule();
