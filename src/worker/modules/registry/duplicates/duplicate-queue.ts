import type { WorkItemOrigin } from '@shared/schemas/data-quality';
import type { DuplicateListQuery, ItemOutcome } from '@shared/schemas/work-queues';
import type { OrganizationScope } from '../../../platform/authorization/authorization';
import { CURRENT_FACTS, VILLAGE_IF_ANY } from '../people/person-repository';
import {
  inState,
  orderOf,
  placeInQueue,
  QUEUE_ITEMS,
  selectionOf,
  type QueueCondition,
} from '../work-items/queue-list';
import { MAY_BE } from '../work-items/work-item-repository';
import { findPeople, type FoundPersonRow } from './found-person';

/**
 * The possible duplicates as the office lists them (Spec #4 story 56): each item is a pair
 * of Persons, read a page at a time and never a query per pair.
 */

/** A pair as the list shows it, with both Persons: the one it was raised about first. */
export interface ListedPair {
  itemId: string;
  origin: WorkItemOrigin;
  openedAt: string;
  outcome: ItemOutcome | null;
  decidedAt: string | null;
  people: FoundPersonRow[];
}

/** The pairs the office asked for: those where one of the two Persons meets every filter. */
function chosenOf({ state, subdistrict, village, unit }: DuplicateListQuery) {
  const conditions: QueueCondition[] = [
    { sql: "w.queue = 'possible_duplicate'", binds: [] },
    inState(state),
  ];
  const person: QueueCondition[] = [];
  if (subdistrict) person.push({ sql: 'vi.subdistrict_code = ?', binds: [subdistrict] });
  if (village) person.push({ sql: 'vi.code = ?', binds: [village] });
  if (unit === 'unassigned') {
    person.push({ sql: 'c.primary_service_unit_id IS NULL', binds: [] });
  } else if (unit) {
    person.push({ sql: 'c.primary_service_unit_id = ?', binds: [unit] });
  }
  if (person.length > 0) {
    const { from, where, binds } = selectionOf(
      `registry_person p ${CURRENT_FACTS} ${VILLAGE_IF_ANY}`,
      [{ sql: `p.person_id IN (w.subject_id, ${MAY_BE})`, binds: [] }, ...person],
    );
    conditions.push({ sql: `EXISTS (SELECT 1 FROM ${from} WHERE ${where})`, binds });
  }
  return selectionOf(QUEUE_ITEMS, conditions);
}

/** Where a pair stands in the list these choices show. */
export const placeOfPair = (
  db: D1Database,
  query: DuplicateListQuery,
  item: Parameters<typeof placeInQueue>[3],
) => placeInQueue(db, query, chosenOf(query), item);

/** One page of the pairs: the page is chosen first, then who is in it, in one query. */
export async function listPairs(
  db: D1Database,
  scope: OrganizationScope,
  query: DuplicateListQuery,
  size: number,
): Promise<{ rows: ListedPair[]; hasMore: boolean }> {
  const chosen = chosenOf(query);
  const { by, newestFirst } = orderOf(query);
  const { results } = await db
    .prepare(
      `SELECT w.item_id AS itemId, w.origin, w.opened_at AS openedAt, d.outcome,
              d.decided_at AS decidedAt, w.subject_id AS personId, ${MAY_BE} AS mayBe
         FROM ${chosen.from}
        WHERE ${chosen.where}
        ORDER BY ${by}${newestFirst ? ' DESC' : ''}, w.item_id LIMIT ? OFFSET ?`,
    )
    .bind(...chosen.binds, size + 1, (query.page - 1) * size)
    .all<Omit<ListedPair, 'people'> & { personId: string; mayBe: string }>();
  const page = results.slice(0, size);
  const people = new Map(
    (
      await findPeople(db, scope, {
        sql: 'p.person_id IN (SELECT value FROM json_each(?))',
        binds: [JSON.stringify(page.flatMap(({ personId, mayBe }) => [personId, mayBe]))],
      })
    ).map((person) => [person.personId, person]),
  );
  return {
    rows: page.map(({ personId, mayBe, ...pair }) => ({
      ...pair,
      people: [personId, mayBe].flatMap((id) => people.get(id) ?? []),
    })),
    hasMore: results.length > size,
  };
}
