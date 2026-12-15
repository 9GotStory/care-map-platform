import type { OrganizationScope } from '../../../platform/authorization/authorization';
import { CURRENT_FACTS, CURRENT_HOME, inBatch } from '../people/person-repository';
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
