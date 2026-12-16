import type { LocationState } from '@shared/schemas/person';
import type { OrganizationScope } from '../../../platform/authorization/authorization';
import {
  ADDRESS_COLUMNS,
  ADDRESS_NAMES,
  type AddressRow,
  CURRENT_FACTS,
  inScope,
  LIVES_THERE_NOW,
  PRIMARY_DWELLING,
} from './person-repository';

/**
 * The registry's Dwellings as a registration or Relocation chooses them (#17). A
 * Dwelling is reached only through someone in scope who lives there now, Active
 * and not Deceased: a house where only other units' people live stays unseen.
 */

/** A Dwelling of a village, with the names of the people in scope who live there now. */
export interface VillageDwelling {
  dwellingId: string;
  houseNumber: string;
  locationState: LocationState;
  residents: string[];
}

/**
 * The Dwellings of a village where someone in scope lives now, in one query, by
 * house number as staff count them: 4 and 4/1 before 10, then as written.
 */
export async function dwellingsInVillage(
  db: D1Database,
  scope: OrganizationScope,
  villageCode: string,
): Promise<VillageDwelling[]> {
  const condition = inScope(scope);
  const { results } = await db
    .prepare(
      `SELECT a.dwelling_id AS dwellingId, a.house_number AS houseNumber,
              a.location_state AS locationState, i.full_name AS fullName
         FROM registry_person p ${CURRENT_FACTS} ${PRIMARY_DWELLING}
        WHERE a.village_code = ? AND ${LIVES_THERE_NOW}
          AND ${condition.sql}
        ORDER BY CAST(a.house_number AS INTEGER), a.house_number, a.dwelling_id, i.full_name`,
    )
    .bind(villageCode, ...condition.binds)
    .all<Omit<VillageDwelling, 'residents'> & { fullName: string }>();
  const byDwelling = new Map<string, VillageDwelling>();
  for (const { fullName, ...dwelling } of results) {
    const found = byDwelling.get(dwelling.dwellingId) ?? { ...dwelling, residents: [] };
    found.residents.push(fullName);
    byDwelling.set(dwelling.dwellingId, found);
  }
  return [...byDwelling.values()];
}

/**
 * Those of these Dwellings in reach: someone in scope lives there now, Active and not
 * Deceased. A Dwelling out of reach is answered as one that does not exist.
 */
export async function dwellingsInReach(
  db: D1Database,
  scope: OrganizationScope,
  dwellingIds: readonly string[],
): Promise<string[]> {
  if (dwellingIds.length === 0) return [];
  const condition = inScope(scope);
  const { results } = await db
    .prepare(
      `SELECT DISTINCT a.dwelling_id AS dwellingId
         FROM registry_person p ${CURRENT_FACTS} ${PRIMARY_DWELLING}
        WHERE a.dwelling_id IN (SELECT value FROM json_each(?)) AND ${LIVES_THERE_NOW}
          AND ${condition.sql}`,
    )
    .bind(JSON.stringify(dwellingIds), ...condition.binds)
    .all<{ dwellingId: string }>();
  return results.map(({ dwellingId }) => dwellingId);
}

/** Whether one Dwelling is in reach, as above. */
export const dwellingInReach = async (
  db: D1Database,
  scope: OrganizationScope,
  dwellingId: string,
): Promise<boolean> => (await dwellingsInReach(db, scope, [dwellingId])).length > 0;

/** The village named in a Dwelling's latest address. */
export async function villageCodeOf(db: D1Database, dwellingId: string): Promise<string | null> {
  return db
    .prepare(
      `SELECT village_code FROM registry_dwelling_address_version
        WHERE dwelling_id = ? ORDER BY version DESC LIMIT 1`,
    )
    .bind(dwellingId)
    .first<string>('village_code');
}

/** A Dwelling's latest address, with the names it is shown with and where it stands. */
export interface DwellingAddressRow extends AddressRow {
  version: number;
  latitude: number | null;
  longitude: number | null;
}

/**
 * Everything a Dwelling Correction shows before it is confirmed (#1 story 105):
 * the latest address, the names of the residents in scope, how many others live
 * there now, counted but never named, and the Person IDs of everyone living there,
 * which never leave the Worker.
 */
export async function dwellingDetails(
  db: D1Database,
  scope: OrganizationScope,
  dwellingId: string,
): Promise<{
  address: DwellingAddressRow;
  residents: string[];
  othersCount: number;
  livingIds: string[];
} | null> {
  const condition = inScope(scope);
  const [address, residents] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `SELECT a.version, ${ADDRESS_COLUMNS}, a.latitude, a.longitude
           FROM registry_dwelling_address_version a ${ADDRESS_NAMES}
          WHERE a.dwelling_id = ?
          ORDER BY a.version DESC LIMIT 1`,
      )
      .bind(dwellingId),
    db
      .prepare(
        `SELECT p.person_id AS personId, i.full_name AS fullName, CASE WHEN ${condition.sql} THEN 1 ELSE 0 END AS inScope
           FROM registry_person p ${CURRENT_FACTS} ${PRIMARY_DWELLING}
          WHERE a.dwelling_id = ? AND ${LIVES_THERE_NOW}
          ORDER BY i.full_name, p.person_id`,
      )
      .bind(...condition.binds, dwellingId),
  ]);
  const row = address?.results[0] as DwellingAddressRow | undefined;
  if (!row) return null;
  const living = (residents?.results ?? []) as {
    personId: string;
    fullName: string;
    inScope: number;
  }[];
  return {
    address: row,
    residents: living.filter((resident) => resident.inScope === 1).map((r) => r.fullName),
    othersCount: living.filter((resident) => resident.inScope !== 1).length,
    livingIds: living.map((resident) => resident.personId),
  };
}

/**
 * The other Persons in scope who live at this Dwelling now (#16): those a
 * Caregiver may be linked to without retyping them, by name.
 */
export async function coResidentsOf(
  db: D1Database,
  scope: OrganizationScope,
  dwellingId: string,
  personId: string,
): Promise<{ personId: string; fullName: string }[]> {
  const condition = inScope(scope);
  const { results } = await db
    .prepare(
      `SELECT p.person_id AS personId, i.full_name AS fullName
         FROM registry_person p ${CURRENT_FACTS} ${PRIMARY_DWELLING}
        WHERE a.dwelling_id = ? AND ${LIVES_THERE_NOW} AND p.person_id <> ? AND ${condition.sql}
        ORDER BY i.full_name, p.person_id`,
    )
    .bind(dwellingId, personId, ...condition.binds)
    .all<{ personId: string; fullName: string }>();
  return results;
}
