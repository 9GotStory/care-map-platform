import { bindings, defineConfig } from 'cf/config';

// Every mode shares this configuration except for its name, APP_ENV and database. Select a mode with `--mode`.
function worker(name: string, appEnv: string, database: { name: string; id: string }) {
  return {
    worker: {
      name,
      compatibilityDate: '2026-04-01',
      compatibilityFlags: ['nodejs_compat'],
      entrypoint: 'src/worker/index.ts',
      observability: { enabled: true },
      assets: {
        notFoundHandling: 'single-page-application' as const,
        runWorkerFirst: ['/api/*'],
      },
      env: {
        APP_ENV: bindings.text(appEnv),
        DB: bindings.d1(database),
      },
    },
  };
}

export default defineConfig((ctx) => {
  switch (ctx.mode) {
    case 'staging':
      return worker('react-cf-d1-starter-staging', 'staging', {
        name: 'REPLACE_WITH_STAGING_D1_NAME',
        id: 'REPLACE_WITH_STAGING_D1_ID',
      });
    // Named `prod` because Vite builds default to `production`, which must stay local.
    case 'prod':
      return worker('react-cf-d1-starter-production', 'production', {
        name: 'REPLACE_WITH_PRODUCTION_D1_NAME',
        id: 'REPLACE_WITH_PRODUCTION_D1_ID',
      });
    case undefined: // cf workers types
    case 'development': // vite dev
    case 'production': // vite build without --mode (Verification Gate)
    case 'test': // vitest
      return worker('react-cf-d1-starter-local', 'local', {
        name: 'app-db-local',
        id: '00000000-0000-4000-8000-000000000000',
      });
    default:
      throw new Error(
        `Unknown Cloudflare mode "${ctx.mode}". Use "staging" or "prod", or omit --mode for local.`,
      );
  }
});
