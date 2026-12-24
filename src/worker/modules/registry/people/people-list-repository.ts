import type { DependencyLevel } from '@shared/modules/adl-criteria';
import type { PeopleListQuery, PeopleSort, SortOrder } from '@shared/schemas/person';
import type { OrganizationScope } from '../../../platform/authorization/authorization';
import { todayInThailand } from '../../../platform/thai-calendar';
import { nameAnswers } from '../duplicates/person-name';
import { DEPENDENCY_LEVEL } from './adl-repository';
import { CAREGIVER_STATE, DEVICE_STATE, IS_INCOMPLETE, PERSON_FACTS } from './completeness';
import {
  CURRENT_FACTS,
  DEVICE_COLUMNS,
  inScope,
  LIVES_THERE_NOW,
  NAME_PARTS,
  type Condition,
  type DeviceDependencyRow,
  type ListedPersonRow,
  type NamePartsRow,
} from './person-repository';

/** A row of the people list, as it is shown. What it is filtered and counted by stays in the query. */
export interface PeopleListRow extends ListedPersonRow, NamePartsRow, DeviceDependencyRow {
  totalScore: number | null;
  criteriaVersion: string | null;
  carriedOutOn: string | null;
  incomplete: 0 | 1;
}

/**
 * Where a name stands: by the key recorded with its parts (#110). A name recorded before it had
 * parts stands by itself as it was written, since nothing splits it.
 */
const NAME_ORDER = 'COALESCE(i.name_sort_key, i.full_name)';

/**
 * Everyone the list may show: the Active, not Deceased Persons in scope (Spec #1, Lists and
 * screens), the scope applied here so that no figure can reveal anyone outside it. One with no
 * Residence is listed too, with no village.
 */
const listed = (reach: Condition) => `listed AS MATERIALIZED (
  SELECT p.person_id AS personId, i.full_name AS fullName, ${NAME_PARTS},
         ${NAME_ORDER} AS nameOrder,
         i.birth_date_precision AS birthDatePrecision, i.birth_date AS birthDate,
         ra.age_years AS recordedAgeYears, ra.as_of AS recordedAgeAsOf,
         c.primary_service_unit_id AS serviceUnitId, u.name AS serviceUnitName,
         a.village_code AS villageCode, vi.village_number AS villageNumber,
         vv.name AS villageName, vi.subdistrict_code AS subdistrictCode,
         sv.name AS subdistrictName, a.location_state AS locationState,
         ca.total_score AS totalScore, ca.criteria_version AS criteriaVersion,
         ca.carried_out_on AS carriedOutOn,
         ${DEPENDENCY_LEVEL} AS level,
         ${DEVICE_COLUMNS},
         ${DEVICE_STATE} AS deviceState,
         ${CAREGIVER_STATE} AS caregiverState,
         ${IS_INCOMPLETE} AS incomplete
    FROM registry_person p ${PERSON_FACTS}
   WHERE ${LIVES_THERE_NOW} AND ${reach.sql})`;

/** What a filter asks about that may not be known of everyone. */
export type LeftOutFor = 'residence' | 'level' | 'device' | 'caregiver';

/** One thing the list is kept to, over the columns of `listed`. */
interface Filter extends Condition {
  /** Those it leaves out only because what it asks about is not known of them: it does not rule them out. */
  unknown?: { of: LeftOutFor; sql: string };
}

/** The levels, the most dependent first. The two ways of having none are never among them. */
const LEVEL_PLACES: Record<DependencyLevel, number> = {
  bed_bound: 1,
  home_bound: 2,
  socially_active: 3,
};

function filtersOf(query: PeopleListQuery): Filter[] {
  const { unit, subdistrict, village, level } = query;
  const filters: (Filter | false)[] = [
    unit !== undefined &&
      (unit === 'unassigned'
        ? { sql: 'serviceUnitId IS NULL', binds: [] }
        : { sql: 'serviceUnitId = ?', binds: [unit] }),
    (subdistrict !== undefined || village !== undefined) && {
      sql: 'subdistrictCode = COALESCE(?, subdistrictCode) AND villageCode = COALESCE(?, villageCode)',
      binds: [subdistrict ?? null, village ?? null],
      unknown: { of: 'residence', sql: 'villageCode IS NULL' },
    },
    level !== undefined && {
      sql: 'level = ?',
      binds: [level],
      ...(level in LEVEL_PLACES
        ? { unknown: { of: 'level', sql: "level IN ('not_assessed', 'unknown')" } }
        : {}),
    },
    query.device !== undefined && {
      sql: "deviceState = 'recorded'",
      binds: [],
      unknown: { of: 'device', sql: "deviceState = 'not_recorded'" },
    },
    query.caregiver !== undefined && {
      sql: "caregiverState = 'none'",
      binds: [],
      unknown: { of: 'caregiver', sql: "caregiverState = 'not_recorded'" },
    },
    query.incomplete !== undefined && { sql: 'incomplete', binds: [] },
    // No interval is set and no review can be recorded yet (#23), so nobody is due.
    query.review !== undefined && { sql: '0', binds: [] },
  ];
  return filters.filter((filter): filter is Filter => filter !== false);
}

