import type { SubdistrictName } from '../../registry/public-contract';

/** A subdistrict's name by its code, or null where master data holds none. */
export function namingOf(names: readonly SubdistrictName[]): (code: string) => string | null {
  const nameOf = new Map(names.map(({ code, name }) => [code, name]));
  return (code) => nameOf.get(code) ?? null;
}

/** How an episode's area is worded: its subdistricts by name, or by code where none is recorded. */
export function describeArea(
  subdistrictCodes: readonly string[],
  names: readonly SubdistrictName[],
): string {
  const nameOf = namingOf(names);
  return subdistrictCodes.map((code) => `ต.${nameOf(code) ?? code}`).join(', ');
}
