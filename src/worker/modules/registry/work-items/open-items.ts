import type { OrganizationScope } from '../../../platform/authorization/authorization';
import {
  CURRENT_FACTS,
  CURRENT_HOME,
  inBatch,
  latest,
  personIdsInScope,
} from '../people/person-repository';
import type { WorkItemOrigin } from '@shared/schemas/data-quality';
import type { WorkItemSubject } from './work-item-repository';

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
 * the one opened first first, in one query. A Person with none is still in the answer.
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
           ON ((w.subject_kind = 'person' AND w.subject_id = p.person_id)
               OR (w.subject_kind = 'dwelling' AND w.subject_id = home.dwelling_id))
          AND w.queue = 'data_quality_review'
          AND NOT EXISTS (SELECT 1 FROM registry_work_item_resolution d WHERE d.item_id = w.item_id)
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
          AND NOT EXISTS (SELECT 1 FROM registry_work_item_resolution d WHERE d.item_id = w.item_id)`,
    )
    .first<{ open: number }>();
  return row?.open ?? 0;
}

/** That a Person was registered despite a possible duplicate, and who in scope they may be. */
export interface PossibleDuplicateRow {
  openedAt: string;
  openedBy: string;
  mayBe: { personId: string; fullName: string }[];
}

/**
 * Those of these Persons in scope who wait for the office to decide whether they are the
 * same individual as another (#14), in one query. Whoever of the others is outside the
 * scope is left out, so a unit learns nothing of another unit's Person.
 */
export async function openPossibleDuplicates(
  db: D1Database,
  scope: OrganizationScope,
  personIds: readonly string[],
): Promise<Map<string, PossibleDuplicateRow>> {
  if (personIds.length === 0) return new Map();
  const [batch, others] = [inBatch(scope, personIds), personIdsInScope(scope)];
  const { results } = await db
    .prepare(
      `SELECT p.person_id AS personId, w.opened_at AS openedAt, w.opened_by AS openedBy,
              other.person_id AS otherId, other.full_name AS otherName
         FROM registry_person p ${CURRENT_FACTS}
         JOIN registry_work_item w
           ON w.queue = 'possible_duplicate' AND w.subject_kind = 'person'
          AND w.subject_id = p.person_id
          AND NOT EXISTS (SELECT 1 FROM registry_work_item_resolution d WHERE d.item_id = w.item_id)
         LEFT JOIN registry_person_identity_version other
           ON other.person_id = json_extract(w.evidence, '$[0].reference.personId')
          AND ${latest('registry_person_identity_version', 'other')}
          AND other.person_id IN (${others.sql})
        WHERE ${batch.sql}
        ORDER BY w.opened_at, other.full_name, w.item_id`,
    )
    .bind(...others.binds, ...batch.binds)
    .all<{
      personId: string;
      openedAt: string;
      openedBy: string;
      otherId: string | null;
      otherName: string | null;
    }>();
  const found = new Map<string, PossibleDuplicateRow>();
  for (const { personId, openedAt, openedBy, otherId, otherName } of results) {
    const row = found.get(personId) ?? { openedAt, openedBy, mayBe: [] };
    if (otherId !== null && otherName !== null) {
      row.mayBe.push({ personId: otherId, fullName: otherName });
    }
    found.set(personId, row);
  }
  return found;
}
