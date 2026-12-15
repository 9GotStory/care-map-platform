import { PM25_MODULE, PM25_WATCH_PATH } from '@shared/modules/pm25';
import { REGISTRY_MODULE } from '@shared/modules/registry';
import { Hono } from 'hono';
import type { AppEnv } from '../../platform/http/app-env';
import type { BackendModuleManifest } from '../../platform/modules/manifest';
import { mockAirQualityProvider } from './air-quality/mock-provider';
import type { ProviderSource } from './air-quality/provider';
import { retrieveReadings } from './air-quality/retrieval';
import { watchRoutes } from './air-quality/watch-routes';
import { PM25_PERMISSIONS } from './permissions';

/** The PM2.5 Feature Module (Spec #3), with the one air-quality provider it reads from. */
export const createPm25Module = (providerFor: ProviderSource): BackendModuleManifest => ({
  ...PM25_MODULE,
  dependencies: [REGISTRY_MODULE.moduleId],
  publicContracts: [],
  ownedTables: {
    prefix: 'pm25_',
    tables: ['pm25_air_quality_reading', 'pm25_retrieval', 'pm25_retrieval_outcome'],
  },
  routes: new Hono<AppEnv>().route(PM25_WATCH_PATH, watchRoutes(providerFor)),
  permissions: PM25_PERMISSIONS,
  eventSubscriptions: [],
  lifecycleHandlers: [],
  scheduledJobs: [
    {
      jobId: 'retrieve-readings',
      run: (context) => retrieveReadings(providerFor(context), context),
    },
  ],
  processingDeclaration: {
    // A draft until the Purpose and Legal Basis Review (OI-18); Synthetic Data only.
    version: 'pm25-draft-1',
    purpose: 'เฝ้าระวังคุณภาพอากาศรายตำบล โดยยังไม่ใช้ข้อมูลส่วนบุคคล',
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
