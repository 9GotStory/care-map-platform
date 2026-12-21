import type { ProtectionActionType } from '@shared/schemas/pm25-protection';
import { inForce, type CriteriaVersion } from '../criteria/criteria';

/**
 * The types a Protection Action is chosen from, each counted in its own unit (Spec #3 story 64).
 * Declared in versions, as criteria are, so that a record keeps the version its type and unit
 * came from; the Product Owner may extend the list by declaring another.
 */
export type ProtectionTypes = CriteriaVersion & { types: readonly ProtectionActionType[] };

/** The starting list (Product Owner, 2026-12-08: PM2.5 Episode brief, decision 4). */
export const PROTECTION_TYPES_1: ProtectionTypes = {
  version: 'protection-types-1',
  status: 'approved',
  approverRole: 'product_owner',
  approvedOn: '2026-12-08',
  synthetic: false,
  types: [
    { code: 'volunteer_warning', label: 'แจ้งเตือนผ่าน อสม.', unit: 'หมู่บ้าน' },
    { code: 'masks', label: 'แจกหน้ากาก', unit: 'ชิ้น' },
    { code: 'clean_air_room', label: 'เปิดห้องปลอดฝุ่น', unit: 'ห้อง' },
    { code: 'loudspeaker', label: 'ประกาศเสียงตามสาย', unit: 'ครั้ง' },
  ],
};

/** Every version of the list, the one in force last. */
export const DECLARED_PROTECTION_TYPES: readonly ProtectionTypes[] = [PROTECTION_TYPES_1];

/**
 * The list in force: a decision of the Product Owner's, not a health criterion, so it is in force
 * in every deployment, production too.
 */
export const protectionTypesInForce = (): ProtectionTypes | undefined =>
  inForce(DECLARED_PROTECTION_TYPES, { syntheticCriteria: false });

/** A type as the version it was recorded under declares it. */
export function declaredType(version: string, code: string): ProtectionActionType | undefined {
  return DECLARED_PROTECTION_TYPES.find((each) => each.version === version)?.types.find(
    (type) => type.code === code,
  );
}
