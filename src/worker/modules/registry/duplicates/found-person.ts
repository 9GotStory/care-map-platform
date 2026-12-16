import type { Context } from 'hono';
import type { OrganizationScope } from '../../../platform/authorization/authorization';
import type { AppEnv } from '../../../platform/http/app-env';
import type { ExpectedRefusal } from '../../../platform/transactions';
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

/** A condition over a Person `p`, their current facts and where they live, with its values. */
export interface Condition {
  sql: string;
  binds: unknown[];
}

const FOUND_AMONG = `FROM registry_person p ${CURRENT_FACTS} ${VILLAGE_IF_ANY}`;

/** The Persons in scope who meet a condition, by name, whatever their statuses. */
export function findPeople(db: D1Database, scope: OrganizationScope, condition: Condition) {
  const reach = inScope(scope);
  return findPeopleAnywhere(db, scope, {
    sql: `${reach.sql} AND ${condition.sql}`,
    binds: [...reach.binds, ...condition.binds],
  });
}

/**
 * The same, whichever unit holds them: for Duplicate Detection only. `inScope` tells whose
 * data the caller may show; of the others, nothing but the unit that holds them.
 */
export async function findPeopleAnywhere(
  db: D1Database,
  scope: OrganizationScope,
  condition: Condition,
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
         ${FOUND_AMONG}
        WHERE ${condition.sql}
        ORDER BY i.full_name, p.person_id`,
    )
    .bind(...reach.binds, ...condition.binds)
    .all<FoundPersonRow>();
  return results;
}

/**
 * Refuses the change it is part of when someone not among `known` meets the condition by
 * then: it writes nothing otherwise. The row it would write lacks what every Person has,
 * so the database refuses it.
 */
export function nobodyElseStatement(
  db: D1Database,
  condition: Condition,
  known: readonly FoundPersonRow[],
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_person (person_id, registered_at, registered_by)
       SELECT NULL, NULL, NULL
        WHERE EXISTS (SELECT 1 ${FOUND_AMONG}
                       WHERE ${condition.sql}
                         AND p.person_id NOT IN (SELECT value FROM json_each(?)))`,
    )
    .bind(...condition.binds, JSON.stringify(known.map((person) => person.personId)));
}

/** Someone was registered between looking for possible duplicates and saving. */
export const REGISTERED_SINCE: ExpectedRefusal = {
  matches: /NOT NULL constraint failed: registry_person\./,
  code: 'REGISTERED_SINCE',
  message: 'Someone was registered meanwhile; try again',
};

/** Born in this year, or the year is unknown on either side: that rules nothing out. */
export const maybeBornIn = (year: string | null): Condition => ({
  sql: 'COALESCE(substr(i.birth_date, 1, 4) = ?, 1)',
  binds: [year],
});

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
