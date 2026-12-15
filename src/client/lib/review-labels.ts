import { REGISTRY_MODULE } from '@shared/modules/registry';
import { itemTypeKey, VILLAGE_LOCATION_MISMATCH } from '@shared/schemas/data-quality';

/** The types these screens have words for, by `itemTypeKey`: in full, and as a flag says it. */
const ITEM_TYPE: Partial<Record<string, { name: string; flag: string }>> = {
  [itemTypeKey({
    ownerModuleId: REGISTRY_MODULE.moduleId,
    itemType: VILLAGE_LOCATION_MISMATCH.itemType,
  })]: { name: 'พิกัดไม่ตรงกับตำบลของหมู่บ้าน', flag: 'พิกัดไม่ตรงตำบล รอ สสอ. ทบทวน' },
};

/** What a Data Quality Review item asks about (#55). */
export const itemTypeName = (typeKey: string) => ITEM_TYPE[typeKey]?.name ?? 'ข้อมูลที่รอทบทวน';

/**
 * What an open item says on whoever it is about; the office decides it. An item of a type
 * these screens have no words for is still said, never dropped.
 */
export const reviewFlag = (typeKey: string, unknown = 'มีข้อมูลที่รอ สสอ. ทบทวน') =>
  ITEM_TYPE[typeKey]?.flag ?? unknown;
