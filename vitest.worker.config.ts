import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsPath = path.join(__dirname, 'migrations');
const migrations = await readD1Migrations(migrationsPath);

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        // Tests run with the test authentication adapter, set here and never in
        // wrangler.jsonc (DEC-025). No `.dev.vars` is needed to run the suite.
        bindings: {
          TEST_MIGRATIONS: migrations,
          APP_ENV: 'local',
          AUTH_MODE: 'test',
          TEST_IDENTITY: 'test|local-developer',
          // A synthetic Geographic Scope that is not Song district, so the domain
          // tests prove nothing is tied to one district (ADR-0032, BEH-058).
          GEOGRAPHIC_SCOPE_PROVINCE: '99',
          GEOGRAPHIC_SCOPE_DISTRICT: '9901',
          // A synthetic secret for sealing session-bound handles in tests (#12); never deployed.
          HANDLE_SECRET: 'synthetic-test-handle-secret-not-for-deployment',
        },
      },
    }),
  ],
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'src/shared'),
    },
  },
  test: {
    name: 'worker',
    include: ['src/worker/**/*.test.ts'],
    setupFiles: ['src/worker/test/apply-migrations.ts'],
  },
});
