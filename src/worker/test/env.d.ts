import type { D1Migration } from '@cloudflare/vitest-plugin';

declare global {
  namespace Cloudflare {
    interface Env {
      TEST_MIGRATIONS?: D1Migration[];
      /** Empty, for the tests of an upgrade from an earlier migration. */
      UPGRADE_DB?: D1Database;
    }
  }
}
