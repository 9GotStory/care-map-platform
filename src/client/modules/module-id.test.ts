import { expect, it } from 'vitest';
import type { Session } from '@/features/session/queries';
import { activatedManifests, type FrontendModuleManifest } from './manifest';

type SignedIn = Extract<Session, { kind: 'signed-in' }>;

/** Any string, such as one an address brought. */
const anyString: string = 'flood';

/**
 * The `@ts-expect-error` lines are checked by `pnpm typecheck`: each is itself an error once the
 * line below it compiles.
 */
it('takes only a Module ID where one is meant, not any string', () => {
  const manifest: Pick<FrontendModuleManifest, 'moduleId'> = {
    // @ts-expect-error a string that nothing has checked to be a Module ID
    moduleId: anyString,
  };
  const session: Pick<SignedIn, 'activatedModules'> = {
    // @ts-expect-error a string that nothing has checked to be a Module ID
    activatedModules: [anyString],
  };
  // @ts-expect-error a string that nothing has checked to be a Module ID
  const shown = activatedManifests([], [anyString]);

  expect([manifest, session, shown]).toHaveLength(3);
});
