import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp, type AppDependencies } from './app';
import { registryModule } from './modules/registry/manifest';
import { seedAccount } from './test/accounts';
import { activateModule } from './test/modules';

const BASE = 'https://caremap.test';
const MASTER_DATA = `${BASE}/api/modules/registry/master-data`;
const ADMIN = { 'X-Test-Identity': 'test|master-data-admin' };
const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000000f1';
const UNIT_STAFF = { 'X-Test-Identity': 'test|master-data-unit-staff' };
const DHO_STAFF = { 'X-Test-Identity': 'test|master-data-dho-staff' };
const AUDITOR = { 'X-Test-Identity': 'test|master-data-auditor' };

const errorCode = async (response: Response) =>
  ((await response.json()) as { error: { code: string } }).error.code;

function meIn(deployment: Record<string, unknown>) {
  return createApp().request(`${BASE}/api/me`, {}, deployment);
}

function readMasterData(headers: Record<string, string>) {
  return createApp().request(MASTER_DATA, { headers }, env);
}

function send(
  method: 'POST' | 'PUT',
  path: string,
  headers: Record<string, string>,
  body: unknown,
  dependencies: AppDependencies = {},
) {
  return createApp(dependencies).request(
    `${MASTER_DATA}${path}`,
    {
      method,
      headers: {
        ...headers,
        Origin: BASE,
        'X-Care-Map-Request': '1',
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    },
    env,
  );
}

interface MasterData {
  subdistricts: {
    code: string;
    name: string;
    villages: { code: string; villageNumber: number; name: string }[];
  }[];
  serviceUnits: { serviceUnitId: string; name: string; kind: string; serviceArea: string[] }[];
}

async function masterData(): Promise<MasterData> {
  const response = await readMasterData(ADMIN);
  expect(response.status).toBe(200);
  return (await response.json()) as MasterData;
}

async function subdistrict(code: string) {
  return (await masterData()).subdistricts.find((found) => found.code === code);
}

interface Entry {
  action: string;
  outcome: string;
  targetReference: string | null;
  reason: string | null;
}

/** The Audit Log entries for master data, read through the Audit Viewer. */
async function auditEntries(filters: Record<string, string>): Promise<Entry[]> {
  const response = await createApp().request(
    `${BASE}/api/audit/search`,
    {
      method: 'POST',
      headers: {
        ...AUDITOR,
        Origin: BASE,
        'X-Care-Map-Request': '1',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ filters: { moduleId: 'registry', ...filters } }),
    },
    env,
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { entries: Entry[] }).entries;
}

beforeAll(async () => {
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000000f2',
    displayName: 'เจ้าหน้าที่หน่วย ข้อมูลหลัก',
    status: 'approved',
    issuer: 'test',
    subject: 'master-data-unit-staff',
    roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
  });
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000000f3',
    displayName: 'เจ้าหน้าที่ สสอ. ข้อมูลหลัก',
    status: 'approved',
    issuer: 'test',
    subject: 'master-data-dho-staff',
    roles: [{ role: 'district_health_office_staff' }],
  });
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000000f4',
    displayName: 'ผู้ตรวจสอบ ข้อมูลหลัก',
    status: 'approved',
    issuer: 'test',
    subject: 'master-data-auditor',
    permissionSets: ['audit_viewer'],
  });
  await seedAccount(env.DB, {
    userId: ADMIN_ID,
    displayName: 'ผู้ดูแลระบบ ข้อมูลหลัก',
    status: 'approved',
    issuer: 'test',
    subject: 'master-data-admin',
    roles: [{ role: 'system_administrator' }],
  });
  await activateModule(
    env.DB,
    registryModule.moduleId,
    registryModule.processingDeclaration.version,
    ADMIN_ID,
  );
});

describe('the Geographic Scope in the deployment configuration (BEH-058)', () => {
  it('refuses to serve when the deployment does not state its district', async () => {
    const response = await meIn({ ...env, GEOGRAPHIC_SCOPE_DISTRICT: undefined });

    expect(response.status).toBe(503);
    expect(await errorCode(response)).toBe('CONFIGURATION_ERROR');
  });

  it.each([
    ['does not state its province', { GEOGRAPHIC_SCOPE_PROVINCE: undefined }],
    ['states a district outside its province', { GEOGRAPHIC_SCOPE_DISTRICT: '5406' }],
    ['states a district that is not a district code', { GEOGRAPHIC_SCOPE_DISTRICT: '99' }],
  ])('refuses to serve when the deployment %s', async (_case, scope) => {
    const response = await meIn({ ...env, ...scope });

    expect(response.status).toBe(503);
    expect(await errorCode(response)).toBe('CONFIGURATION_ERROR');
  });
});

