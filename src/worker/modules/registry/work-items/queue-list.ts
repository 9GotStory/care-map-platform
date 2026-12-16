import type { QueueOrder } from '@shared/schemas/work-queues';
import { calendarDaysSince } from '../../../platform/thai-calendar';
import type { Condition } from '../people/person-repository';
import type { WorkItemRow } from './work-item-repository';

/** What every queue of Work Items shares: how its list is ordered, and where an item stands in it. */

/** The longest waiting first, or the newest; decided items the latest decision first. */
export function orderOf({ state, sort }: QueueOrder) {
  if (sort === 'newest') return { by: 'opened_at', newestFirst: true } as const;
  if (sort === 'longest_waiting' || state === 'open') {
    return { by: 'opened_at', newestFirst: false } as const;
  }
  return { by: 'decided_at', newestFirst: true } as const;
}

/** The items `w` with their decisions `d`, as a list orders and filters them. */
export const QUEUE_ITEMS = `registry_work_item w
                 LEFT JOIN registry_work_item_resolution d ON d.item_id = w.item_id`;

/** The items one list shows: what is read, which of it, and the values both bind. */
export interface QueueSelection {
  from: string;
  where: string;
  binds: readonly unknown[];
}

/** These conditions together, over `from`. */
export const selectionOf = (from: string, conditions: readonly Condition[]): QueueSelection => ({
  from,
  where: conditions.map(({ sql }) => sql).join(' AND '),
  binds: conditions.flatMap(({ binds }) => binds),
});

/** Whether the item is still to be decided. */
export const inState = (state: QueueOrder['state']): Condition => ({
  sql: `d.item_id IS ${state === 'open' ? 'NULL' : 'NOT NULL'}`,
  binds: [],
});

/** What an item's place in a list depends on. */
export type PlacedItem = Pick<WorkItemRow, 'itemId' | 'openedAt' | 'decidedAt'>;

/**
 * Where an item stands in the list these choices show: how many come before it, and
 * whether it is listed itself. Once it is decided it leaves the open list, and what then
 * stands there is the one that followed it (story 9).
 */
export async function placeInQueue(
  db: D1Database,
  order: QueueOrder,
  { from, where, binds }: QueueSelection,
  item: PlacedItem,
): Promise<{ before: number; listed: boolean }> {
  const { by, newestFirst } = orderOf(order);
  const key = by === 'opened_at' ? item.openedAt : item.decidedAt;
  const row = await db
    .prepare(
      `SELECT COUNT(CASE WHEN ${by} ${newestFirst ? '>' : '<'} ?
                           OR (${by} = ? AND w.item_id < ?) THEN 1 END) AS before,
              COUNT(CASE WHEN w.item_id = ? THEN 1 END) AS listed
         FROM ${from}
        WHERE ${where}`,
    )
    .bind(key, key, item.itemId, item.itemId, ...binds)
    .first<{ before: number; listed: number }>();
  return { before: row?.before ?? 0, listed: (row?.listed ?? 0) > 0 };
}

/** How an item stands, as every list says it: its state, since when, and its decision if any. */
export function standingOf<Outcome extends string>(
  row: { openedAt: string; outcome: Outcome | null; decidedAt: string | null },
  now: number,
) {
  return {
    state: row.decidedAt === null ? ('open' as const) : ('resolved' as const),
    openedAt: row.openedAt,
    // A decided item no longer waits.
    waitedDays: row.decidedAt === null ? calendarDaysSince(row.openedAt, now) : null,
    decided:
      row.outcome === null || row.decidedAt === null
        ? null
        : { outcome: row.outcome, at: row.decidedAt },
  };
}
