import { DATA_QUALITY_ITEM_TYPES, type DataQualityItemType } from '@shared/schemas/data-quality';

/** A Data Quality Review item the registry raises (#17), with what it was raised on. */
export interface DataQualityReviewItem {
  itemId: string;
  itemType: DataQualityItemType;
  subject: { kind: 'dwelling'; id: string };
  evidence: Record<string, string | number | null>;
  opened: { at: string; by: string };
}

/** Raising a Data Quality Review item: it decides nothing and changes no value (GLOSSARY). */
export function dataQualityItemStatement(
  db: D1Database,
  item: DataQualityReviewItem,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_data_quality_review_item (item_id, item_type, item_type_version,
         subject_kind, subject_id, evidence, origin, opened_at, opened_by)
       VALUES (?, ?, ?, ?, ?, ?, 'registry', ?, ?)`,
    )
    .bind(
      item.itemId,
      item.itemType,
      DATA_QUALITY_ITEM_TYPES[item.itemType],
      item.subject.kind,
      item.subject.id,
      JSON.stringify(item.evidence),
      item.opened.at,
      item.opened.by,
    );
}
