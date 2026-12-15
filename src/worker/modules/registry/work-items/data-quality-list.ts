import type { DataQualityListQuery, ItemOutcome } from '@shared/schemas/work-queues';
import { latest } from '../people/person-repository';
import { PEOPLE_ABOUT, type WorkItemSubject } from './work-item-repository';

/**
 * The Data Quality Review queue as the office lists it (Spec #4 story 5): each item
 * with who and where it is about, read a page at a time and never a query per item.
 */

/** An item's subject, as a list shows it: who it is about first, and how many more. */
export interface ListedItemRow {
  itemId: string;
  ownerModuleId: string;
  itemType: string;
  subjectKind: WorkItemSubject['kind'];
  openedAt: string;
  houseNumber: string | null;
  villageCode: string | null;
  villageNumber: number | null;
  villageName: string | null;
  subdistrictCode: string | null;
  subdistrictName: string | null;
  firstPerson: string | null;
  peopleCount: number;
  outcome: ItemOutcome | null;
  decidedAt: string | null;
}

/** Where an item `w` is about: its Dwelling, or the one its Person lives at, if any. */
const PLACE = `
  LEFT JOIN registry_residence_version res
    ON w.subject_kind = 'person' AND res.person_id = w.subject_id
   AND ${latest('registry_residence_version', 'res')}
  LEFT JOIN registry_dwelling_address_version a
    ON a.dwelling_id = CASE w.subject_kind WHEN 'dwelling' THEN w.subject_id ELSE res.dwelling_id END
   AND ${latest('registry_dwelling_address_version', 'a', 'dwelling_id')}
  LEFT JOIN registry_village vi ON vi.code = a.village_code
  LEFT JOIN registry_village_version vv
    ON vv.code = vi.code AND ${latest('registry_village_version', 'vv', 'code')}
  LEFT JOIN registry_subdistrict_version sv
    ON sv.code = vi.subdistrict_code AND ${latest('registry_subdistrict_version', 'sv', 'code')}`;

/** The filters the office asked for, as conditions on the item `w`, its place and its people. */
function filtersOf({ state, type, subdistrict, village, unit }: DataQualityListQuery) {
  const [ownerModuleId, itemType] = type?.split('.') ?? [];
  const conditions: { sql: string; binds: string[] }[] = [
    { sql: `d.item_id IS ${state === 'open' ? 'NULL' : 'NOT NULL'}`, binds: [] },
  ];
  if (ownerModuleId !== undefined && itemType !== undefined) {
    conditions.push({
      sql: 'w.owner_module_id = ? AND w.item_type = ?',
      binds: [ownerModuleId, itemType],
    });
  }
  if (subdistrict) conditions.push({ sql: 'vi.subdistrict_code = ?', binds: [subdistrict] });
  if (village) conditions.push({ sql: 'vi.code = ?', binds: [village] });
  // A unit's items are those about anyone it is responsible for now.
  if (unit === 'unassigned') {
    conditions.push({
      sql: `EXISTS (SELECT 1 ${PEOPLE_ABOUT} AND c.primary_service_unit_id IS NULL)`,
      binds: [],
    });
  } else if (unit) {
    conditions.push({
      sql: `EXISTS (SELECT 1 ${PEOPLE_ABOUT} AND c.primary_service_unit_id = ?)`,
      binds: [unit],
    });
  }
  return {
    sql: conditions.map((condition) => condition.sql).join(' AND '),
    binds: conditions.flatMap((condition) => condition.binds),
  };
}

/** The longest waiting first, or the newest; decided items the latest decision first. */
function orderOf({ state, sort }: DataQualityListQuery) {
  if (sort === 'newest') return { by: 'opened_at', newestFirst: true } as const;
  if (sort === 'longest_waiting' || state === 'open') {
    return { by: 'opened_at', newestFirst: false } as const;
  }
  return { by: 'decided_at', newestFirst: true } as const;
}

