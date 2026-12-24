import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { Hono } from 'hono';
import { moduleIdSchema } from '@shared/schemas/modules';
import { createApp, type AppDependencies, type AppEnv } from './app';
import { MODULES } from './modules';
import { registryModule } from './modules/registry/manifest';
import type { BackendModuleManifest } from './platform/modules/manifest';
import { createScheduledHandler } from './scheduled';
import { exampleModule } from './test/example-module';
import { seedAccount } from './test/accounts';
import { activateModule, recordedStatuses } from './test/modules';
import { named, registeringAnyway } from './test/registry';

/**
 * The Care Network, Medical Device Dependency and contact numbers (#16; #1 stories
 * 106–109), through the Worker HTTP API against Local D1. Synthetic Data only
 * (ADR-0018): every name, number and code is made up.
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
/** 10:00 on 15 December 2026 in Thailand. */
const NOW = Date.parse('2026-12-15T03:00:00.000Z');

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000016a1';
const UNIT_A_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000016a2';
const UNIT_B_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000016a4';
const DHO_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000016a5';
const AUDITOR_ID = '0b9f6a2e-0000-4000-8000-0000000016a6';

const as = (subject: string, session = 'session-1') => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': session,
});
const ADMIN = as('cn-admin');
const UNIT_A = as('cn-unit-a');
const UNIT_B = as('cn-unit-b');
const DHO = as('cn-dho');
const AUDITOR = as('cn-auditor');

const UNIT_A_ID = 'SU-T16-A';
const UNIT_B_ID = 'SU-T16-B';
const SUBDISTRICT = '990176';
const VILLAGE = '99017601';

const at = (now: number): AppDependencies => ({ now: () => now });

