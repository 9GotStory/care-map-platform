/**
 * A Data Quality Review item type as a Module declares it (GLOSSARY: Data Quality
 * Review; ADR-0015), with the version of its definition.
 */
export interface DataQualityItemType {
  itemType: string;
  version: number;
}

/** The registry's own: a Dwelling whose village does not match its location (#17). */
export const VILLAGE_LOCATION_MISMATCH = {
  itemType: 'village_location_mismatch',
  version: 1,
} as const satisfies DataQualityItemType;

/** Where an item came from (Spec #4 story 41). */
export const WORK_ITEM_ORIGINS = [
  'migration',
  'import_batch',
  'automatic_check',
  'unit_report',
  'registration',
] as const;
export type WorkItemOrigin = (typeof WORK_ITEM_ORIGINS)[number];