/** The items with their decisions, as the list orders and filters them. */
const QUEUE_ITEMS = `registry_work_item w
                 LEFT JOIN registry_work_item_resolution d ON d.item_id = w.item_id`;

/** One page of the queue: the page is chosen first, then who and where each item is about. */
export async function listItems(
  db: D1Database,
  query: DataQualityListQuery,
  size: number,
): Promise<{ rows: ListedItemRow[]; hasMore: boolean }> {
  const filters = filtersOf(query);
  const { by, newestFirst } = orderOf(query);
  const { results } = await db
    .prepare(
      `SELECT w.item_id AS itemId, w.owner_module_id AS ownerModuleId, w.item_type AS itemType,
              w.subject_kind AS subjectKind, w.opened_at AS openedAt,
              a.house_number AS houseNumber, vi.code AS villageCode,
              vi.village_number AS villageNumber, vv.name AS villageName,
              vi.subdistrict_code AS subdistrictCode, sv.name AS subdistrictName,
              (SELECT i.full_name ${PEOPLE_ABOUT} ORDER BY i.full_name, p.person_id LIMIT 1)
                AS firstPerson,
              (SELECT COUNT(*) ${PEOPLE_ABOUT}) AS peopleCount,
              w.outcome, w.decided_at AS decidedAt
         FROM (SELECT w.item_id, w.owner_module_id, w.item_type, w.subject_kind, w.subject_id,
                      w.opened_at, d.outcome, d.decided_at,
                      ROW_NUMBER() OVER (ORDER BY ${by}${newestFirst ? ' DESC' : ''}, w.item_id) AS place
                 FROM ${QUEUE_ITEMS} ${PLACE}
                WHERE w.queue = 'data_quality_review' AND ${filters.sql}
                ORDER BY place LIMIT ? OFFSET ?) w ${PLACE}
        ORDER BY w.place`,
    )
    .bind(...filters.binds, size + 1, (query.page - 1) * size)
    .all<ListedItemRow>();
  return { rows: results.slice(0, size), hasMore: results.length > size };
}

/**
 * Where an item stands in the list these choices show: how many come before it, and
 * whether it is listed itself. Once it is decided it leaves the open list, and what then
 * stands there is the one that followed it (story 9).
 */
export async function placeInList(
  db: D1Database,
  query: DataQualityListQuery,
  item: { itemId: string; openedAt: string; decidedAt: string | null },
): Promise<{ before: number; listed: boolean }> {
  const filters = filtersOf(query);
  const { by, newestFirst } = orderOf(query);
  const key = by === 'opened_at' ? item.openedAt : item.decidedAt;
  const row = await db
    .prepare(
      `SELECT COUNT(CASE WHEN ${by} ${newestFirst ? '>' : '<'} ?
                           OR (${by} = ? AND w.item_id < ?) THEN 1 END) AS before,
              COUNT(CASE WHEN w.item_id = ? THEN 1 END) AS listed
         FROM ${QUEUE_ITEMS} ${PLACE}
        WHERE w.queue = 'data_quality_review' AND ${filters.sql}`,
    )
    .bind(key, key, item.itemId, item.itemId, ...filters.binds)
    .first<{ before: number; listed: number }>();
  return { before: row?.before ?? 0, listed: (row?.listed ?? 0) > 0 };
}

/** How many open items there are of each type (stories 2, 3). */
export async function countOpenItems(
  db: D1Database,
): Promise<{ ownerModuleId: string; itemType: string; open: number }[]> {
  const { results } = await db
    .prepare(
      `SELECT w.owner_module_id AS ownerModuleId, w.item_type AS itemType, COUNT(*) AS open
         FROM registry_work_item w
         LEFT JOIN registry_work_item_resolution d ON d.item_id = w.item_id
        WHERE w.queue = 'data_quality_review' AND d.item_id IS NULL
        GROUP BY w.owner_module_id, w.item_type
        ORDER BY w.owner_module_id, w.item_type`,
    )
    .all<{ ownerModuleId: string; itemType: string; open: number }>();
  return results;
}
