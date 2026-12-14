import { subdistrictCodeOf } from '@shared/schemas/master-data';
import { positionOf, type DwellingLocation } from '@shared/schemas/person';
import {
  subdistrictAt,
  type SubdistrictBoundaries,
} from '../../../platform/geography/subdistrict-boundaries';
import { dataQualityItemStatement } from '../data-quality/data-quality-repository';

/**
 * Checks the village named in a Dwelling's address against its location and the
 * configured subdistrict boundaries (#1 story 82), and gives the statement that
 * raises a Data Quality Review item when they do not match. The location never
 * decides the village: a position outside the village's subdistrict, or outside
 * every boundary, is a mismatch. No location is nothing to check.
 */
export function villageCheckStatements(
  db: D1Database,
  boundaries: SubdistrictBoundaries,
  dwelling: {
    id: string;
    addressVersion: number;
    villageCode: string;
    location: DwellingLocation | undefined;
  },
  raised: { itemId: string; at: string; by: string },
): D1PreparedStatement[] {
  const position = positionOf(dwelling.location);
  if (position === undefined) return [];
  const locatedIn = subdistrictAt(boundaries, [position.longitude, position.latitude]) ?? null;
  if (locatedIn === subdistrictCodeOf(dwelling.villageCode)) return [];
  return [
    dataQualityItemStatement(db, {
      itemId: raised.itemId,
      itemType: 'village_location_mismatch',
      subject: { kind: 'dwelling', id: dwelling.id },
      evidence: {
        addressVersion: dwelling.addressVersion,
        villageCode: dwelling.villageCode,
        locatedSubdistrictCode: locatedIn,
      },
      opened: { at: raised.at, by: raised.by },
    }),
  ];
}
