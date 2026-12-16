import type { Context } from 'hono';
import type { OrganizationScope } from '../../../platform/authorization/authorization';
import type { AppEnv } from '../../../platform/http/app-env';
import { ageFrom } from '../people/person-page';
import {
  CURRENT_FACTS,
  inScope,
  responsibleUnitOf,
  VILLAGE_IF_ANY,
  type ListedPersonRow,
  type PersonRow,
} from '../people/person-repository';
import { whereFrom, type QueuePlaceRow } from '../work-queues/queue-row';

/** A Person whatever their statuses, as a search or Duplicate Detection reads them (#14). */
export type FoundPersonRow = Omit<
  ListedPersonRow,
  'villageCode' | 'villageNumber' | 'villageName' | 'locationState'
> &
  Pick<PersonRow, 'registrationStatus' | 'vitalStatus'> &
  QueuePlaceRow & { houseNumber: string | null; inScope: number };

/**
 * The Persons `p` who meet a condition over their current facts and where they live, by
 * name, each with whether they are in scope. The caller keeps the others to itself.
 */
export async function findPeople(
  db: D1Database,
  scope: OrganizationScope,
  condition: { sql: string; binds: unknown[] },
): Promise<FoundPersonRow[]> {
  const reach = inScope(scope);
  const { results } = await db
    .prepare(
      `SELECT p.person_id AS personId, i.full_name AS fullName,
              i.birth_date_precision AS birthDatePrecision, i.birth_date AS birthDate,
              ra.age_years AS recordedAgeYears, ra.as_of AS recordedAgeAsOf,
              c.primary_service_unit_id AS serviceUnitId, u.name AS serviceUnitName,
              r.status AS registrationStatus, v.status AS vitalStatus,
              a.house_number AS houseNumber, vi.code AS villageCode,
              vi.village_number AS villageNumber, vv.name AS villageName,
              vi.subdistrict_code AS subdistrictCode, sv.name AS subdistrictName,
              CASE WHEN ${reach.sql} THEN 1 ELSE 0 END AS inScope
         FROM registry_person p ${CURRENT_FACTS} ${VILLAGE_IF_ANY}
        WHERE ${condition.sql}
        ORDER BY i.full_name, p.person_id`,
    )
    .bind(...reach.binds, ...condition.binds)
    .all<FoundPersonRow>();
  return results;
}

/** The Person was born in the year bound, or either year is unknown: that rules nothing out. */
export const BORN_IN = `COALESCE(substr(i.birth_date, 1, 4) = ?, 1)`;

/** A Person in scope, as whoever looks for them tells them from another of the same name. */
export async function foundPersonView(c: Context<AppEnv>, row: FoundPersonRow) {
  return {
    handle: await c.var.handles.issue('person', row.personId),
    fullName: row.fullName,
    age: ageFrom(row, c.var.now()),
    houseNumber: row.houseNumber,
    village: whereFrom(row).village,
    responsibleUnit: responsibleUnitOf(row),
    registrationStatus: row.registrationStatus,
    vitalStatus: row.vitalStatus,
  };
}
