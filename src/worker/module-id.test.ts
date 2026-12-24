import { expect, it } from 'vitest';
import { exampleModule } from './test/example-module';
import type { BackendModuleManifest } from './platform/modules/manifest';
import type { ModuleStatusSource } from './platform/modules/module-status';

/** Any string, such as one a request brought. */
const anyString: string = 'flood';

/**
 * The `@ts-expect-error` lines are checked by `pnpm typecheck`: each is itself an error once the
 * line below it compiles.
 */
it('takes only a Module ID where one is meant, not any string', () => {
  const manifest: BackendModuleManifest = {
    ...exampleModule,
    // @ts-expect-error a string that nothing has checked to be a Module ID
    moduleId: anyString,
    // @ts-expect-error a string that nothing has checked to be a Module ID
    dependencies: [anyString],
  };
  const recorded = new Map([
    [anyString, { status: 'activated', processingDeclarationVersion: 'flood-1' }],
  ]);
  const statuses: ModuleStatusSource = {
    // @ts-expect-error a status recorded for a string that nothing has checked to be a Module ID
    read: async () => recorded,
  };

  expect([manifest, statuses]).toHaveLength(2);
});
