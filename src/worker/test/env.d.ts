import type { D1Migration } from '@cloudflare/vitest-plugin';

declare global {
  namespace Cloudflare {
    interface Env {
      TEST_MIGRATIONS?: D1Migration[];
      /**
       * The local account fixture, which `pnpm db:seed:local` applies first. It is no
       * migration: the migration reader is what splits it into statements.
       */
      TEST_LOCAL_ACCOUNT_FIXTURE?: D1Migration;
      /** Empty, for the tests of an upgrade from an earlier migration. */
      UPGRADE_DB?: D1Database;
    }
  }
}
