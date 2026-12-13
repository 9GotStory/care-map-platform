import {
  villageCode,
  type AddServiceUnit,
  type AddSubdistrict,
  type AddVillage,
  type CorrectServiceUnit,
  type ServiceUnitKind,
} from '@shared/schemas/master-data';

/** A subdistrict of the Geographic Scope, with its villages. */
export interface SubdistrictView {
  code: string;
  name: string;
  villages: { code: string; villageNumber: number; name: string }[];
}

export async function listSubdistricts(db: D1Database): Promise<SubdistrictView[]> {
  const [subdistricts, villages] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT code, name FROM registry_subdistrict ORDER BY code'),
    db.prepare(
      `SELECT code, subdistrict_code AS subdistrictCode, village_number AS villageNumber, name
         FROM registry_village ORDER BY code`,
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

export function addSubdistrictStatement(
  db: D1Database,
  subdistrict: AddSubdistrict,
): D1PreparedStatement {
  return db
    .prepare('INSERT INTO registry_subdistrict (code, name) VALUES (?, ?)')
    .bind(subdistrict.code, subdistrict.name);
}

export async function subdistrictExists(db: D1Database, code: string): Promise<boolean> {
  const row = await db
    .prepare('SELECT 1 AS found FROM registry_subdistrict WHERE code = ?')
    .bind(code)
    .first();
  return row !== null;
}

export function renameSubdistrictStatement(
  db: D1Database,
  code: string,
  name: string,
): D1PreparedStatement {
  return db.prepare('UPDATE registry_subdistrict SET name = ? WHERE code = ?').bind(name, code);
}

export function addVillageStatement(db: D1Database, village: AddVillage): D1PreparedStatement {
  return db
    .prepare(
      'INSERT INTO registry_village (code, subdistrict_code, village_number, name) VALUES (?, ?, ?, ?)',
    )
    .bind(villageCode(village), village.subdistrictCode, village.villageNumber, village.name);
}

export async function villageExists(db: D1Database, code: string): Promise<boolean> {
  const row = await db
    .prepare('SELECT 1 AS found FROM registry_village WHERE code = ?')
    .bind(code)
    .first();
  return row !== null;
}

export function renameVillageStatement(
  db: D1Database,
  code: string,
  name: string,
): D1PreparedStatement {
  return db.prepare('UPDATE registry_village SET name = ? WHERE code = ?').bind(name, code);
}

/** A Service Unit with the villages of its Service Area. */
export interface ServiceUnitView {
  serviceUnitId: string;
  name: string;
  kind: ServiceUnitKind;
  serviceArea: string[];
}

export async function listServiceUnits(db: D1Database): Promise<ServiceUnitView[]> {
  const [units, areas] = await db.batch<Record<string, unknown>>([
    db.prepare(
      `SELECT service_unit_id AS serviceUnitId, name, kind
         FROM registry_service_unit ORDER BY service_unit_id`,
    ),
    db.prepare(
      `SELECT service_unit_id AS serviceUnitId, village_code AS villageCode
         FROM registry_service_area_village ORDER BY village_code`,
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

export function addServiceUnitStatement(db: D1Database, unit: AddServiceUnit): D1PreparedStatement {
  return db
    .prepare('INSERT INTO registry_service_unit (service_unit_id, name, kind) VALUES (?, ?, ?)')
    .bind(unit.serviceUnitId, unit.name, unit.kind);
}

export async function serviceUnitExists(db: D1Database, serviceUnitId: string): Promise<boolean> {
  const row = await db
    .prepare('SELECT 1 AS found FROM registry_service_unit WHERE service_unit_id = ?')
    .bind(serviceUnitId)
    .first();
  return row !== null;
}

export function correctServiceUnitStatement(
  db: D1Database,
  serviceUnitId: string,
  unit: CorrectServiceUnit,
): D1PreparedStatement {
  return db
    .prepare('UPDATE registry_service_unit SET name = ?, kind = ? WHERE service_unit_id = ?')
    .bind(unit.name, unit.kind, serviceUnitId);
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

/** Replaces a Service Unit's Service Area with these villages. */
export function setServiceAreaStatements(
  db: D1Database,
  serviceUnitId: string,
  villageCodes: readonly string[],
): D1PreparedStatement[] {
  return [
    db
      .prepare('DELETE FROM registry_service_area_village WHERE service_unit_id = ?')
      .bind(serviceUnitId),
    ...villageCodes.map((code) =>
      db
        .prepare(
          'INSERT INTO registry_service_area_village (service_unit_id, village_code) VALUES (?, ?)',
        )
        .bind(serviceUnitId, code),
    ),
  ];
}