describe('subdistricts in the Geographic Scope', () => {
  it('lets a System Administrator add a subdistrict of the synthetic district', async () => {
    const added = await send('POST', '/subdistricts', ADMIN, {
      code: '990101',
      name: 'ตำบลสมมติหนึ่ง',
    });
    expect(added.status).toBe(201);

    const read = await readMasterData(ADMIN);
    expect(read.status).toBe(200);
    expect(await read.json()).toMatchObject({
      geographicScope: { province: '99', district: '9901' },
      subdistricts: expect.arrayContaining([
        { code: '990101', name: 'ตำบลสมมติหนึ่ง', villages: [] },
      ]) as unknown,
    });
  });

  it('records the change in the Audit Log', async () => {
    await send('POST', '/subdistricts', ADMIN, { code: '990102', name: 'ตำบลสมมติสอง' });

    const entries = await auditEntries({ targetReference: '990102' });
    expect(entries.map((entry) => [entry.action, entry.outcome])).toEqual([
      ['master-data.subdistrict.add', 'granted'],
    ]);
  });

  it('refuses a subdistrict whose code is already in master data', async () => {
    await send('POST', '/subdistricts', ADMIN, { code: '990103', name: 'ตำบลสมมติสาม' });

    const again = await send('POST', '/subdistricts', ADMIN, { code: '990103', name: 'ซ้ำ' });

    expect(again.status).toBe(409);
    expect(await errorCode(again)).toBe('SUBDISTRICT_EXISTS');
  });

  it('lets a System Administrator correct the name of a subdistrict, audited', async () => {
    await send('POST', '/subdistricts', ADMIN, { code: '990104', name: 'ตำบลสะกดผิด' });

    const renamed = await send('PUT', '/subdistricts/990104', ADMIN, { name: 'ตำบลสมมติสี่' });

    expect(renamed.status).toBe(200);
    expect(await subdistrict('990104')).toMatchObject({ name: 'ตำบลสมมติสี่' });
    const entries = await auditEntries({ targetReference: '990104' });
    expect(entries.map((entry) => entry.action)).toContain('master-data.subdistrict.rename');
  });

  it('refuses to rename a subdistrict that is not in master data', async () => {
    const response = await send('PUT', '/subdistricts/990199', ADMIN, { name: 'ไม่มีตำบลนี้' });

    expect(response.status).toBe(404);
    expect(await errorCode(response)).toBe('SUBDISTRICT_NOT_FOUND');
  });
});

describe('villages of a subdistrict', () => {
  it('lets a System Administrator add a village by its number in the subdistrict, audited', async () => {
    await send('POST', '/subdistricts', ADMIN, { code: '990105', name: 'ตำบลสมมติห้า' });

    const added = await send('POST', '/villages', ADMIN, {
      subdistrictCode: '990105',
      villageNumber: 3,
      name: 'บ้านทดสอบกลาง',
    });

    expect(added.status).toBe(201);
    expect(await added.json()).toEqual({ code: '99010503' });
    expect((await subdistrict('990105'))?.villages).toEqual([
      { code: '99010503', villageNumber: 3, name: 'บ้านทดสอบกลาง' },
    ]);
    const entries = await auditEntries({ targetReference: '99010503' });
    expect(entries.map((entry) => [entry.action, entry.outcome])).toEqual([
      ['master-data.village.add', 'granted'],
    ]);
  });

  it('refuses a village of a subdistrict that is not in master data', async () => {
    const response = await send('POST', '/villages', ADMIN, {
      subdistrictCode: '990198',
      villageNumber: 1,
      name: 'บ้านไร้ตำบล',
    });

    expect(response.status).toBe(422);
    expect(await errorCode(response)).toBe('SUBDISTRICT_NOT_FOUND');
  });

  it('refuses a village number already used in the subdistrict', async () => {
    await send('POST', '/subdistricts', ADMIN, { code: '990106', name: 'ตำบลสมมติหก' });
    const village = { subdistrictCode: '990106', villageNumber: 1, name: 'บ้านทดสอบหนึ่ง' };
    await send('POST', '/villages', ADMIN, village);

    const again = await send('POST', '/villages', ADMIN, { ...village, name: 'บ้านซ้ำ' });

    expect(again.status).toBe(409);
    expect(await errorCode(again)).toBe('VILLAGE_EXISTS');
  });

  it('lets a System Administrator correct the name of a village, audited', async () => {
    await send('POST', '/subdistricts', ADMIN, { code: '990107', name: 'ตำบลสมมติเจ็ด' });
    await send('POST', '/villages', ADMIN, {
      subdistrictCode: '990107',
      villageNumber: 2,
      name: 'บ้านสะกดผิด',
    });

    const renamed = await send('PUT', '/villages/99010702', ADMIN, { name: 'บ้านทดสอบใต้' });

    expect(renamed.status).toBe(200);
    expect((await subdistrict('990107'))?.villages).toEqual([
      { code: '99010702', villageNumber: 2, name: 'บ้านทดสอบใต้' },
    ]);
    const entries = await auditEntries({ targetReference: '99010702' });
    expect(entries.map((entry) => entry.action)).toContain('master-data.village.rename');
  });

  it('refuses to rename a village that is not in master data', async () => {
    const response = await send('PUT', '/villages/99019901', ADMIN, { name: 'ไม่มีหมู่บ้านนี้' });

    expect(response.status).toBe(404);
    expect(await errorCode(response)).toBe('VILLAGE_NOT_FOUND');
  });
});