/** The age of a row, as ageOf works it out, on the day the query binds. */
const AGE = `CASE birthDatePrecision
  WHEN 'date' THEN substr(today, 1, 4) - substr(birthDate, 1, 4)
                   - (substr(today, 6) < substr(birthDate, 6))
  WHEN 'year' THEN substr(today, 1, 4) - birthDate
  ELSE recordedAgeYears END`;

const LEVEL_PLACE = `CASE level ${Object.entries(LEVEL_PLACES)
  .map(([level, place]) => `WHEN '${level}' THEN ${place}`)
  .join(' ')} END`;

/** In what order each sort puts the rows; those it puts together go by name. */
const ORDER_BY: Record<PeopleSort, (order: SortOrder) => string> = {
  name: (order) => `nameOrder ${order}`,
  age: (order) => `${AGE} IS NULL, ${AGE} ${order}`,
  // A village's code begins with its subdistrict's.
  village: (order) => `villageCode IS NULL, villageCode ${order}`,
  level: (order) => `${LEVEL_PLACE} IS NULL, ${LEVEL_PLACE} ${order}, level = 'not_assessed'`,
};

/**
 * Those in scope whom a name answers, by the rules the search before registering goes by.
 * SQL cannot tell how alike two Thai names are, so the names alone are read for it first.
 */
async function idsAnswering(db: D1Database, reach: Condition, name: string): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT p.person_id AS personId, i.full_name AS fullName
         FROM registry_person p ${CURRENT_FACTS}
        WHERE ${LIVES_THERE_NOW} AND ${reach.sql}`,
    )
    .bind(...reach.binds)
    .all<{ personId: string; fullName: string }>();
  return results
    .filter(({ fullName }) => nameAnswers(fullName, name))
    .map(({ personId }) => personId);
}

/** What is counted of the people the list holds, what is not known apart (#1 story 67). */
const COUNTED = {
  people: '1',
  deviceDependent: "deviceState = 'recorded'",
  deviceNotRecorded: "deviceState = 'not_recorded'",
  adlNotAssessed: "level = 'not_assessed'",
  incomplete: 'incomplete',
} as const;
const COUNTS = Object.keys(COUNTED) as (keyof typeof COUNTED)[];
export type PeopleCounts = Record<keyof typeof COUNTED, number>;

/**
 * One page of the list kept to these filters, and to a name when one is looked for, in the
 * order asked, with its figures and how many each filter leaves out unasked: the page and the
 * figures are two reads of the same rows, in one batch.
 */
export async function listPeople(
  db: D1Database,
  scope: OrganizationScope,
  query: PeopleListQuery,
  { name, pageSize, now }: { name?: string; pageSize: number; now: number },
): Promise<{
  rows: PeopleListRow[];
  counts: PeopleCounts;
  leftOut: Partial<Record<LeftOutFor, number>>;
}> {
  const reach = inScope(scope);
  const filters = filtersOf(query);
  if (name !== undefined) {
    const ids = await idsAnswering(db, reach, name);
    filters.push({
      sql: 'personId IN (SELECT value FROM json_each(?))',
      binds: [JSON.stringify(ids)],
    });
  }
  // Whether each filter keeps a row is worked out once, beside the row.
  const judged = filters.map(({ sql }, index) => `, COALESCE(${sql}, 0) AS keeps${index}`).join('');
  const from = `WITH ${listed(reach)}, judged AS MATERIALIZED (SELECT *, ? AS today${judged} FROM listed)`;
  const binds = [
    ...reach.binds,
    todayInThailand(now),
    ...filters.flatMap((filter) => filter.binds),
  ];
  const kept = ['1', ...filters.map((_, index) => `keeps${index}`)].join(' AND ');
  // One of whom two things are not known counts for both: kept by neither, and ruled out by neither.
  const ruledOutByNoOther = (than: number) =>
    filters
      .map(({ unknown }, index) =>
        unknown ? `(keeps${index} OR ${unknown.sql})` : `keeps${index}`,
      )
      .filter((_, index) => index !== than);
  const count = (condition: string, as: string) => `COALESCE(SUM(${condition}), 0) AS ${as}`;
  const figures = [
    ...COUNTS.map((name) => count(`${kept} AND ${COUNTED[name]}`, name)),
    ...filters.flatMap(({ unknown }, index) =>
      unknown
        ? [count([unknown.sql, ...ruledOutByNoOther(index)].join(' AND '), `${unknown.of}Unknown`)]
        : [],
    ),
  ];
  const [page, counted] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `${from} SELECT * FROM judged WHERE ${kept}
          ORDER BY ${ORDER_BY[query.sort](query.order)}, nameOrder, personId LIMIT ? OFFSET ?`,
      )
      .bind(...binds, pageSize, (query.page - 1) * pageSize),
    db.prepare(`${from} SELECT ${figures.join(', ')} FROM judged`).bind(...binds),
  ]);
  const figure = (name: string) => Number(counted?.results[0]?.[name] ?? 0);
  return {
    rows: (page?.results ?? []) as unknown as PeopleListRow[],
    counts: Object.fromEntries(COUNTS.map((name) => [name, figure(name)])) as PeopleCounts,
    leftOut: Object.fromEntries(
      filters.flatMap(({ unknown }) =>
        unknown ? [[unknown.of, figure(`${unknown.of}Unknown`)]] : [],
      ),
    ),
  };
}
