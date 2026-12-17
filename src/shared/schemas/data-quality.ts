/**
 * A Data Quality Review item type as a Module declares it (GLOSSARY: Data Quality
 * Review; ADR-0015), with the version of its definition.
 */
export interface DataQualityItemType {
  itemType: string;
  version: number;
}

/**
 * An item type as a list or filter names it, `moduleId.itemType`: two Modules may each
 * declare a type of the same name.
 */
export const itemTypeKey = (item: { ownerModuleId: string; itemType: string }): string =>
  `${item.ownerModuleId}.${item.itemType}`;

/** The registry's own: a Dwelling whose village does not match its location (#17). */
export const VILLAGE_LOCATION_MISMATCH = {
  itemType: 'village_location_mismatch',
  version: 1,
} as const satisfies DataQualityItemType;

/**
 * Two Persons who may be the same individual (#14; GLOSSARY: Duplicate Detection). Its items
 * wait in a queue of their own, not among the Data Quality Review items.
 */
export const POSSIBLE_DUPLICATE_PERSON = {
  itemType: 'possible_duplicate_person',
  version: 1,
} as const;

/**
 * A Person no Vulnerability Membership and no temporary reason explains (#114; GLOSSARY:
 * Registration Review). Its items wait in the queue of that name (#58).
 */
export const UNEXPLAINED_REGISTRATION = {
  itemType: 'unexplained_registration',
  version: 1,
} as const;

/** Where an item came from (Spec #4 story 41). */
export const WORK_ITEM_ORIGINS = [
  'migration',
  'import_batch',
  'automatic_check',
  'unit_report',
  'registration',
] as const;
export type WorkItemOrigin = (typeof WORK_ITEM_ORIGINS)[number];
