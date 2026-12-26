import { bindings, defineConfig } from 'cf/config';

// The Geographic Scope (ADR-0032, ADR-0043): Song district. Its first two digits are the province's
// code, Phrae. Never changed for the life of a Deployment's data.
const DISTRICT_CODE = '5406';
const LOCAL_DATABASE = { name: 'app-db-local', id: '00000000-0000-4000-8000-000000000000' };

// Every mode shares this configuration except for its name, APP_ENV, database, entrypoint and,
// in tests, the district. Select a mode with `--mode`.
function worker(
  name: string,
  appEnv: string,
  database: { name: string; id: string },
  entrypoint = 'src/worker/index.ts',
  districtCode = DISTRICT_CODE,
) {
  return {
    worker: {
      name,
      compatibilityDate: '2026-04-01',
      compatibilityFlags: ['nodejs_compat'],
      entrypoint,
      observability: { enabled: true },
      assets: {
        notFoundHandling: 'single-page-application' as const,
        runWorkerFirst: ['/api/*'],
      },
      env: {
        APP_ENV: bindings.text(appEnv),
        DISTRICT_CODE: bindings.text(districtCode),
        DB: bindings.d1(database),
      },
    },
  };
}

export default defineConfig((ctx) => {
  switch (ctx.mode) {
    case 'staging':
      return worker('care-map-staging', 'staging', {
        name: 'REPLACE_WITH_STAGING_D1_NAME',
        id: 'REPLACE_WITH_STAGING_D1_ID',
      });
    // Named `prod` because Vite builds default to `production`, which must stay local.
    case 'prod':
      return worker('care-map-production', 'production', {
        name: 'REPLACE_WITH_PRODUCTION_D1_NAME',
        id: 'REPLACE_WITH_PRODUCTION_D1_ID',
      });
    // The next two have the one entrypoint with the Test Identity, which no deployed mode may use
    // (ADR-0050).
    case 'development': // vite dev
      return worker('care-map-local', 'local', LOCAL_DATABASE, 'src/worker/index.local.ts');
    case 'test': // vitest, in a made-up district: nothing may depend on which one it is
      return worker('care-map-local', 'local', LOCAL_DATABASE, 'src/worker/index.local.ts', '9901');
    case undefined: // cf workers types
    case 'production': // vite build without --mode (Verification Gate)
      return worker('care-map-local', 'local', LOCAL_DATABASE);
    default:
      throw new Error(
        `Unknown Cloudflare mode "${ctx.mode}". Use "staging" or "prod", or omit --mode for local.`,
      );
  }
});
