import {
  villageCode,
  type AddVillage,
  type MasterDataKind,
  type ServiceUnitDetails,
  type ServiceUnitKind,
} from '@shared/schemas/master-data';

/**
 * Registry master data, kept with its history (#1, Owned data): each thing has a
 * row for its code and a version row for each state it has been in. A change adds
 * the next version and nothing is overwritten; the current state is the latest.
 */

/** Who recorded a change and when. A master data change takes effect when recorded. */
export interface Recorded {
  at: string;
  by: string;
}

/** Where each kind of master data keeps its code and its versions. Never caller input. */
const TABLES: Record<MasterDataKind, { identity: string; versions: string; key: string }> = {
  subdistrict: {
    identity: 'registry_subdistrict',
    versions: 'registry_subdistrict_version',
    key: 'code',
  },
  village: { identity: 'registry_village', versions: 'registry_village_version', key: 'code' },
  'service-unit': {
    identity: 'registry_service_unit',
    versions: 'registry_service_unit_version',
    key: 'service_unit_id',
  },
  'service-area': {
    identity: 'registry_service_unit',
    versions: 'registry_service_area_version',
    key: 'service_unit_id',
  },
};

/** A unit that is not a Service Unit in master data; the District Health Office is never one (ADR-0007). */
export const SERVICE_UNIT_NOT_FOUND = {
  code: 'SERVICE_UNIT_NOT_FOUND',
  message: 'The Service Unit is not in master data',
  status: 422,
} as const;

/** Whether master data of this kind holds this code. A Service Area belongs to its Service Unit. */
export async function exists(db: D1Database, kind: MasterDataKind, id: string): Promise<boolean> {
  const { identity, key } = TABLES[kind];
  const row = await db
    .prepare(`SELECT 1 AS found FROM ${identity} WHERE ${key} = ?`)
    .bind(id)
    .first();
  return row !== null;
}

/** The number of the latest version, or 0 when there is none yet. */
export async function latestVersion(
  db: D1Database,
  kind: MasterDataKind,
  id: string,
): Promise<number> {
  const { versions, key } = TABLES[kind];
  const row = await db
    .prepare(`SELECT COALESCE(MAX(version), 0) AS version FROM ${versions} WHERE ${key} = ?`)
    .bind(id)
    .first<{ version: number }>();
  return row?.version ?? 0;
}

/** The SQL condition that picks a thing's latest version, for a version table aliased `v`. */
const LATEST = (versions: string, key: string) =>
  `v.version = (SELECT MAX(version) FROM ${versions} WHERE ${key} = v.${key})`;

/** The code of every subdistrict held, whatever the deployment is configured to serve (#100). */
export async function listSubdistrictCodes(db: D1Database): Promise<string[]> {
  const { results } = await db
    .prepare('SELECT code FROM registry_subdistrict ORDER BY code')
    .all<{ code: string }>();
  return results.map(({ code }) => code);
}

/** A subdistrict of the Geographic Scope as it is now, with its villages. */
export interface SubdistrictView {
  code: string;
  name: string;
  villages: { code: string; villageNumber: number; name: string }[];
}

export async function listSubdistricts(db: D1Database): Promise<SubdistrictView[]> {
  const [subdistricts, villages] = await db.batch<Record<string, unknown>>([
    db.prepare(
      `SELECT v.code, v.name FROM registry_subdistrict_version v
        WHERE ${LATEST('registry_subdistrict_version', 'code')} ORDER BY v.code`,
    ),
    db.prepare(
      `SELECT v.code, i.subdistrict_code AS subdistrictCode, i.village_number AS villageNumber, v.name
         FROM registry_village_version v JOIN registry_village i ON i.code = v.code
        WHERE ${LATEST('registry_village_version', 'code')} ORDER BY v.code`,
    ),
  ]);
  const villageRows = (villages?.results ?? []) as {
    code: string;
    subdistrictCode: string;
    villageNumber: number;
    name: string;
  }[];
  return ((subdistricts?.results ?? []) as { code: string; name: string }[]).map((row) => ({
    ...row,
    villages: villageRows
      .filter((village) => village.subdistrictCode === row.code)
      .map(({ code, villageNumber, name }) => ({ code, villageNumber, name })),
  }));
}

/** Every Service Unit by its ID, with its name now. */
export async function listServiceUnitNames(
  db: D1Database,
): Promise<{ serviceUnitId: string; name: string }[]> {
  const { results } = await db
    .prepare(
      `SELECT v.service_unit_id AS serviceUnitId, v.name FROM registry_service_unit_version v
        WHERE ${LATEST('registry_service_unit_version', 'service_unit_id')}
        ORDER BY v.service_unit_id`,
    )
    .all<{ serviceUnitId: string; name: string }>();
  return results;
}

/** A Service Unit as it is now, with the villages of its current Service Area. */
export interface ServiceUnitView {
  serviceUnitId: string;
  name: string;
  kind: ServiceUnitKind;
  serviceArea: string[];
}

export async function listServiceUnits(db: D1Database): Promise<ServiceUnitView[]> {
  const [units, areas] = await db.batch<Record<string, unknown>>([
    db.prepare(
      `SELECT v.service_unit_id AS serviceUnitId, v.name, v.kind
         FROM registry_service_unit_version v
        WHERE ${LATEST('registry_service_unit_version', 'service_unit_id')}
        ORDER BY v.service_unit_id`,
    ),
    db.prepare(
      `SELECT a.service_unit_id AS serviceUnitId, a.village_code AS villageCode
         FROM registry_service_area_village a
         JOIN registry_service_area_version v
           ON v.service_unit_id = a.service_unit_id AND v.version = a.version
        WHERE ${LATEST('registry_service_area_version', 'service_unit_id')}
        ORDER BY a.village_code`,
    ),
  ]);
  const areaRows = (areas?.results ?? []) as { serviceUnitId: string; villageCode: string }[];
  return ((units?.results ?? []) as Omit<ServiceUnitView, 'serviceArea'>[]).map((row) => ({
    ...row,
    serviceArea: areaRows
      .filter((area) => area.serviceUnitId === row.serviceUnitId)
      .map((area) => area.villageCode),
  }));
}

