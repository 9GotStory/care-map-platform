import type { Context } from 'hono';
import { REGISTRY_MODULE } from '@shared/modules/registry';
import { VILLAGE_LOCATION_MISMATCH } from '@shared/schemas/data-quality';
import { positionOf } from '@shared/schemas/person';
import type { AppEnv } from '../../../platform/http/app-env';
import { listSubdistricts } from '../master-data/master-data-repository';
import { addressView } from '../people/address-view';
import type { DwellingAddressRow } from '../people/dwelling-repository';
import {
  ADDRESS_COLUMNS,
  ADDRESS_NAMES,
  locationOf,
  type RecordedRow,
} from '../people/person-repository';
import { stampOf } from '../people/stamp';
import { locatedAgainstVillage, villageValuesKey } from '../people/village-check';
import type { WorkItemEvidence, WorkItemRow } from './work-item-repository';

/** Whether an item is the registry's own question about a Dwelling's village and location. */
export const isVillageItem = (item: Pick<WorkItemRow, 'ownerModuleId' | 'itemType'>) =>
  item.ownerModuleId === REGISTRY_MODULE.moduleId &&
  item.itemType === VILLAGE_LOCATION_MISMATCH.itemType;

/** One version of a Dwelling's address, with who recorded it and from what. */
type AddressVersionRow = DwellingAddressRow & RecordedRow & { source: string };

/** Every version of a Dwelling's address, the first one first: none is ever edited or removed. */
export async function addressVersions(
  db: D1Database,
  dwellingId: string,
): Promise<AddressVersionRow[]> {
  const { results } = await db
    .prepare(
      `SELECT a.version, ${ADDRESS_COLUMNS}, a.latitude, a.longitude,
              a.recorded_at AS recordedAt, a.recorded_by AS recordedBy, a.source
         FROM registry_dwelling_address_version a ${ADDRESS_NAMES}
        WHERE a.dwelling_id = ?
        ORDER BY a.version`,
    )
    .bind(dwellingId)
    .all<AddressVersionRow>();
  return results;
}

/** What confirming a village item as it stands confirms: the values the Dwelling has now. */
export async function currentVillageValues(db: D1Database, dwellingId: string) {
  const current = (await addressVersions(db, dwellingId)).at(-1);
  return current && villageValuesKey(current.villageCode, locationOf(current));
}

const sameAddress = (a: AddressVersionRow, b: AddressVersionRow) =>
  a.houseNumber === b.houseNumber && a.villageCode === b.villageCode;
const samePosition = (a: AddressVersionRow, b: AddressVersionRow) =>
  a.locationState === b.locationState && a.latitude === b.latitude && a.longitude === b.longitude;

/**
 * The version a value was recorded in: a correction writes the address and the location
 * together, so a value it left alone was recorded earlier, by someone else.
 */
function recordedIn(
  versions: readonly AddressVersionRow[],
  shown: AddressVersionRow,
  same: (a: AddressVersionRow, b: AddressVersionRow) => boolean,
): AddressVersionRow {
  const before = versions.filter((version) => version.version < shown.version);
  const changed = before.findLast((version) => !same(version, shown));
  return before.find((version) => version.version > (changed?.version ?? 0)) ?? shown;
}

/**
 * The two values that disagree, side by side, each with where it came from (Spec #4 stories
 * 8, 51): the village in the address and the subdistrict its location falls in. First as
 * they were when the item was raised, then as they are now; neither is said to be right.
 */
export async function villageConflictView(
  c: Context<AppEnv>,
  item: Pick<WorkItemRow, 'evidenceJson'>,
  versions: readonly AddressVersionRow[],
  names: Map<string, string>,
) {
  const boundaries = c.var.configuration.subdistrictBoundaries;
  const subdistricts = await listSubdistricts(c.env.DB);
  const sideOf = (row: AddressVersionRow) => {
    const position = positionOf(locationOf(row));
    const found = locatedAgainstVillage(boundaries, row.villageCode, locationOf(row));
    const code = found?.subdistrictCode;
    const { location, ...address } = addressView(row);
    const origin = (of: AddressVersionRow) => ({
      source: of.source,
      recorded: stampOf(of, names),
      // Registry records are entered by screens; a migrated one will name its own (ADR-0026).
      sourceRecord: null,
    });
    return {
      address: { ...address, ...origin(recordedIn(versions, row, sameAddress)) },
      location: {
        ...location,
        position: position ? { latitude: position.latitude, longitude: position.longitude } : null,
        // The subdistrict the position falls in; null when it falls in none, or there is no position.
        locatedIn: code
          ? { code, name: subdistricts.find((s) => s.code === code)?.name ?? null }
          : null,
        ...origin(recordedIn(versions, row, samePosition)),
      },
      conflicts: found !== null && !found.matches,
    };
  };
  const [evidence] = JSON.parse(item.evidenceJson) as WorkItemEvidence[];
  const raised = versions.find(({ version }) => version === evidence?.reference.addressVersion);
  const current = versions.at(-1);
  if (!raised || !current) return null;
  return {
    kind: 'village_location' as const,
    raised: sideOf(raised),
    current: sideOf(current),
    changedSinceRaised: !sameAddress(raised, current) || !samePosition(raised, current),
  };
}
