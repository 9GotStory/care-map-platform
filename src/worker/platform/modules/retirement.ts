import type { Condition } from '../condition';
import { eventTypesObliging } from '../lifecycle/coordinator';
import { undelivered } from '../outbox/delivery-repository';
import type { BackendModuleManifest } from './manifest';

/**
 * What still keeps a Module from being Retired (ADR-0015, BEH-010; #25), so that nothing is
 * orphaned: data it holds, or duties it has yet to finish.
 */
const KINDS = ['data', 'events', 'commands', 'holds'] as const;
export type LeftInModule = (typeof KINDS)[number];

/**
 * Whether the Module holds any row at all, in any table its manifest declares. The platform is
 * no Module, and asks this itself so that none can be Retired by forgetting to answer: only
 * whether a row exists, never what it says. The names come from the registered manifest, never
 * from a request.
 */
const holdsData = ({ ownedTables }: BackendModuleManifest): Condition => ({
  sql: ownedTables.tables.map((table) => `EXISTS (SELECT 1 FROM "${table}")`).join(' OR ') || '0',
  binds: [],
});

/** Whether a Retention Hold on any of the Module's records has not been ended. */
const underHold = (moduleId: string): Condition => ({
  sql: `EXISTS (SELECT 1 FROM platform_retention_hold h
                 WHERE h.module_id = ?
                   AND NOT EXISTS (SELECT 1 FROM platform_retention_hold_end e
                                    WHERE e.hold_id = h.hold_id))`,
  binds: [moduleId],
});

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
  holds: underHold(manifest.moduleId),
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
