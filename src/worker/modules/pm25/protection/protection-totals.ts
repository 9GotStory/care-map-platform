import type { ProtectionActionView, ProtectionTotal } from '@shared/schemas/pm25-protection';
import type { ProtectionActionRow } from './protection-repository';

/** An action as staff read it, beside the unit it was recorded for. */
export interface CountedAction {
  row: Pick<ProtectionActionRow, 'serviceUnitId'>;
  view: ProtectionActionView;
}

/**
 * How much of each type was done in each subdistrict by each recorder (Spec #3 story 69). A type
 * is added up only within itself and its unit: different types are never added together, and
 * nothing here counts people (story 70, BEH-044). In the order of subdistrict, the declared
 * types, then the District Health Office before the units.
 */
export function totalsOf(
  actions: readonly CountedAction[],
  typeOrder: readonly string[],
): ProtectionTotal[] {
  const totals = new Map<string, { total: ProtectionTotal; serviceUnitId: string | null }>();
  for (const { row, view } of actions) {
    const key = JSON.stringify([view.subdistrict.code, view.type, view.unit, row.serviceUnitId]);
    const counted = totals.get(key);
    if (counted) counted.total.quantity += view.quantity;
    else {
      totals.set(key, {
        total: {
          subdistrict: view.subdistrict,
          type: view.type,
          label: view.label,
          quantity: view.quantity,
          unit: view.unit,
          organization: view.recorded.organization,
        },
        serviceUnitId: row.serviceUnitId,
      });
    }
  }
  // A type no longer declared comes after the ones that are.
  const rankOf = (type: string) => {
    const rank = typeOrder.indexOf(type);
    return rank === -1 ? typeOrder.length : rank;
  };
  return [...totals.values()]
    .sort(
      (a, b) =>
        a.total.subdistrict.code.localeCompare(b.total.subdistrict.code) ||
        rankOf(a.total.type) - rankOf(b.total.type) ||
        a.total.type.localeCompare(b.total.type) ||
        a.total.unit.localeCompare(b.total.unit) ||
        (a.serviceUnitId ?? '').localeCompare(b.serviceUnitId ?? ''),
    )
    .map(({ total }) => total);
}
