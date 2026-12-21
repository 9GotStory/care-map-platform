import { commandEventType, LIFECYCLE_COMMANDS } from '../lifecycle/lifecycle';
import { eventTypesObliging } from '../lifecycle/coordinator';
import type { BackendModuleManifest } from './manifest';

/**
 * What still keeps a Module from being Retired (ADR-0015, BEH-010; #25), so that nothing is
 * orphaned: data it holds, or duties it has yet to finish.
 */
const KINDS = ['data', 'events', 'commands', 'holds'] as const;
export type LeftInModule = (typeof KINDS)[number];

/** A condition in SQL, with what it is bound to. */
export interface Condition {
  sql: string;
  bindings: readonly string[];
}

/**
 * Whether the Module holds any row at all, in any table its manifest declares. The platform
 * asks only that, and reads nothing of what a row says (ADR-0014). The names come from the
 * registered manifest, never from a request.
 */
const holdsData = ({ ownedTables }: BackendModuleManifest): Condition => ({
  sql: ownedTables.tables.map((table) => `EXISTS (SELECT 1 FROM "${table}")`).join(' OR ') || '0',
  bindings: [],
});

/** Whether something of these types is not delivered yet, a failed one included, or not yet handed out. */
const undelivered = (
  moduleId: string,
  { delivered, raisedBy }: { delivered: string; raisedBy: readonly string[] },
): Condition => ({
  sql: `EXISTS (SELECT 1 FROM platform_outbox_delivery d
                  JOIN platform_outbox_event e ON e.event_id = d.event_id
                 WHERE d.subscriber = ? AND d.state <> 'delivered'
                   AND e.event_type ${delivered} (SELECT value FROM json_each(?)))
     OR EXISTS (SELECT 1 FROM platform_outbox_event
                 WHERE fanned_out_at IS NULL
                   AND event_type IN (SELECT value FROM json_each(?)))`,
  bindings: [
    moduleId,
    JSON.stringify(LIFECYCLE_COMMANDS.map(commandEventType)),
    JSON.stringify(raisedBy),
  ],
});

/** Whether a Retention Hold on any of the Module's records has not been ended. */
const underHold = (moduleId: string): Condition => ({
  sql: `EXISTS (SELECT 1 FROM platform_retention_hold h
                 WHERE h.module_id = ?
                   AND NOT EXISTS (SELECT 1 FROM platform_retention_hold_end e
                                    WHERE e.hold_id = h.hold_id))`,
  bindings: [moduleId],
});

const conditions = (
  manifest: BackendModuleManifest,
  modules: readonly BackendModuleManifest[],
): Record<LeftInModule, Condition> => ({
  data: holdsData(manifest),
  events: undelivered(manifest.moduleId, {
    delivered: 'NOT IN',
    raisedBy: manifest.eventSubscriptions.map(({ eventType }) => eventType),
  }),
  commands: undelivered(manifest.moduleId, {
    delivered: 'IN',
    raisedBy: eventTypesObliging(manifest, modules),
  }),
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
    .bind(...KINDS.flatMap((kind) => asked[kind].bindings))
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
    bindings: asked.flatMap(({ bindings }) => bindings),
  };
}