function send(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  dependencies: AppDependencies = at(NOW),
) {
  return createApp(dependencies).request(
    url,
    {
      method: 'POST',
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

function read(url: string, headers: Record<string, string>, now = NOW) {
  return createApp(at(now)).request(url, { headers }, env);
}

/** Registers a Home-bound Person (ADL 5/20) for the unit of `headers`. */
async function register(fullName: string, headers = UNIT_A, houseNumber = '16', unit = UNIT_A_ID) {
  const response = await registeringAnyway((body) => send(`${REGISTRY}/people`, headers, body), {
    ...named(fullName),
    sex: 'female',
    dateOfBirth: { precision: 'year', year: 1940 },
    dwelling: { houseNumber, villageCode: VILLAGE },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 5, carriedOutOn: '2026-12-10' },
    ...(headers === DHO && { responsibleUnit: { kind: 'unit', serviceUnitId: unit } }),
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

/** Registers a Home-bound Person who lives in the same Dwelling as `housemate`. */
async function registerWith(fullName: string, housemate: string) {
  const { dwelling } = (
    (await (await read(`${REGISTRY}/people/${housemate}`, UNIT_A)).json()) as {
      person: { dwelling: { handle: string } };
    }
  ).person;
  const response = await registeringAnyway((body) => send(`${REGISTRY}/people`, UNIT_A, body), {
    ...named(fullName),
    sex: 'male',
    dateOfBirth: { precision: 'year', year: 1950 },
    dwelling: { handle: dwelling.handle },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 5, carriedOutOn: '2026-12-10' },
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

const post = (handle: string, path: string, body: unknown = {}, headers = UNIT_A) =>
  send(`${REGISTRY}/people/${handle}/${path}`, headers, body);

interface Stamp {
  at: string;
  by: string | null;
}
interface Member {
  handle: string;
  name: string;
  linked: boolean;
  role?: string;
  primary?: boolean;
  from: string;
  recorded: Stamp;
  contactNumbers: { handle: string; number: string; from: string }[] | null;
}
interface PersonPage {
  caregiver: { state: string; since?: string; recorded?: Stamp };
  caregivers: Member[];
  healthVolunteers: Member[];
  careNetworkHistory: { kind: string; name: string; role?: string; from: string; to: string }[];
  devices: {
    state: string;
    since?: string;
    entries?: { handle: string; device: string; from: string; recorded: Stamp }[];
  };
  deviceHistory: { device: string; from: string; to: string }[];
  contactNumbers: { handle: string; number: string; from: string; recorded: Stamp }[] | null;
  coResidents: { handle: string; fullName: string }[];
  toComplete: string[];
}

async function personPage(handle: string, headers: Record<string, string> = UNIT_A) {
  const response = await read(`${REGISTRY}/people/${handle}`, headers);
  expect(response.status).toBe(200);
  return ((await response.json()) as { person: PersonPage }).person;
}

async function refusalOf(response: Response) {
  return { status: response.status, ...((await response.json()) as { error: { code: string } }) };
}

beforeAll(async () => {
  for (const [userId, subject, roles] of [
    [ADMIN_ID, 'cn-admin', [{ role: 'system_administrator' }]],
    [UNIT_A_STAFF_ID, 'cn-unit-a', [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }]],
    [UNIT_B_STAFF_ID, 'cn-unit-b', [{ role: 'service_unit_staff', serviceUnitId: UNIT_B_ID }]],
    [DHO_STAFF_ID, 'cn-dho', [{ role: 'district_health_office_staff' }]],
  ] as const) {
    await seedAccount(env.DB, {
      userId,
      displayName: `เจ้าหน้าที่ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [...roles],
    });
  }
  await seedAccount(env.DB, {
    userId: AUDITOR_ID,
    displayName: 'ผู้ตรวจสอบเครือข่าย',
    status: 'approved',
    issuer: 'test',
    subject: 'cn-auditor',
    permissionSets: ['audit_viewer'],
  });
  await activateModule(
    env.DB,
    registryModule.moduleId,
    registryModule.processingDeclaration.version,
    ADMIN_ID,
  );
  const masterData = `${REGISTRY}/master-data`;
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ตำบลเครือข่าย' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านเครือข่าย' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_A_ID, name: 'รพ.สต.เครือข่ายเอ', kind: 'health_promoting_hospital' },
    ],
    [
      '/service-units',
      { serviceUnitId: UNIT_B_ID, name: 'สสช.เครือข่ายบี', kind: 'community_health_station' },
    ],
  ] as const) {
    expect((await send(`${masterData}${path}`, ADMIN, body)).status).toBe(201);
  }
});

describe('adding a Caregiver (#1 story 106)', () => {
  it('records a Caregiver by name with a role, and the person page no longer asks for one', async () => {
    const handle = await register('นางทดสอบ มีผู้ดูแล');
    expect((await personPage(handle)).caregiver).toEqual({ state: 'not_recorded' });
    expect((await personPage(handle)).toComplete).toContain('caregiver');

    const response = await post(handle, 'caregivers', {
      who: { name: 'นางสาวสมมุติ ลูกสาว' },
      role: 'child',
      effectiveDate: '2026-12-01',
    });

    expect(response.status).toBe(201);
    const page = await personPage(handle);
    expect(page.caregiver).toEqual({ state: 'recorded' });
    expect(page.caregivers).toEqual([
      expect.objectContaining({
        name: 'นางสาวสมมุติ ลูกสาว',
        linked: false,
        role: 'child',
        primary: false,
        from: '2026-12-01',
        recorded: { at: new Date(NOW).toISOString(), by: 'เจ้าหน้าที่ cn-unit-a' },
      }),
    ]);
    expect(page.toComplete).not.toContain('caregiver');
  });
});

describe('No Caregiver and Caregiver Not Recorded (#1 story 107)', () => {
  it('records No Caregiver as an established fact, told apart from Caregiver Not Recorded', async () => {
    const handle = await register('นายทดสอบ ไม่มีผู้ดูแล');

    const response = await post(handle, 'no-caregiver', { effectiveDate: '2026-12-12' });

    expect(response.status).toBe(201);
    const page = await personPage(handle);
    expect(page.caregiver).toEqual({
      state: 'no_caregiver',
      since: '2026-12-12',
      recorded: { at: new Date(NOW).toISOString(), by: 'เจ้าหน้าที่ cn-unit-a' },
    });
    expect(page.caregivers).toEqual([]);
    expect(page.toComplete).not.toContain('caregiver');
  });

  it('refuses No Caregiver while a Caregiver is in effect, and keeps the Caregiver', async () => {
    const handle = await register('นางทดสอบ ยังมีผู้ดูแล');
    await post(handle, 'caregivers', { who: { name: 'นายสมมุติ สามี' }, role: 'spouse' });

    const response = await post(handle, 'no-caregiver');

    expect(await refusalOf(response)).toMatchObject({
      status: 409,
      error: { code: 'CAREGIVER_IN_EFFECT' },
    });
    expect((await personPage(handle)).caregiver).toEqual({ state: 'recorded' });
  });

  it('refuses No Caregiver when it is already recorded', async () => {
    const handle = await register('นายทดสอบ ไม่มีผู้ดูแลซ้ำ');
    expect((await post(handle, 'no-caregiver')).status).toBe(201);

    const response = await post(handle, 'no-caregiver');

    expect(await refusalOf(response)).toMatchObject({
      status: 409,
      error: { code: 'ALREADY_RECORDED' },
    });
  });
});

describe('ending a Caregiver (#1 story 106)', () => {
  it('ends the Caregiver with history, and with none left the Person is Caregiver Not Recorded again, never No Caregiver', async () => {
    const handle = await register('นางทดสอบ ผู้ดูแลย้ายออก');
    expect((await post(handle, 'no-caregiver', { effectiveDate: '2026-12-01' })).status).toBe(201);
    await post(handle, 'caregivers', {
      who: { name: 'นายสมมุติ หลานชาย' },
      role: 'other_relative',
      effectiveDate: '2026-12-05',
    });
    const [caregiver] = (await personPage(handle)).caregivers;

    const response = await post(handle, `caregivers/${caregiver!.handle}/end`, {
      effectiveDate: '2026-12-14',
    });

    expect(response.status).toBe(200);
    const page = await personPage(handle);
    expect(page.caregiver).toEqual({ state: 'not_recorded' });
    expect(page.caregivers).toEqual([]);
    expect(page.careNetworkHistory).toMatchObject([
      {
        kind: 'caregiver',
        name: 'นายสมมุติ หลานชาย',
        role: 'other_relative',
        from: '2026-12-05',
        to: '2026-12-14',
      },
    ]);
    expect(page.toComplete).toContain('caregiver');
  });

  // Characterization: the date checks came with ending a member.
  it('refuses an end dated before the Caregiver began, or after today, and keeps them', async () => {
    const handle = await register('นางทดสอบ วันสิ้นสุดผิด');
    await post(handle, 'caregivers', {
      who: { name: 'นางสมมุติ ผู้ดูแลจ้าง' },
      role: 'hired_caregiver',
      effectiveDate: '2026-12-10',
    });
    const [caregiver] = (await personPage(handle)).caregivers;
    const end = (effectiveDate: string) =>
      post(handle, `caregivers/${caregiver!.handle}/end`, { effectiveDate });

    expect(await refusalOf(await end('2026-12-09'))).toMatchObject({
      status: 422,
      error: { code: 'BEFORE_START' },
    });
    expect(await refusalOf(await end('2026-12-16'))).toMatchObject({
      status: 422,
      error: { code: 'FUTURE_DATE' },
    });
    expect((await personPage(handle)).caregivers).toHaveLength(1);
  });
});

describe('the Primary Caregiver (#1 story 106)', () => {
  it('marks one Caregiver primary when added, and moves the mark when another is set primary', async () => {
    const handle = await register('นางทดสอบ ผู้ดูแลหลัก');
    await post(handle, 'caregivers', {
      who: { name: 'นางสาวสมมุติ ลูกคนโต' },
      role: 'child',
      primary: true,
    });
    await post(handle, 'caregivers', { who: { name: 'นายสมมุติ ลูกคนเล็ก' }, role: 'child' });
    const primaryOf = async () =>
      (await personPage(handle)).caregivers.map((cg) => [cg.name, cg.primary]);
    expect(await primaryOf()).toEqual([
      ['นางสาวสมมุติ ลูกคนโต', true],
      ['นายสมมุติ ลูกคนเล็ก', false],
    ]);
    const younger = (await personPage(handle)).caregivers[1]!;

    const response = await post(handle, `caregivers/${younger.handle}/primary`);

    expect(response.status).toBe(200);
    expect(await primaryOf()).toEqual([
      ['นางสาวสมมุติ ลูกคนโต', false],
      ['นายสมมุติ ลูกคนเล็ก', true],
    ]);
  });
});

describe('a Caregiver who is already a Person (#1 story 106)', () => {
  it('links the registered Person, whose name is never retyped', async () => {
    const wife = await register('นางทดสอบ ภรรยาติดบ้าน', UNIT_A, '17');
    const husband = await register('นายทดสอบ สามีผู้ดูแล', UNIT_A, '17');

    const response = await post(wife, 'caregivers', { who: { person: husband }, role: 'spouse' });

    expect(response.status).toBe(201);
    expect((await personPage(wife)).caregivers).toEqual([
      expect.objectContaining({ name: 'นายทดสอบ สามีผู้ดูแล', linked: true, role: 'spouse' }),
    ]);
  });

  it('offers the registered people in reach who live at the same Dwelling, to link without retyping', async () => {
    const grandmother = await register('นางทดสอบ ย่าอยู่บ้านเดียวกัน', UNIT_A, '20');
    await registerWith('นายทดสอบ หลานอยู่บ้านเดียวกัน', grandmother);

    const { coResidents } = await personPage(grandmother);

    expect(coResidents).toEqual([
      { handle: expect.any(String), fullName: 'นายทดสอบ หลานอยู่บ้านเดียวกัน' },
    ]);
    expect(
      (
        await post(grandmother, 'caregivers', {
          who: { person: coResidents[0]!.handle },
          role: 'other_relative',
        })
      ).status,
    ).toBe(201);
  });

  it("refuses to link another unit's Person, answering them as none, or the Person themselves", async () => {
    const handle = await register('นางทดสอบ เชื่อมข้ามหน่วย');
    const elsewhere = await register('นายทดสอบ หน่วยบี', UNIT_B);

    expect(
      await refusalOf(
        await post(handle, 'caregivers', { who: { person: elsewhere }, role: 'child' }),
      ),
    ).toMatchObject({ status: 422, error: { code: 'LINKED_PERSON_NOT_FOUND' } });
    expect(
      await refusalOf(await post(handle, 'caregivers', { who: { person: handle }, role: 'child' })),
    ).toMatchObject({ status: 422, error: { code: 'LINKED_PERSON_NOT_FOUND' } });
    expect((await personPage(handle)).caregiver).toEqual({ state: 'not_recorded' });
  });

  it('refuses to link a Person who is already a Caregiver in effect', async () => {
    const mother = await register('นางทดสอบ แม่', UNIT_A, '18');
    const daughter = await register('นางสาวทดสอบ ลูกสาว', UNIT_A, '18');
    await post(mother, 'caregivers', { who: { person: daughter }, role: 'child' });

    const response = await post(mother, 'caregivers', { who: { person: daughter }, role: 'child' });

    expect(await refusalOf(response)).toMatchObject({
      status: 409,
      error: { code: 'ALREADY_IN_CARE_NETWORK' },
    });
    expect((await personPage(mother)).caregivers).toHaveLength(1);
  });
});

describe('Health Volunteers (#1 story 106)', () => {
  it('adds and ends a Health Volunteer with history, who is never counted as a Caregiver', async () => {
    const handle = await register('นางทดสอบ มี อสม.');

    const added = await post(handle, 'health-volunteers', {
      name: 'นางสมมุติ อสม.หมู่หนึ่ง',
      effectiveDate: '2026-12-02',
    });

    expect(added.status).toBe(201);
    let page = await personPage(handle);
    expect(page.healthVolunteers).toEqual([
      expect.objectContaining({ name: 'นางสมมุติ อสม.หมู่หนึ่ง', linked: false, from: '2026-12-02' }),
    ]);
    expect(page.caregiver).toEqual({ state: 'not_recorded' });

    const ended = await post(handle, `health-volunteers/${page.healthVolunteers[0]!.handle}/end`, {
      effectiveDate: '2026-12-15',
    });

    expect(ended.status).toBe(200);
    page = await personPage(handle);
    expect(page.healthVolunteers).toEqual([]);
    expect(page.careNetworkHistory).toMatchObject([
      {
        kind: 'health_volunteer',
        name: 'นางสมมุติ อสม.หมู่หนึ่ง',
        from: '2026-12-02',
        to: '2026-12-15',
      },
    ]);
  });
});

describe('Medical Device Dependency (#1 story 108)', () => {
  it('adds a device from the declared list, and the person page no longer asks for it', async () => {
    const handle = await register('นางทดสอบ ใช้ออกซิเจน');
    expect((await personPage(handle)).devices).toEqual({ state: 'not_recorded' });
    expect((await personPage(handle)).toComplete).toContain('medical_device_dependency');

    const response = await post(handle, 'devices', {
      device: 'oxygen_concentrator',
      effectiveDate: '2026-11-30',
    });

    expect(response.status).toBe(201);
    const page = await personPage(handle);
    expect(page.devices).toEqual({
      state: 'recorded',
      entries: [
        expect.objectContaining({
          device: 'oxygen_concentrator',
          from: '2026-11-30',
          recorded: { at: new Date(NOW).toISOString(), by: 'เจ้าหน้าที่ cn-unit-a' },
        }),
      ],
    });
    expect(page.toComplete).not.toContain('medical_device_dependency');
  });

  it('records No Device as a fact distinct from not recorded, refused while a device is in effect', async () => {
    const without = await register('นายทดสอบ ไม่ใช้อุปกรณ์');
    const withOne = await register('นางทดสอบ ใช้ที่นอนลม');
    await post(withOne, 'devices', { device: 'air_mattress' });

    expect((await post(without, 'no-device', { effectiveDate: '2026-12-13' })).status).toBe(201);
    expect(await refusalOf(await post(withOne, 'no-device'))).toMatchObject({
      status: 409,
      error: { code: 'DEVICE_IN_EFFECT' },
    });

    const page = await personPage(without);
    expect(page.devices).toEqual({
      state: 'none',
      since: '2026-12-13',
      recorded: { at: new Date(NOW).toISOString(), by: 'เจ้าหน้าที่ cn-unit-a' },
    });
    expect(page.toComplete).not.toContain('medical_device_dependency');
    expect((await personPage(withOne)).devices.state).toBe('recorded');
  });

  it('ends a device with history, and after No Device was withdrawn by it, the Person is not recorded again', async () => {
    const handle = await register('นางทดสอบ เลิกใช้เครื่องดูดเสมหะ');
    await post(handle, 'no-device', { effectiveDate: '2026-11-01' });
    await post(handle, 'devices', { device: 'suction_machine', effectiveDate: '2026-11-20' });
    const [entry] = (await personPage(handle)).devices.entries!;

    const response = await post(handle, `devices/${entry!.handle}/end`, {
      effectiveDate: '2026-12-14',
    });

    expect(response.status).toBe(200);
    const page = await personPage(handle);
    expect(page.devices).toEqual({ state: 'not_recorded' });
    expect(page.deviceHistory).toMatchObject([
      { device: 'suction_machine', from: '2026-11-20', to: '2026-12-14' },
    ]);
    expect(page.toComplete).toContain('medical_device_dependency');
  });

  it('refuses a device already in effect, and one outside the declared list', async () => {
    const handle = await register('นางทดสอบ ใช้ถังออกซิเจน');
    await post(handle, 'devices', { device: 'oxygen_cylinder' });

    expect(
      await refusalOf(await post(handle, 'devices', { device: 'oxygen_cylinder' })),
    ).toMatchObject({ status: 409, error: { code: 'DEVICE_IN_EFFECT' } });
    expect(
      await refusalOf(await post(handle, 'devices', { device: 'oxygen_tank_xl' })),
    ).toMatchObject({ status: 400, error: { code: 'VALIDATION_ERROR' } });
    expect((await personPage(handle)).devices.entries).toHaveLength(1);
  });
});

describe('contact numbers (#1 story 109)', () => {
  it('records a number for the Person and one for a Caregiver, kept as digits, each shown with whose it is', async () => {
    const handle = await register('นางทดสอบ มีเบอร์โทร');
    await post(handle, 'caregivers', { who: { name: 'นายสมมุติ ลูกชาย' }, role: 'child' });
    const [caregiver] = (await personPage(handle)).caregivers;

    const own = await post(handle, 'contact-numbers', {
      owner: { kind: 'person' },
      number: '081-000-0016',
    });
    const theirs = await post(handle, 'contact-numbers', {
      owner: { kind: 'member', handle: caregiver!.handle },
      number: '02 000 0016',
    });

    expect([own.status, theirs.status]).toEqual([201, 201]);
    const page = await personPage(handle);
    expect(page.contactNumbers).toEqual([
      expect.objectContaining({
        number: '0810000016',
        recorded: { at: new Date(NOW).toISOString(), by: 'เจ้าหน้าที่ cn-unit-a' },
      }),
    ]);
    expect(page.caregivers[0]!.contactNumbers).toEqual([
      expect.objectContaining({ number: '020000016' }),
    ]);
  });

  it('ends a number no longer in use', async () => {
    const handle = await register('นายทดสอบ เปลี่ยนเบอร์');
    await post(handle, 'contact-numbers', { owner: { kind: 'person' }, number: '0890000016' });
    const [number] = (await personPage(handle)).contactNumbers!;

    const response = await post(handle, `contact-numbers/${number!.handle}/end`);

    expect(response.status).toBe(200);
    expect((await personPage(handle)).contactNumbers).toEqual([]);
  });

  // Characterization: the holder rule and the format came with adding a number.
  it("keeps a linked Caregiver's number as their own Person's, and refuses what is not a Thai number", async () => {
    const wife = await register('นางทดสอบ ภรรยามีเบอร์', UNIT_A, '19');
    const husband = await register('นายทดสอบ สามีมีเบอร์', UNIT_A, '19');
    await post(wife, 'caregivers', { who: { person: husband }, role: 'spouse' });
    const [caregiver] = (await personPage(wife)).caregivers;

    expect(
      (
        await post(wife, 'contact-numbers', {
          owner: { kind: 'member', handle: caregiver!.handle },
          number: '0860000019',
        })
      ).status,
    ).toBe(201);
    expect(
      await refusalOf(
        await post(wife, 'contact-numbers', { owner: { kind: 'person' }, number: '12345' }),
      ),
    ).toMatchObject({ status: 400, error: { code: 'VALIDATION_ERROR' } });

    expect((await personPage(wife)).caregivers[0]!.contactNumbers).toEqual([
      expect.objectContaining({ number: '0860000019' }),
    ]);
    expect((await personPage(husband)).contactNumbers).toEqual([
      expect.objectContaining({ number: '0860000019' }),
    ]);
    expect((await personPage(wife)).contactNumbers).toEqual([]);
  });
});

describe('history never says nobody and someone over the same days (#1 stories 107, 108, 111)', () => {
  it('refuses No Caregiver or No Device dated before the last one ended', async () => {
    const handle = await register('นางทดสอบ ไม่มีผู้ดูแลย้อนหลัง');
    await post(handle, 'caregivers', {
      who: { name: 'นายสมมุติ เคยดูแล' },
      role: 'child',
      effectiveDate: '2026-12-01',
    });
    await post(handle, 'devices', { device: 'air_mattress', effectiveDate: '2026-12-01' });
    const page = await personPage(handle);
    await post(handle, `caregivers/${page.caregivers[0]!.handle}/end`, {
      effectiveDate: '2026-12-10',
    });
    await post(handle, `devices/${page.devices.entries![0]!.handle}/end`, {
      effectiveDate: '2026-12-10',
    });

    for (const path of ['no-caregiver', 'no-device']) {
      expect(
        await refusalOf(await post(handle, path, { effectiveDate: '2026-12-09' })),
      ).toMatchObject({ status: 422, error: { code: 'BEFORE_LAST_END' } });
      expect((await post(handle, path, { effectiveDate: '2026-12-10' })).status).toBe(201);
    }
  });

  it('refuses a Caregiver or a device dated before No Caregiver or No Device began', async () => {
    const handle = await register('นางทดสอบ ผู้ดูแลก่อนไม่มี');
    await post(handle, 'no-caregiver', { effectiveDate: '2026-12-10' });
    await post(handle, 'no-device', { effectiveDate: '2026-12-10' });

    expect(
      await refusalOf(
        await post(handle, 'caregivers', {
          who: { name: 'นายสมมุติ ย้อนหลัง' },
          role: 'child',
          effectiveDate: '2026-12-09',
        }),
      ),
    ).toMatchObject({ status: 422, error: { code: 'BEFORE_NONE_RECORDED' } });
    expect(
      await refusalOf(
        await post(handle, 'devices', { device: 'air_mattress', effectiveDate: '2026-12-09' }),
      ),
    ).toMatchObject({ status: 422, error: { code: 'BEFORE_NONE_RECORDED' } });
    const page = await personPage(handle);
    expect([page.caregiver.state, page.devices.state]).toEqual(['no_caregiver', 'none']);
  });

  it('refuses a Primary Caregiver dated before the Caregiver began', async () => {
    const handle = await register('นางทดสอบ หลักก่อนเริ่ม');
    await post(handle, 'caregivers', {
      who: { name: 'นายสมมุติ เริ่มทีหลัง' },
      role: 'child',
      effectiveDate: '2026-12-10',
    });
    const [caregiver] = (await personPage(handle)).caregivers;

    expect(
      await refusalOf(
        await post(handle, `caregivers/${caregiver!.handle}/primary`, {
          effectiveDate: '2026-12-09',
        }),
      ),
    ).toMatchObject({ status: 422, error: { code: 'BEFORE_START' } });
    expect((await personPage(handle)).caregivers[0]!.primary).toBe(false);
  });
});

describe('a contact number carries its Effective Time (#1 story 111)', () => {
  it('adds and ends a number from the day stated, never after today nor before it began', async () => {
    const handle = await register('นางทดสอบ เบอร์ย้อนหลัง');
    expect(
      await refusalOf(
        await post(handle, 'contact-numbers', {
          owner: { kind: 'person' },
          number: '0810000017',
          effectiveDate: '2026-12-16',
        }),
      ),
    ).toMatchObject({ status: 422, error: { code: 'FUTURE_DATE' } });
    await post(handle, 'contact-numbers', {
      owner: { kind: 'person' },
      number: '0810000017',
      effectiveDate: '2026-12-10',
    });
    const [number] = (await personPage(handle)).contactNumbers!;
    expect(number!.from).toBe('2026-12-10');

    expect(
      await refusalOf(
        await post(handle, `contact-numbers/${number!.handle}/end`, {
          effectiveDate: '2026-12-09',
        }),
      ),
    ).toMatchObject({ status: 422, error: { code: 'BEFORE_START' } });
    expect(
      (await post(handle, `contact-numbers/${number!.handle}/end`, { effectiveDate: '2026-12-12' }))
        .status,
    ).toBe(200);
    expect((await personPage(handle)).contactNumbers).toEqual([]);
  });
});

describe('Care Network work reaches only Persons in scope (ADR-0009)', () => {
  it("shows a linked Caregiver's own numbers only to whoever may reach that Person", async () => {
    const mother = await register('นางทดสอบ แม่หน่วยเอ', DHO, '41', UNIT_A_ID);
    const son = await register('นายทดสอบ ลูกหน่วยบี', DHO, '42', UNIT_B_ID);
    await post(mother, 'caregivers', { who: { person: son }, role: 'child' }, DHO);
    await post(son, 'contact-numbers', { owner: { kind: 'person' }, number: '0870000016' }, DHO);
    expect((await personPage(mother, DHO)).caregivers[0]!.contactNumbers).toEqual([
      expect.objectContaining({ number: '0870000016' }),
    ]);

    const list = (await (await read(`${REGISTRY}/people`, UNIT_A)).json()) as {
      people: { handle: string; fullName: string }[];
    };
    const mine = list.people.find((p) => p.fullName === 'นางทดสอบ แม่หน่วยเอ')!.handle;

    const [caregiver] = (await personPage(mine)).caregivers;
    expect(caregiver).toMatchObject({ linked: true, contactNumbers: [] });
  });

  it('offers no co-resident who is already a Caregiver in effect', async () => {
    const grandmother = await register('นางทดสอบ ย่าเลือกซ้ำ', UNIT_A, '43');
    const grandson = await registerWith('นายทดสอบ หลานเลือกซ้ำ', grandmother);
    expect((await personPage(grandmother)).coResidents).toHaveLength(1);

    await post(grandmother, 'caregivers', { who: { person: grandson }, role: 'other_relative' });

    expect((await personPage(grandmother)).coResidents).toEqual([]);
  });

  // Characterization: every operation resolves the Person through the caller's scope.
  it("answers another unit's Person as none, recording nothing", async () => {
    const handle = await register('นางทดสอบ หน่วยอื่นแก้ไขไม่ได้');

    for (const [path, body] of [
      ['caregivers', { who: { name: 'นายสมมุติ ข้ามหน่วย' }, role: 'child' }],
      ['no-caregiver', {}],
      ['health-volunteers', { name: 'นางสมมุติ อสม.ข้ามหน่วย' }],
      ['devices', { device: 'air_mattress' }],
      ['no-device', {}],
      ['contact-numbers', { owner: { kind: 'person' }, number: '0810000099' }],
    ] as const) {
      expect(await refusalOf(await post(handle, path, body, UNIT_B))).toMatchObject({
        status: 404,
        error: { code: 'PERSON_NOT_FOUND' },
      });
    }
    const page = await personPage(handle);
    expect([page.caregiver.state, page.devices.state, page.contactNumbers]).toEqual([
      'not_recorded',
      'not_recorded',
      [],
    ]);
  });

  // Characterization: the District Health Office reaches every Person in the Geographic Scope.
  it('lets District Health Office Staff keep the Care Network of any Person', async () => {
    const handle = await register('นางทดสอบ สสอ.บันทึก', DHO);

    expect((await post(handle, 'no-caregiver', {}, DHO)).status).toBe(201);
    expect((await personPage(handle, DHO)).caregiver.state).toBe('no_caregiver');
  });
});

interface Entry {
  action: string;
  outcome: string;
  targetReference: string | null;
  reason: string | null;
}

async function auditEntries(action: string): Promise<Entry[]> {
  const response = await send(`${BASE}/api/audit/search`, AUDITOR, {
    filters: { moduleId: 'registry', action },
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as { entries: Entry[] }).entries;
}

/** Registers a Person and finds their Person ID through the Audit Log, as an auditor would. */
async function registerWithId(fullName: string) {
  const before = new Set((await auditEntries('person.register')).map((e) => e.targetReference));
  const handle = await register(fullName);
  const personId = (await auditEntries('person.register'))
    .map((entry) => entry.targetReference)
    .find((reference) => !before.has(reference));
  return { handle, personId: personId! };
}

const EVENTS = [
  'registry.care-network-changed',
  'registry.medical-device-dependency-changed',
  'registry.contact-numbers-changed',
];

/** A test-only Module that notes every #16 event it hears of (OI-40). */
const listener: BackendModuleManifest = {
  ...exampleModule,
  moduleId: moduleIdSchema.parse('cn-listener'),
  ownedTables: { prefix: 'cn_listener_', tables: ['cn_listener_heard'] },
  permissions: { namespace: 'cn-listener', actions: [] },
  routes: new Hono<AppEnv>().get('/heard', async (c) => {
    const { results } = await c.env.DB.prepare(
      'SELECT heard FROM cn_listener_heard ORDER BY rowid',
    ).all<{ heard: string }>();
    return c.json({ heard: results.map((row) => row.heard) });
  }),
  eventSubscriptions: EVENTS.map((eventType) => ({
    eventType,
    handle: async (event) => [
      {
        sql: 'INSERT INTO cn_listener_heard (heard) VALUES (?)',
        binds: [
          `${event.eventType} ${event.aggregateId} v${event.aggregateVersion} ${JSON.stringify(event.payload)}`,
        ],
      },
    ],
  })),
};

const withListener: AppDependencies = {
  ...at(NOW),
  modules: [...MODULES, listener],
  moduleStatuses: recordedStatuses(
    [...MODULES, listener],
    [
      ['registry', 'activated'],
      ['cn-listener', 'activated'],
    ],
  ),
};

/** What the listener heard once every event so far is delivered: a run delivers at most 50. */
async function heard(): Promise<string[]> {
  for (let run = 0; run < 10; run += 1) {
    await createScheduledHandler(withListener)(
      createScheduledController(),
      env,
      createExecutionContext(),
    );
  }
  const response = await createApp(withListener).request(
    `${BASE}/api/modules/cn-listener/heard`,
    { headers: ADMIN },
    env,
  );
  return ((await response.json()) as { heard: string[] }).heard;
}

describe('each change is audited and announced, and never carries a number or a device (ADR-0013, ADR-0029)', () => {
  beforeAll(async () => {
    await env.DB.prepare('CREATE TABLE cn_listener_heard (heard TEXT PRIMARY KEY)').run();
  });

  // Characterization: commitChange writes the change, its audit entry and its event together.
  it('records each operation by Person ID and tells subscribing Modules only that something changed', async () => {
    const { handle, personId } = await registerWithId('นางทดสอบ ประกาศเครือข่าย');

    await post(handle, 'caregivers', { who: { name: 'นายสมมุติ ประกาศ' }, role: 'child' });
    await post(handle, 'devices', { device: 'home_ventilator' });
    await post(handle, 'contact-numbers', { owner: { kind: 'person' }, number: '0810000020' });

    for (const action of ['care-network.add-caregiver', 'device.add', 'contact-number.add']) {
      expect(await auditEntries(action)).toContainEqual(
        expect.objectContaining({ outcome: 'granted', targetReference: personId }),
      );
    }
    const announced = (await heard()).filter((line) => line.includes(personId));
    expect(announced.sort()).toEqual([
      `registry.care-network-changed ${personId} v1 {}`,
      `registry.contact-numbers-changed ${personId} v1 {}`,
      `registry.medical-device-dependency-changed ${personId} v1 {}`,
    ]);
  });
});

describe('Care Network work is saved whole or not at all (BEH-047, BEH-048)', () => {
  const broken: AppDependencies = {
    ...at(NOW),
    auditSink: {
      statementFor: (db: D1Database) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
    },
  };

  // Characterization: commitChange fails closed when the Audit Log cannot be written.
  it('records nothing when the change cannot be audited', async () => {
    const handle = await register('นางทดสอบ บันทึกไม่สำเร็จ');

    const responses = [
      await send(
        `${REGISTRY}/people/${handle}/caregivers`,
        UNIT_A,
        { who: { name: 'นายสมมุติ ไม่สำเร็จ' }, role: 'child' },
        broken,
      ),
      await send(`${REGISTRY}/people/${handle}/no-device`, UNIT_A, {}, broken),
      await send(
        `${REGISTRY}/people/${handle}/contact-numbers`,
        UNIT_A,
        { owner: { kind: 'person' }, number: '0810000021' },
        broken,
      ),
    ];

    expect(responses.map((response) => response.status)).toEqual([503, 503, 503]);
    const page = await personPage(handle);
    expect([page.caregiver.state, page.devices.state, page.contactNumbers]).toEqual([
      'not_recorded',
      'not_recorded',
      [],
    ]);
  });
});