describe('Service Units', () => {
  it('lets a System Administrator add a Service Unit with its kind, audited', async () => {
    const added = await send('POST', '/service-units', ADMIN, {
      serviceUnitId: 'SU-SYN-11',
      name: 'รพ.สต.ทดสอบสิบเอ็ด',
      kind: 'health_promoting_hospital',
    });

    expect(added.status).toBe(201);
    expect((await masterData()).serviceUnits).toContainEqual({
      serviceUnitId: 'SU-SYN-11',
      name: 'รพ.สต.ทดสอบสิบเอ็ด',
      kind: 'health_promoting_hospital',
      serviceArea: [],
    });
    const entries = await auditEntries({ targetReference: 'SU-SYN-11' });
    expect(entries.map((entry) => [entry.action, entry.outcome])).toEqual([
      ['master-data.service-unit.add', 'granted'],
    ]);
  });

  it('refuses a Service Unit whose ID is already in master data', async () => {
    const unit = {
      serviceUnitId: 'SU-SYN-12',
      name: 'สสช.ทดสอบ',
      kind: 'community_health_station',
    };
    await send('POST', '/service-units', ADMIN, unit);

    const again = await send('POST', '/service-units', ADMIN, { ...unit, name: 'ซ้ำ' });

    expect(again.status).toBe(409);
    expect(await errorCode(again)).toBe('SERVICE_UNIT_EXISTS');
  });

  it('lets a System Administrator correct the name and kind of a Service Unit, audited', async () => {
    await send('POST', '/service-units', ADMIN, {
      serviceUnitId: 'SU-SYN-13',
      name: 'หน่วยสะกดผิด',
      kind: 'community_health_station',
    });

    const corrected = await send('PUT', '/service-units/SU-SYN-13', ADMIN, {
      name: 'รพ.ทดสอบ',
      kind: 'hospital',
    });

    expect(corrected.status).toBe(200);
    expect((await masterData()).serviceUnits).toContainEqual({
      serviceUnitId: 'SU-SYN-13',
      name: 'รพ.ทดสอบ',
      kind: 'hospital',
      serviceArea: [],
    });
    const entries = await auditEntries({ targetReference: 'SU-SYN-13' });
    expect(entries.map((entry) => entry.action)).toContain('master-data.service-unit.correct');
  });

  it('refuses to correct a Service Unit that is not in master data', async () => {
    const response = await send('PUT', '/service-units/SU-SYN-99', ADMIN, {
      name: 'ไม่มีหน่วยนี้',
      kind: 'hospital',
    });

    expect(response.status).toBe(404);
    expect(await errorCode(response)).toBe('SERVICE_UNIT_NOT_FOUND');
  });
});

