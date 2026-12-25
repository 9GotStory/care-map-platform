import type { EquipmentKind } from '@shared/schemas/pm25-equipment';
import { inForce, type CriteriaVersion } from '../criteria/criteria';

/**
 * The kinds of equipment issued to a Dwelling (Spec #3 story 71). Declared in versions, as the
 * types of Protection Action are, so that a record keeps the version its kind came from; the
 * Product Owner may extend the list by declaring another.
 */
export type EquipmentKinds = CriteriaVersion & { kinds: readonly EquipmentKind[] };

/** The starting list (Product Owner, 2026-12-08: PM2.5 Episode brief, decision 9). */
export const EQUIPMENT_KINDS_1: EquipmentKinds = {
  version: 'equipment-kinds-1',
  status: 'approved',
  approverRole: 'product_owner',
  approvedOn: '2026-12-08',
  synthetic: false,
  kinds: [{ code: 'air_purifier', label: 'เครื่องฟอกอากาศ' }],
};

/** Every version of the list, the one in force last. */
export const DECLARED_EQUIPMENT_KINDS: readonly EquipmentKinds[] = [EQUIPMENT_KINDS_1];

/** The list in force: no health criterion, so it is in force in every deployment, production too. */
export const equipmentKindsInForce = (): EquipmentKinds | undefined =>
  inForce(DECLARED_EQUIPMENT_KINDS, { syntheticCriteria: false });

/** What a kind is called in the version it was recorded under. */
export const kindLabelOf = (version: string, code: string): string =>
  DECLARED_EQUIPMENT_KINDS.find((each) => each.version === version)?.kinds.find(
    (kind) => kind.code === code,
  )?.label ?? code;
