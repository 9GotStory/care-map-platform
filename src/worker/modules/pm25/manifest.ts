import { PM25_EPISODES_PATH, PM25_MODULE, PM25_WATCH_PATH } from '@shared/modules/pm25';
import { REGISTRY_MODULE } from '@shared/modules/registry';
import { Hono } from 'hono';
import type { AppEnv } from '../../platform/http/app-env';
import type { BackendModuleManifest } from '../../platform/modules/manifest';
import { mockAirQualityProvider } from './air-quality/mock-provider';
import type { ProviderSource } from './air-quality/provider';
import { retrieveReadings } from './air-quality/retrieval';
import { watchRoutes } from './watch/watch-routes';
import { DECLARED_CRITERIA, type DeclaredCriteria } from './criteria/criteria';
import { proposeEpisode } from './episodes/detection';
import { episodeRoutes } from './episodes/episode-routes';
import { openPm25Episodes } from './episodes/open-episodes';
import { PM25_PERMISSIONS } from './permissions';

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
    ],
  },
  routes: new Hono<AppEnv>()
    .route(PM25_WATCH_PATH, watchRoutes(providerFor, criteria))
    .route(PM25_EPISODES_PATH, episodeRoutes(providerFor, criteria)),
  permissions: PM25_PERMISSIONS,
  eventSubscriptions: [],
  lifecycleHandlers: [],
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
    version: 'pm25-draft-2',
    purpose:
      'เฝ้าระวังคุณภาพอากาศรายตำบล เสนอช่วงสถานการณ์ฝุ่นให้ผู้ประสานเหตุการณ์ตัดสิน โดยยังไม่ใช้ข้อมูลส่วนบุคคลของประชาชน',
    legalBasis: { pending: 'OI-18' },
    requiredData: [],
    recipients: [],
    retention: { pending: 'OI-12' },
  },
});

/** The Module as deployed: the mock provider, until a real source is approved (OI-20, OI-34). */
export const pm25Module = createPm25Module(({ configuration, now }) =>
  mockAirQualityProvider({ now, script: configuration.airQualityMockScript }),
);
