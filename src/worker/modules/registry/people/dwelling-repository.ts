import type { LocationState } from '@shared/schemas/person';
import type { OrganizationScope } from '../../../platform/authorization/authorization';
import { CURRENT_FACTS, inScope, PRIMARY_DWELLING } from './person-repository';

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

/** The Dwellings of a village where someone in scope lives now, by house number, in one query. */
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
        WHERE a.village_code = ? AND r.status = 'active' AND v.status <> 'deceased'
          AND ${condition.sql}
        ORDER BY a.house_number, a.dwelling_id, i.full_name`,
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
 * Whether a Dwelling is in reach: someone in scope lives there now, Active and not
 * Deceased. A Dwelling out of reach is answered as one that does not exist.
 */
export async function dwellingInReach(
  db: D1Database,
  scope: OrganizationScope,
  dwellingId: string,
): Promise<boolean> {
  const condition = inScope(scope);
  const row = await db
    .prepare(
      `SELECT 1 AS found
         FROM registry_person p ${CURRENT_FACTS} ${PRIMARY_DWELLING}
        WHERE a.dwelling_id = ? AND r.status = 'active' AND v.status <> 'deceased'
          AND ${condition.sql}
        LIMIT 1`,
    )
    .bind(dwellingId, ...condition.binds)
    .first<{ found: number }>();
  return row !== null;
}
