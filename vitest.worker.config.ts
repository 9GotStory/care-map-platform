import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsPath = path.join(__dirname, 'migrations');
const migrations = await readD1Migrations(migrationsPath);
// The local Synthetic Data account fixture (#290). It is no migration: the migration
// reader is what splits it into statements, as Wrangler does.
const fixturesDir = 'scripts/fixtures/synthetic';
const accountFixturePath = `${fixturesDir}/local-account.sql`;
const [localAccountFixture] = await readD1Migrations({
  projectPath: __dirname,
  migrationsDir: fixturesDir,
  migrationsPattern: accountFixturePath,
});
if (localAccountFixture === undefined) throw new Error(`${accountFixturePath} was not found`);

/** A synthetic 0.1° square subdistrict boundary from this longitude, on the equator. */
const syntheticSquare = (west: number) => [
  [
    [
      [west, 0],
      [west + 0.1, 0],
      [west + 0.1, 0.1],
      [west, 0.1],
      [west, 0],
    ],
  ],
];

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        // A second, empty database, for upgrading from an earlier migration (ADR-0014).
        d1Databases: { UPGRADE_DB: 'upgrade-test' },
        // Tests run with the test authentication adapter, set here and never in
        // wrangler.jsonc (DEC-025). No `.dev.vars` is needed to run the suite.
        bindings: {
          TEST_MIGRATIONS: migrations,
          TEST_LOCAL_ACCOUNT_FIXTURE: localAccountFixture,
          APP_ENV: 'local',
          AUTH_MODE: 'test',
          TEST_IDENTITY: 'test|local-developer',
          // A synthetic Geographic Scope that is not Song district, so the domain
          // tests prove nothing is tied to one district (ADR-0032, BEH-058).
          GEOGRAPHIC_SCOPE_PROVINCE: '99',
          GEOGRAPHIC_SCOPE_DISTRICT: '9901',
          // The synthetic names of that district's office (DEC-020).
          DISTRICT_HEALTH_OFFICE_NAME: 'สำนักงานสาธารณสุขอำเภอสมมติ',
          DISTRICT_HEALTH_OFFICE_SHORT_NAME: 'สสอ.สมมติ',
          // A synthetic secret for sealing session-bound handles in tests (#12); never deployed.
          HANDLE_SECRET: 'synthetic-test-handle-secret-not-for-deployment',
          // Synthetic subdistrict boundaries (#17): squares in open sea off 0°N 0°E, far
          // from any real place, for the subdistricts the location tests seed.
          SUBDISTRICT_BOUNDARIES: JSON.stringify({
            '990170': syntheticSquare(0),
            '990171': syntheticSquare(0.1),
          }),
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
    // The default, 5 seconds, runs out on a busy machine for a test that registers many
    // people before it reads a page (9GotStory/care-map#276).
    testTimeout: 30_000,
  },
});
