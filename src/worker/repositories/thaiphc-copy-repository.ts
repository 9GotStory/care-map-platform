import type { ServiceUnit } from '@shared/schemas/service-unit';

/** What Care Map keeps of ThaiPHC for its district. */
export interface ThaiPhcCopy {
  subdistricts: { code: string; name: string }[];
  serviceUnits: {
    code: string;
    fiveDigitCode: string | null;
    nineDigitCode: string | null;
    name: string;
  }[];
  villages: {
    code: string;
    subdistrictCode: string;
    villageNumber: number;
    name: string;
    serviceUnitCode: string | null;
  }[];
}

/**
 * Makes the copy the same as what was read, all of it or nothing, and says how many rows that
 * changed. Each list goes in as one value, because D1 limits how many statements a request may run.
 */
export async function renewThaiPhcCopy(
  db: D1Database,
  { subdistricts, serviceUnits, villages }: ThaiPhcCopy,
): Promise<number> {
  const lists = {
    subdistrict: JSON.stringify(subdistricts),
    service_unit: JSON.stringify(serviceUnits),
    village: JSON.stringify(villages),
  };
  // SQLite needs a WHERE between a SELECT and its ON CONFLICT. The one after it keeps a row that is
  // the same already from being written again.
  const results = await db.batch([
    db
      .prepare(
        `INSERT INTO subdistrict (code, name)
         SELECT value ->> 'code', value ->> 'name' FROM json_each(?) WHERE true
         ON CONFLICT (code) DO UPDATE SET name = excluded.name
         WHERE name IS NOT excluded.name`,
      )
      .bind(lists.subdistrict),
    db
      .prepare(
        `INSERT INTO service_unit (code, five_digit_code, nine_digit_code, name)
         SELECT value ->> 'code', value ->> 'fiveDigitCode', value ->> 'nineDigitCode',
           value ->> 'name'
         FROM json_each(?) WHERE true
         ON CONFLICT (code) DO UPDATE SET five_digit_code = excluded.five_digit_code,
           nine_digit_code = excluded.nine_digit_code, name = excluded.name
         WHERE (five_digit_code, nine_digit_code, name)
           IS NOT (excluded.five_digit_code, excluded.nine_digit_code, excluded.name)`,
      )
      .bind(lists.service_unit),
    db
      .prepare(
        `INSERT INTO village (code, subdistrict_code, village_number, name, service_unit_code)
         SELECT value ->> 'code', value ->> 'subdistrictCode', value ->> 'villageNumber',
           value ->> 'name', value ->> 'serviceUnitCode'
         FROM json_each(?) WHERE true
         ON CONFLICT (code) DO UPDATE SET subdistrict_code = excluded.subdistrict_code,
           village_number = excluded.village_number, name = excluded.name,
           service_unit_code = excluded.service_unit_code
         WHERE (subdistrict_code, village_number, name, service_unit_code)
           IS NOT (excluded.subdistrict_code, excluded.village_number, excluded.name,
             excluded.service_unit_code)`,
      )
      .bind(lists.village),
    // What ThaiPHC no longer lists goes, the villages before what they name. A Service Unit that an
    // account names stays.
    db
      .prepare(`DELETE FROM village WHERE code NOT IN (SELECT value ->> 'code' FROM json_each(?))`)
      .bind(lists.village),
    db
      .prepare(
        `DELETE FROM service_unit
         WHERE code NOT IN (SELECT value ->> 'code' FROM json_each(?))
           AND code NOT IN (
             SELECT service_unit_code FROM user_account WHERE service_unit_code IS NOT NULL
           )`,
      )
      .bind(lists.service_unit),
    db
      .prepare(
        `DELETE FROM subdistrict WHERE code NOT IN (SELECT value ->> 'code' FROM json_each(?))`,
      )
      .bind(lists.subdistrict),
  ]);
  return results.reduce((changes, { meta }) => changes + meta.changes, 0);
}

export async function listServiceUnits(db: D1Database): Promise<ServiceUnit[]> {
  const { results } = await db
    .prepare('SELECT code, name FROM service_unit ORDER BY code')
    .all<ServiceUnit>();
  return results;
}

export async function holdsServiceUnit(db: D1Database, code: string): Promise<boolean> {
  const row = await db.prepare('SELECT 1 FROM service_unit WHERE code = ?').bind(code).first();
  return row !== null;
}

export async function findSubdistrictsOutside(
  db: D1Database,
  districtCode: string,
): Promise<string[]> {
  const { results } = await db
    .prepare('SELECT code FROM subdistrict WHERE substr(code, 1, ?) <> ? ORDER BY code')
    .bind(districtCode.length, districtCode)
    .all<{ code: string }>();
  return results.map(({ code }) => code);
}
