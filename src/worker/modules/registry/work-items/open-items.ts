import type { OrganizationScope } from '../../../platform/authorization/authorization';
import { idsLeadingTo, standingIdOf } from '../aliases/alias-repository';
import { CURRENT_FACTS, CURRENT_HOME, inBatch } from '../people/person-repository';
import type { WorkItemOrigin } from '@shared/schemas/data-quality';
import { MAY_BE, type WorkItemSubject } from './work-item-repository';

/** The item `w` has no decision yet. */
const UNDECIDED = `NOT EXISTS (SELECT 1 FROM registry_work_item_resolution d WHERE d.item_id = w.item_id)`;

/** The Dwelling a Person lives at now, or the one that stands for it once merged away (#113). */
const STANDING_HOME = standingIdOf('dwelling', 'home.dwelling_id');

/** An open Data Quality Review item, as a page or list about a Person flags it (story 46). */
export interface OpenItemRow {
  itemId: string;
  ownerModuleId: string;
  itemType: string;
  subjectKind: WorkItemSubject['kind'];
  origin: WorkItemOrigin;
  openedAt: string;
  openedBy: string;
}

/**
 * The open items about each of these Persons in scope, or about the Dwelling they live at,
 * the one opened first first, in one query. An item raised about an ID since merged away is
 * about the one that stands. A Person with none is still in the answer.
 */
export async function openItemsAbout(
  db: D1Database,
  scope: OrganizationScope,
  personIds: readonly string[],
): Promise<Map<string, OpenItemRow[]>> {
  if (personIds.length === 0) return new Map();
  const batch = inBatch(scope, personIds);
  const { results } = await db
    .prepare(
      `SELECT p.person_id AS personId, w.item_id AS itemId, w.owner_module_id AS ownerModuleId,
              w.item_type AS itemType, w.subject_kind AS subjectKind, w.origin, w.opened_at AS openedAt,
              w.opened_by AS openedBy
         FROM registry_person p ${CURRENT_FACTS} ${CURRENT_HOME}
         LEFT JOIN registry_work_item w
           ON ((w.subject_kind = 'person' AND w.subject_id IN ${idsLeadingTo('person', 'p.person_id')})
               OR (w.subject_kind = 'dwelling' AND w.subject_id IN ${idsLeadingTo('dwelling', STANDING_HOME)}))
          AND w.queue = 'data_quality_review'
          AND ${UNDECIDED}
        WHERE ${batch.sql}
        ORDER BY w.opened_at, w.item_id`,
    )
    .bind(...batch.binds)
    .all<{ personId: string; itemId: string | null } & Omit<OpenItemRow, 'itemId'>>();
  const items = new Map<string, OpenItemRow[]>();
  for (const { personId, itemId, ...item } of results) {
    const found = items.get(personId) ?? [];
    items.set(personId, itemId === null ? found : [...found, { itemId, ...item }]);
  }
  return items;
}

/** How many pairs of possible duplicates wait for the office to decide (Spec #4 stories 2, 3). */
export async function countOpenPossibleDuplicates(db: D1Database): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS open FROM registry_work_item w
        WHERE w.queue = 'possible_duplicate'
          AND ${UNDECIDED}`,
    )
    .first<{ open: number }>();
  return row?.open ?? 0;
}

/** That a Person may be someone already registered: who they may be, each with the pair's item. */
export interface PossibleDuplicateRow {
  openedAt: string;
  openedBy: string;
  mayBe: { personId: string; itemId: string }[];
}

/**
 * Those of these Persons in scope who wait for the office to decide whether they are the
 * same individual as another (#14), in one query. Who they may be can be outside the scope:
 * read them through it before any is shown.
 */
export async function openPossibleDuplicates(
  db: D1Database,
  scope: OrganizationScope,
  personIds: readonly string[],
): Promise<Map<string, PossibleDuplicateRow>> {
  if (personIds.length === 0) return new Map();
  const batch = inBatch(scope, personIds);
  const { results } = await db
    .prepare(
      `SELECT p.person_id AS personId, w.opened_at AS openedAt, w.opened_by AS openedBy,
              w.item_id AS itemId, ${MAY_BE} AS mayBe
         FROM registry_person p ${CURRENT_FACTS}
         JOIN registry_work_item w
           ON w.queue = 'possible_duplicate' AND w.subject_kind = 'person'
          AND w.subject_id = p.person_id
          AND ${UNDECIDED}
        WHERE ${batch.sql}
        ORDER BY w.opened_at, w.item_id`,
    )
    .bind(...batch.binds)
    .all<{ personId: string; openedAt: string; openedBy: string; itemId: string; mayBe: string }>();
  const found = new Map<string, PossibleDuplicateRow>();
  for (const { personId, openedAt, openedBy, itemId, mayBe } of results) {
    const row = found.get(personId) ?? { openedAt, openedBy, mayBe: [] };
    row.mayBe.push({ personId: mayBe, itemId });
    found.set(personId, row);
  }
  return found;
}
