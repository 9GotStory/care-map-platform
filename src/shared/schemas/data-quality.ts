/**
 * The Data Quality Review item types the registry raises (GLOSSARY: Data Quality
 * Review), each with the version of its definition. Deciding items is #55.
 */
export const DATA_QUALITY_ITEM_TYPES = { village_location_mismatch: 1 } as const;
export type DataQualityItemType = keyof typeof DATA_QUALITY_ITEM_TYPES;