describe('Service Areas', () => {
  beforeAll(async () => {
    await send('POST', '/subdistricts', ADMIN, { code: '990110', name: 'ตำบลสมมติสิบ' });
    for (const villageNumber of [1, 2, 3]) {
      await send('POST', '/villages', ADMIN, {
        subdistrictCode: '990110',
        villageNumber,
        name: `บ้านทดสอบที่ ${villageNumber}`,
      });
    }
    await send('POST', '/service-units', ADMIN, {
      serviceUnitId: 'SU-SYN-21',
      name: 'รพ.สต.ทดสอบยี่สิบเอ็ด',
      kind: 'health_promoting_hospital',
    });
  });

  it('lets a System Administrator set the villages a Service Unit covers, audited', async () => {
    const set = await send('PUT', '/service-units/SU-SYN-21/service-area', ADMIN, {
      villageCodes: ['99011002', '99011001'],
    });

    expect(set.status).toBe(200);
    expect((await masterData()).serviceUnits).toContainEqual(
      expect.objectContaining({
        serviceUnitId: 'SU-SYN-21',
        serviceArea: ['99011001', '99011002'],
      }),
    );
    const entries = await auditEntries({ targetReference: 'SU-SYN-21' });
    expect(entries.map((entry) => entry.action)).toContain('master-data.service-area.set');
  });

  it('refuses a Service Area naming a village not in master data, and changes nothing', async () => {
    await send('PUT', '/service-units/SU-SYN-21/service-area', ADMIN, {
      villageCodes: ['99011003'],
    });

    const response = await send('PUT', '/service-units/SU-SYN-21/service-area', ADMIN, {
      villageCodes: ['99011001', '99011099'],
    });

    expect(response.status).toBe(422);
    expect(await errorCode(response)).toBe('VILLAGE_NOT_FOUND');
    expect((await masterData()).serviceUnits).toContainEqual(
      expect.objectContaining({ serviceUnitId: 'SU-SYN-21', serviceArea: ['99011003'] }),
    );
  });

  it('refuses a Service Area for a Service Unit not in master data', async () => {
    const response = await send('PUT', '/service-units/SU-SYN-98/service-area', ADMIN, {
      villageCodes: [],
    });

    expect(response.status).toBe(404);
    expect(await errorCode(response)).toBe('SERVICE_UNIT_NOT_FOUND');
  });

  it('treats a village in no Service Area as ordinary master data, never as a problem', async () => {
    await send('PUT', '/service-units/SU-SYN-21/service-area', ADMIN, { villageCodes: [] });

    const data = await masterData();
    expect(data.serviceUnits.flatMap((unit) => unit.serviceArea)).not.toContain('99011002');
    expect(data.subdistricts.find((found) => found.code === '990110')?.villages).toContainEqual({
      code: '99011002',
      villageNumber: 2,
      name: 'บ้านทดสอบที่ 2',
    });
  });

  it('lets a village sit in the Service Areas of two units', async () => {
    await send('POST', '/service-units', ADMIN, {
      serviceUnitId: 'SU-SYN-22',
      name: 'รพ.ทดสอบยี่สิบสอง',
      kind: 'hospital',
    });
    await send('PUT', '/service-units/SU-SYN-21/service-area', ADMIN, {
      villageCodes: ['99011001'],
    });

    const shared = await send('PUT', '/service-units/SU-SYN-22/service-area', ADMIN, {
      villageCodes: ['99011001'],
    });

    expect(shared.status).toBe(200);
  });
});

describe('the Geographic Scope bounds master data (BEH-058)', () => {
  it('refuses a subdistrict outside the district the deployment serves, and records it', async () => {
    const response = await send('POST', '/subdistricts', ADMIN, {
      code: '540601',
      name: 'ตำบลนอกขอบเขต',
    });

    expect(response.status).toBe(422);
    expect(await errorCode(response)).toBe('OUTSIDE_GEOGRAPHIC_SCOPE');
    const entries = await auditEntries({ targetReference: '540601' });
    expect(entries.map((entry) => [entry.outcome, entry.reason])).toEqual([
      ['refused', 'OUTSIDE_GEOGRAPHIC_SCOPE'],
    ]);
  });
});

describe('a master data change that cannot be audited (BEH-047)', () => {
  it('saves nothing and says so', async () => {
    const brokenSink = {
      statementFor: (db: D1Database) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
    };

    const response = await send(
      'POST',
      '/subdistricts',
      ADMIN,
      { code: '990120', name: 'ตำบลไม่ถูกบันทึก' },
      { auditSink: brokenSink },
    );

    expect(response.status).toBe(503);
    expect(await subdistrict('990120')).toBeUndefined();
  });
});

describe('who maintains master data', () => {
  it.each([
    ['Service Unit Staff', UNIT_STAFF],
    ['District Health Office Staff', DHO_STAFF],
  ])('refuses a change by %s', async (_who, headers) => {
    const response = await send('POST', '/subdistricts', headers, {
      code: '990109',
      name: 'ตำบลที่ไม่ควรเกิด',
    });

    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe('FORBIDDEN');
    const subdistricts = (await (await readMasterData(ADMIN)).json()) as {
      subdistricts: { code: string }[];
    };
    expect(subdistricts.subdistricts.map((subdistrict) => subdistrict.code)).not.toContain(
      '990109',
    );
  });

  it('records each refused change in the Audit Log', async () => {
    await send('POST', '/subdistricts', UNIT_STAFF, { code: '990108', name: 'ตำบลปฏิเสธ' });

    const entries = await auditEntries({
      action: 'master-data.subdistrict.add',
      outcome: 'refused',
    });
    expect(entries.map((entry) => entry.reason)).toContain('FORBIDDEN');
  });

  it('refuses to show master data maintenance to anyone but a System Administrator', async () => {
    const response = await readMasterData(UNIT_STAFF);

    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe('FORBIDDEN');
  });
});