/** When a version took effect, and who recorded it when. */
export interface VersionStamp {
  version: number;
  effectiveFrom: string;
  recordedAt: string;
  recordedBy: string;
}

const STAMP =
  'v.version, v.effective_from AS effectiveFrom, v.recorded_at AS recordedAt, v.recorded_by AS recordedBy';

/** What each kind's versions hold besides their stamp. */
const VALUES: Record<MasterDataKind, string> = {
  subdistrict: ', v.name',
  village: ', v.name',
  'service-unit': ', v.name, v.kind',
  'service-area': '',
};

/** Every version a thing has had, oldest first. */
export async function history(
  db: D1Database,
  kind: MasterDataKind,
  id: string,
): Promise<(VersionStamp & Record<string, unknown>)[]> {
  const { versions, key } = TABLES[kind];
  const { results } = await db
    .prepare(
      `SELECT ${STAMP}${VALUES[kind]} FROM ${versions} v WHERE v.${key} = ? ORDER BY v.version`,
    )
    .bind(id)
    .all<VersionStamp & Record<string, unknown>>();
  if (kind !== 'service-area') return results;
  const { results: villages } = await db
    .prepare(
      `SELECT version, village_code AS villageCode FROM registry_service_area_village
        WHERE service_unit_id = ? ORDER BY village_code`,
    )
    .bind(id)
    .all<{ version: number; villageCode: string }>();
  return results.map((row) => ({
    ...row,
    villageCodes: villages
      .filter((village) => village.version === row.version)
      .map((village) => village.villageCode),
  }));
}

/** The stamp columns' values, in the order every version insert lists them. */
const stamp = (recorded: Recorded) => [recorded.at, recorded.at, recorded.by] as const;

export function addSubdistrictStatements(
  db: D1Database,
  code: string,
  name: string,
  recorded: Recorded,
): D1PreparedStatement[] {
  return [
    db.prepare('INSERT INTO registry_subdistrict (code) VALUES (?)').bind(code),
    subdistrictVersionStatement(db, code, 1, name, recorded),
  ];
}

export function subdistrictVersionStatement(
  db: D1Database,
  code: string,
  version: number,
  name: string,
  recorded: Recorded,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_subdistrict_version
         (code, version, name, effective_from, recorded_at, recorded_by) VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(code, version, name, ...stamp(recorded));
}

export function addVillageStatements(
  db: D1Database,
  village: AddVillage,
  recorded: Recorded,
): D1PreparedStatement[] {
  const code = villageCode(village);
  return [
    db
      .prepare(
        'INSERT INTO registry_village (code, subdistrict_code, village_number) VALUES (?, ?, ?)',
      )
      .bind(code, village.subdistrictCode, village.villageNumber),
    villageVersionStatement(db, code, 1, village.name, recorded),
  ];
}

export function villageVersionStatement(
  db: D1Database,
  code: string,
  version: number,
  name: string,
  recorded: Recorded,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_village_version
         (code, version, name, effective_from, recorded_at, recorded_by) VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(code, version, name, ...stamp(recorded));
}

export function addServiceUnitStatements(
  db: D1Database,
  serviceUnitId: string,
  details: ServiceUnitDetails,
  recorded: Recorded,
): D1PreparedStatement[] {
  return [
    db
      .prepare('INSERT INTO registry_service_unit (service_unit_id) VALUES (?)')
      .bind(serviceUnitId),
    serviceUnitVersionStatement(db, serviceUnitId, 1, details, recorded),
  ];
}

export function serviceUnitVersionStatement(
  db: D1Database,
  serviceUnitId: string,
  version: number,
  details: ServiceUnitDetails,
  recorded: Recorded,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_service_unit_version
         (service_unit_id, version, name, kind, effective_from, recorded_at, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(serviceUnitId, version, details.name, details.kind, ...stamp(recorded));
}

/** The codes among these that are not villages in master data. */
export async function unknownVillages(db: D1Database, codes: readonly string[]): Promise<string[]> {
  if (codes.length === 0) return [];
  const { results } = await db
    .prepare('SELECT code FROM registry_village WHERE code IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(codes))
    .all<{ code: string }>();
  const known = new Set(results.map((row) => row.code));
  return codes.filter((code) => !known.has(code));
}

/** A new version of a Service Unit's Service Area: exactly these villages. */
export function serviceAreaVersionStatements(
  db: D1Database,
  serviceUnitId: string,
  version: number,
  villageCodes: readonly string[],
  recorded: Recorded,
): D1PreparedStatement[] {
  return [
    db
      .prepare(
        `INSERT INTO registry_service_area_version
           (service_unit_id, version, effective_from, recorded_at, recorded_by) VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(serviceUnitId, version, ...stamp(recorded)),
    ...villageCodes.map((code) =>
      db
        .prepare(
          'INSERT INTO registry_service_area_village (service_unit_id, version, village_code) VALUES (?, ?, ?)',
        )
        .bind(serviceUnitId, version, code),
    ),
  ];
}
