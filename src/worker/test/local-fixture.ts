import type { ModuleActivationStatus } from '@shared/schemas/modules';
import { env } from 'cloudflare:workers';
import type { BackendModuleManifest } from '../platform/modules/manifest';

/** Seeds the local Synthetic Data account fixture, as `pnpm db:seed:local` does (#290). */
export async function seedLocalAccountFixture(db: D1Database): Promise<void> {
  const fixture = env.TEST_LOCAL_ACCOUNT_FIXTURE;
  if (fixture === undefined) throw new Error('The tests were not given the local account fixture');
  await db.batch(fixture.queries.map((query) => db.prepare(query)));
}

/** The latest entry of one Module's status history: what it is now, and under which version. */
export interface LatestStatusChange {
  moduleId: string;
  toStatus: ModuleActivationStatus;
  processingDeclarationVersion: string;
}

/** Every Module with a status history, each with its latest entry. */
export async function latestStatusChanges(db: D1Database): Promise<LatestStatusChange[]> {
  const { results } = await db
    .prepare(
      `SELECT module_id AS moduleId, to_status AS toStatus,
              processing_declaration_version AS processingDeclarationVersion
         FROM platform_module_status_change c
        WHERE sequence = (SELECT MAX(sequence) FROM platform_module_status_change
                           WHERE module_id = c.module_id)
        ORDER BY module_id`,
    )
    .all<LatestStatusChange>();
  return results;
}

/**
 * Where a status history and the registered manifests disagree, one line each (#290). A
 * Module that is Activated under another version than the one it declares would be
 * Awaiting Re-approval (ADR-0040).
 */
export function versionDisagreements(
  latest: readonly LatestStatusChange[],
  manifests: readonly BackendModuleManifest[],
): string[] {
  return latest.flatMap(({ moduleId, toStatus, processingDeclarationVersion }) => {
    const manifest = manifests.find((registered) => registered.moduleId === moduleId);
    if (manifest === undefined) {
      return [`${moduleId} has a status history, and no registered manifest has that Module ID`];
    }
    const declared = manifest.processingDeclaration.version;
    return toStatus !== 'activated' || declared === processingDeclarationVersion
      ? []
      : [
          `${moduleId} is Activated under ${processingDeclarationVersion}, and its manifest declares ${declared}`,
        ];
  });
}
