import type { SubdistrictName } from '../../registry/public-contract';

/** How an episode's area is worded: its subdistricts by name, or by code where none is recorded. */
export function describeArea(
  subdistrictCodes: readonly string[],
  names: readonly SubdistrictName[],
): string {
  const nameOf = new Map(names.map(({ code, name }) => [code, name]));
  return subdistrictCodes.map((code) => `ต.${nameOf.get(code) ?? code}`).join(', ');
}
