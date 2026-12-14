import type { DwellingLocation } from '@shared/schemas/person';
import {
  subdistrictAt,
  type SubdistrictBoundaries,
} from '../../../platform/geography/subdistrict-boundaries';
import type { DataQualityReviewItem } from './person-repository';

/** What checking a Dwelling's village against its location found (#1 story 82). */
export type VillageCheck = 'matched' | 'mismatch' | 'not_checked';

/**
 * Checks the village named in a Dwelling's address against its location and the
 * configured subdistrict boundaries. The location never decides the village: a
 * position outside the village's subdistrict, or outside every boundary, is a
 * mismatch for Data Quality Review. No location is nothing to check.
 */
export function checkVillage(
  boundaries: SubdistrictBoundaries,
  villageCode: string,
  location: DwellingLocation | undefined,
): { result: VillageCheck; locatedIn: string | null } {
  if (location === undefined || location.state === 'none') {
    return { result: 'not_checked', locatedIn: null };
  }
  const locatedIn = subdistrictAt(boundaries, [location.longitude, location.latitude]) ?? null;
  // A village's code starts with its subdistrict's (master data, #9).
  const matched = locatedIn === villageCode.slice(0, 6);
  return { result: matched ? 'matched' : 'mismatch', locatedIn };
}

/** The Data Quality Review item a mismatch raises on this address version of a Dwelling. */
export function villageMismatchItem(
  check: { locatedIn: string | null },
  dwelling: { id: string; addressVersion: number; villageCode: string },
  item: { itemId: string; at: string; by: string },
): DataQualityReviewItem {
  return {
    itemId: item.itemId,
    itemType: 'village_location_mismatch',
    subject: { kind: 'dwelling', id: dwelling.id },
    evidence: {
      addressVersion: dwelling.addressVersion,
      villageCode: dwelling.villageCode,
      locatedSubdistrictCode: check.locatedIn,
    },
    opened: { at: item.at, by: item.by },
  };
}
