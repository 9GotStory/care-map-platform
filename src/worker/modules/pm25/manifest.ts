import {
  PM25_EPISODES_PATH,
  PM25_EPISODE_AREA_ADJUSTED,
  PM25_EPISODE_CONFIRMED,
  PM25_EPISODE_DISMISSED,
  PM25_EPISODE_PROPOSED,
  PM25_FOLLOW_UP_CORRECTIONS_PATH,
  PM25_FOLLOW_UP_OPTIONS_PATH,
  PM25_MODULE,
  PM25_PEOPLE_PATH,
  PM25_REFERRAL_OUTCOMES_PATH,
  PM25_WATCH_PATH,
} from '@shared/modules/pm25';
import { REGISTRY_MODULE } from '@shared/modules/registry';
import { Hono } from 'hono';
import type { AppEnv } from '../../platform/http/app-env';
import type { BackendModuleManifest } from '../../platform/modules/manifest';
import { mockAirQualityProvider } from './air-quality/mock-provider';
import type { ProviderSource } from './air-quality/provider';
import { retrieveReadings } from './air-quality/retrieval';
import { historyRoutes } from './watch/history-routes';
import { watchRoutes } from './watch/watch-routes';
import { DECLARED_CRITERIA, type DeclaredCriteria } from './criteria/criteria';
import { pm25RecordsAbout } from './disposition-repository';
import { proposeEpisode } from './episodes/detection';
import { equipmentRoutes } from './equipment/equipment-routes';
import { monitoringRoutes } from './enrollment/monitoring-routes';
import { episodeRoutes } from './episodes/episode-routes';
import { openPm25Episodes } from './episodes/open-episodes';
import { followUpRoutes } from './follow-up/follow-up-routes';
import { correctionRoutes } from './follow-up/correction-routes';
import { followUpOptionsRoutes, recordRoutes } from './follow-up/record-routes';
import { referralOutcomeRoutes } from './follow-up/referral-outcome-routes';
import { PM25_PERMISSIONS } from './permissions';
import { protectionRoutes } from './protection/protection-routes';
import { pm25EventSubscriptions, pm25LifecycleHandlers } from './registry-lifecycle';

/**
 * The PM2.5 Feature Module (Spec #3), with the one air-quality provider it reads from and
 * the criteria it declares.
 */
export const createPm25Module = (
  providerFor: ProviderSource,
  criteria: DeclaredCriteria = DECLARED_CRITERIA,
): BackendModuleManifest => ({
  ...PM25_MODULE,
  dependencies: [REGISTRY_MODULE.moduleId],
  publicContracts: [],
  ownedTables: {
    prefix: 'pm25_',
    tables: [
      'pm25_air_quality_reading',
      'pm25_retrieval',
      'pm25_retrieval_outcome',
      'pm25_episode',
      'pm25_episode_trigger_reading',
      'pm25_episode_area_version',
      'pm25_episode_area_subdistrict',
      'pm25_enrollment',
      'pm25_monitoring_record',
      'pm25_referral',
      'pm25_referral_outcome',
      'pm25_monitoring_advice',
      'pm25_monitoring_measure',
      'pm25_screening_answer',
      'pm25_monitoring_correction',
      'pm25_protection_action',
      'pm25_issued_equipment',
    ],
  },
  routes: new Hono<AppEnv>()
    .route(PM25_WATCH_PATH, watchRoutes(providerFor, criteria))
    .route(PM25_WATCH_PATH, historyRoutes(providerFor, criteria))
    .route(PM25_EPISODES_PATH, episodeRoutes(providerFor, criteria))
    .route(PM25_EPISODES_PATH, followUpRoutes(criteria))
    .route(PM25_EPISODES_PATH, recordRoutes(criteria))
    .route(PM25_EPISODES_PATH, protectionRoutes)
    .route(PM25_FOLLOW_UP_OPTIONS_PATH, followUpOptionsRoutes(criteria))
    .route(PM25_REFERRAL_OUTCOMES_PATH, referralOutcomeRoutes)
    .route(PM25_FOLLOW_UP_CORRECTIONS_PATH, correctionRoutes(criteria))
    .route(PM25_PEOPLE_PATH, monitoringRoutes(criteria))
    .route(PM25_PEOPLE_PATH, equipmentRoutes(criteria)),
  permissions: PM25_PERMISSIONS,
  raisedEvents: [
    PM25_EPISODE_PROPOSED,
    PM25_EPISODE_CONFIRMED,
    PM25_EPISODE_DISMISSED,
    PM25_EPISODE_AREA_ADJUSTED,
  ],
  eventSubscriptions: pm25EventSubscriptions,
  lifecycleHandlers: pm25LifecycleHandlers,
  recordsAbout: pm25RecordsAbout,
  scheduledJobs: [
    {
      jobId: 'retrieve-readings',
      async run(context) {
        const provider = providerFor(context);
        // Detection follows each retrieval, and only then: nothing else brings new readings.
        if (await retrieveReadings(provider, context)) {
          await proposeEpisode(criteria, provider, context);
        }
      },
    },
  ],
  openEvents: openPm25Episodes,
  processingDeclaration: {
    // A draft until the Purpose and Legal Basis Review (OI-18); Synthetic Data only.
    version: 'pm25-draft-7',
    // Area-based Protection names no Person, so it adds no required data (#49). Lent equipment
    // is told apart by the address already read (#50).
    purpose:
      'เฝ้าระวังคุณภาพอากาศรายตำบล เสนอช่วงสถานการณ์ฝุ่นให้ผู้ประสานเหตุการณ์ตัดสิน ติดตามรายบุคคลเฉพาะคนที่มีเหตุผลด้านสุขภาพที่ยืนยันแล้วตามเกณฑ์ที่อนุมัติ บันทึกมาตรการป้องกันระดับพื้นที่ และติดตามอุปกรณ์ที่ให้หลังคาเรือนของคนที่ติดตามรายบุคคลยืม',
    legalBasis: { pending: 'OI-18' },
    // Every field its calls on the registry's Public Contract read (#44, #45, #46).
    requiredData: [
      'การพึ่งพาอุปกรณ์ทางการแพทย์',
      'สถานะทะเบียนและสถานะการมีชีวิต',
      'หน่วยรับผิดชอบหลัก',
      'ที่อยู่',
      'พิกัดบ้าน',
      'ชื่อและอายุ',
      // Person summary carries it, though no PM2.5 response does.
      'ระดับภาวะพึ่งพิง',
      'เบอร์ติดต่อของคนที่ติดตาม',
      'ผู้ดูแลและเบอร์ติดต่อ',
      // That something about the Person waits for review, and of what type; never the values.
      'ข้อมูลที่รอทบทวนคุณภาพ',
    ],
    recipients: ['เจ้าหน้าที่ตามสิทธิ์ของตน'],
    retention: { pending: 'OI-12' },
  },
});

/** The Module as deployed: the mock provider, until a real source is approved (OI-20, OI-34). */
export const pm25Module = createPm25Module(({ configuration, now }) =>
  mockAirQualityProvider({ now, script: configuration.airQualityMockScript }),
);
