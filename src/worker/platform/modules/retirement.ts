import type { Condition } from '../condition';
import { eventTypesObliging } from '../lifecycle/coordinator';
import { undelivered } from '../outbox/delivery-repository';
import { moduleUnderHold } from '../retention/retention-holds';
import type { BackendModuleManifest } from './manifest';
import { holdsData } from './owned-data';

/**
 * What still keeps a Module from being Retired (ADR-0015, BEH-010; #25), so that nothing is
 * orphaned: data it holds, or duties it has yet to finish.
 */
const KINDS = ['data', 'events', 'commands', 'holds'] as const;
export type LeftInModule = (typeof KINDS)[number];

const conditions = (
  manifest: BackendModuleManifest,
  modules: readonly BackendModuleManifest[],
): Record<LeftInModule, Condition> => ({
  data: holdsData(manifest),
  events: undelivered(
    'events',
    manifest.moduleId,
    manifest.eventSubscriptions.map(({ eventType }) => eventType),
  ),
  commands: undelivered('commands', manifest.moduleId, eventTypesObliging(manifest, modules)),
  holds: moduleUnderHold(manifest.moduleId),
});

/** Everything left in the Module, or nothing when it may be Retired. */
export async function leftInModule(
  db: D1Database,
  manifest: BackendModuleManifest,
  modules: readonly BackendModuleManifest[],
): Promise<LeftInModule[]> {
  const asked = conditions(manifest, modules);
  const left = await db
    .prepare(`SELECT ${KINDS.map((kind) => `(${asked[kind].sql}) AS ${kind}`).join(', ')}`)
    .bind(...KINDS.flatMap((kind) => asked[kind].binds))
    .first<Record<LeftInModule, number>>();
  // Whatever could not be told counts as left: Retirement fails closed.
  return KINDS.filter((kind) => left?.[kind] !== 0);
}

/** Whether anything is left in the Module, asked again in the statement that Retires it. */
export function anythingLeft(
  manifest: BackendModuleManifest,
  modules: readonly BackendModuleManifest[],
): Condition {
  const asked = Object.values(conditions(manifest, modules));
  return {
    sql: asked.map(({ sql }) => `(${sql})`).join(' OR '),
    binds: asked.flatMap(({ binds }) => binds),
  };
}
