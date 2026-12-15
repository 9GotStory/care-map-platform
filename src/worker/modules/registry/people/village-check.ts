import { REGISTRY_MODULE } from '@shared/modules/registry';
import { VILLAGE_LOCATION_MISMATCH } from '@shared/schemas/data-quality';
import { subdistrictCodeOf } from '@shared/schemas/master-data';
import { positionOf, type DwellingLocation } from '@shared/schemas/person';
import {
  subdistrictAt,
  type SubdistrictBoundaries,
} from '../../../platform/geography/subdistrict-boundaries';
import { raiseItemStatement } from '../work-items/work-item-repository';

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
    raiseItemStatement(db, {
      itemId: raised.itemId,
      ownerModuleId: REGISTRY_MODULE.moduleId,
      itemType: VILLAGE_LOCATION_MISMATCH.itemType,
      itemTypeVersion: VILLAGE_LOCATION_MISMATCH.version,
      subject: { kind: 'dwelling', id: dwelling.id },
      origin: 'automatic_check',
      evidence: [
        {
          reference: {
            addressVersion: dwelling.addressVersion,
            villageCode: dwelling.villageCode,
            locatedSubdistrictCode: locatedIn,
          },
          sourceRecord: null,
        },
      ],
      valuesKey: villageValuesKey(dwelling.villageCode, dwelling.location),
      opened: { at: raised.at, by: raised.by },
    }),
  ];
}

/** The village and position the check compares, to the millionth of a degree (about 0.1 m). */
export function villageValuesKey(villageCode: string, location: DwellingLocation | undefined) {
  const position = positionOf(location);
  const degrees = position ? [position.latitude, position.longitude] : [];
  return [villageCode, ...degrees.map((degree) => Math.round(degree * 1e6))].join('|');
}
