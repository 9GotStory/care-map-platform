import { CURRENT_FACTS, LIVES_THERE_NOW, latest } from '../people/person-repository';

/**
 * The Unassigned queue (Spec #4 story 88), derived from registry state and never
 * stored: every Person who is Active, not Deceased and has no Primary Responsible
 * Unit in effect. A Person with no Residence is still listed, with no village.
 */

/** The current Care Responsibility `c` names no unit: the Person is Unassigned. */
const UNASSIGNED = `${LIVES_THERE_NOW} AND c.primary_service_unit_id IS NULL`;

/** Where the Person `p` lives now, if anywhere: the village `vi` and subdistrict `sv` of their Dwelling. */
const VILLAGE_IF_ANY = `
  LEFT JOIN registry_residence_version res
    ON res.person_id = p.person_id AND ${latest('registry_residence_version', 'res')}
  LEFT JOIN registry_dwelling_address_version a
    ON a.dwelling_id = res.dwelling_id
   AND ${latest('registry_dwelling_address_version', 'a', 'dwelling_id')}
  LEFT JOIN registry_village vi ON vi.code = a.village_code
  LEFT JOIN registry_village_version vv
    ON vv.code = vi.code AND ${latest('registry_village_version', 'vv', 'code')}
  LEFT JOIN registry_subdistrict_version sv
    ON sv.code = vi.subdistrict_code AND ${latest('registry_subdistrict_version', 'sv', 'code')}`;

export interface UnassignedRow {
  personId: string;
  fullName: string;
  villageCode: string | null;
  villageNumber: number | null;
  villageName: string | null;
  subdistrictCode: string | null;
  subdistrictName: string | null;
}

/**
 * One page of Unassigned Persons, by name, in one query. One more row than the
 * page is read to tell whether another page follows.
 */
export async function listUnassigned(
  db: D1Database,
  page: { number: number; size: number },
): Promise<{ rows: UnassignedRow[]; hasMore: boolean }> {
  const { results } = await db
    .prepare(
      `SELECT p.person_id AS personId, i.full_name AS fullName,
              vi.code AS villageCode, vi.village_number AS villageNumber, vv.name AS villageName,
              vi.subdistrict_code AS subdistrictCode, sv.name AS subdistrictName
         FROM registry_person p ${CURRENT_FACTS} ${VILLAGE_IF_ANY}
        WHERE ${UNASSIGNED}
        ORDER BY i.full_name, p.person_id
        LIMIT ? OFFSET ?`,
    )
    .bind(page.size + 1, (page.number - 1) * page.size)
    .all<UnassignedRow>();
  return { rows: results.slice(0, page.size), hasMore: results.length > page.size };
}

/** A unit whose current Service Area covers a village: only ever a suggestion. */
export interface CoveringUnitRow {
  villageCode: string;
  serviceUnitId: string;
  name: string;
}

/**
 * The Service Units whose current Service Area covers each of these villages, in
 * one query, by unit. A Service Area only suggests a unit and never assigns one.
 */
export async function unitsCovering(
  db: D1Database,
  villageCodes: readonly string[],
): Promise<CoveringUnitRow[]> {
  if (villageCodes.length === 0) return [];
  const { results } = await db
    .prepare(
      `SELECT av.village_code AS villageCode, u.service_unit_id AS serviceUnitId, u.name
         FROM registry_service_area_village av
         JOIN registry_service_unit_version u
           ON u.service_unit_id = av.service_unit_id
          AND ${latest('registry_service_unit_version', 'u', 'service_unit_id')}
        WHERE av.village_code IN (SELECT value FROM json_each(?))
          AND av.version = (SELECT MAX(version) FROM registry_service_area_version
                             WHERE service_unit_id = av.service_unit_id)
        ORDER BY av.village_code, u.service_unit_id`,
    )
    .bind(JSON.stringify([...new Set(villageCodes)]))
    .all<CoveringUnitRow>();
  return results;
}

/** Where a Person stands for an assignment: whether they are in the queue, and their Care Responsibility version. */
export interface QueueStanding {
  inQueue: boolean;
  careVersion: number;
}

/** Whether the Person is Unassigned now, and the Care Responsibility version that says so. */
export async function queueStandingOf(
  db: D1Database,
  personId: string,
): Promise<QueueStanding | null> {
  const row = await db
    .prepare(
      `SELECT c.version AS careVersion, (${UNASSIGNED}) AS inQueue
         FROM registry_person p ${CURRENT_FACTS}
        WHERE p.person_id = ?`,
    )
    .bind(personId)
    .first<{ careVersion: number; inQueue: number }>();
  return row && { inQueue: row.inQueue === 1, careVersion: row.careVersion };
}

/** The next Care Responsibility version: the unit assigned, from now, and why. */
export function assignmentStatement(
  db: D1Database,
  assignment: {
    personId: string;
    version: number;
    serviceUnitId: string;
    reason: string;
    at: string;
    by: string;
  },
): D1PreparedStatement {
  const { personId, version, serviceUnitId, reason, at, by } = assignment;
  return db
    .prepare(
      `INSERT INTO registry_care_responsibility_version (person_id, version,
         primary_service_unit_id, effective_from, recorded_at, recorded_by, source, reason)
       VALUES (?, ?, ?, ?, ?, ?, 'unit_assignment', ?)`,
    )
    .bind(personId, version, serviceUnitId, at, at, by, reason);
}

/** How many Persons are Unassigned now. */
export async function countUnassigned(db: D1Database): Promise<number> {
  const row = await db
    .prepare(`SELECT COUNT(*) AS open FROM registry_person p ${CURRENT_FACTS} WHERE ${UNASSIGNED}`)
    .first<{ open: number }>();
  return row?.open ?? 0;
}
