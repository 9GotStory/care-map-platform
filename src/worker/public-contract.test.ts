import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp, type AppDependencies } from './app';
import { registryModule } from './modules/registry/manifest';
import { exampleModule } from './test/example-module';
import { moveToServiceUnit, seedAccount } from './test/accounts';
import { activateModule } from './test/modules';
import { named, recordMembership, recordStatus, registeringAnyway } from './test/registry';
import { MODULES } from './modules';

/**
 * The registry's Public Contract for Feature Modules (#24), exercised by the
 * test-only example Module through the Worker HTTP API against Local D1.
 * Synthetic Data only (ADR-0018): every name and code is made up.
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const EXAMPLE = `${BASE}/api/modules/example`;
const NOW = Date.parse('2026-12-14T03:00:00.000Z');

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000024a1';
const UNIT_A_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000024a2';
const UNIT_B_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000024a3';
const DHO_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000024a4';
const AUDITOR_ID = '0b9f6a2e-0000-4000-8000-0000000024a5';
const MOVING_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000024a6';
const LEAVING_STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000024a7';

const as = (subject: string) => ({ 'X-Test-Identity': `test|${subject}`, 'X-Test-Session': 's1' });
const ADMIN = as('contract-admin');
const UNIT_A = as('contract-unit-a');
const UNIT_B = as('contract-unit-b');
const DHO = as('contract-dho');
const AUDITOR = as('contract-auditor');
const MOVING = as('contract-moving');
const LEAVING = as('contract-leaving');

const UNIT_A_ID = 'SU-T24-A';
const UNIT_B_ID = 'SU-T24-B';
const SUBDISTRICT = '990124';
const VILLAGE = '99012401';

const dependencies: AppDependencies = {
  now: () => NOW,
  modules: [...MODULES, exampleModule],
};

function send(method: 'POST' | 'PUT', url: string, headers: Record<string, string>, body: unknown) {
  return createApp(dependencies).request(
    url,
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

const read = (url: string, headers: Record<string, string>) =>
  createApp(dependencies).request(url, { headers }, env);

/** Registers the minimum for a Person (#12) and returns the registering unit's handle. */
async function register(
  headers: Record<string, string>,
  fullName: string,
  responsibleUnit?: unknown,
  location?: unknown,
) {
  const response = await registeringAnyway(
    (body) => send('POST', `${REGISTRY}/people`, headers, body),
    {
      ...named(fullName),
      sex: 'female',
      dateOfBirth: { precision: 'year', year: 1950 },
      dwelling: { houseNumber: '24/1', villageCode: VILLAGE, ...(location ? { location } : {}) },
      nationalId: { answer: 'reason', reason: 'no_card' },
      adl: { totalScore: 3, carriedOutOn: '2026-12-13' },
      ...(responsibleUnit ? { responsibleUnit } : {}),
    },
  );
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

/** The name of the Person a handle stands for, read on the registry's own person page. */
async function nameOf(handle: string, headers: Record<string, string>) {
  const response = await read(`${REGISTRY}/people/${handle}`, headers);
  expect(response.status).toBe(200);
  return ((await response.json()) as { person: { fullName: string } }).person.fullName;
}

/** The Persons the example Module finds in a village through the registry's Public Contract. */
async function peopleInVillage(headers: Record<string, string>, page = 1, size = 50) {
  const response = await read(
    `${EXAMPLE}/people?village=${VILLAGE}&page=${page}&size=${size}`,
    headers,
  );
  expect(response.status).toBe(200);
  return (await response.json()) as { people: { handle: string }[]; hasMore: boolean };
}

beforeAll(async () => {
  await seedAccount(env.DB, {
    userId: ADMIN_ID,
    displayName: 'ผู้ดูแลระบบ สัญญา',
    status: 'approved',
    issuer: 'test',
    subject: 'contract-admin',
    roles: [{ role: 'system_administrator' }],
  });
  await seedAccount(env.DB, {
    userId: AUDITOR_ID,
    displayName: 'ผู้ตรวจสอบ สัญญา',
    status: 'approved',
    issuer: 'test',
    subject: 'contract-auditor',
    permissionSets: ['audit_viewer'],
  });
  for (const [userId, subject, unit] of [
    [UNIT_A_STAFF_ID, 'contract-unit-a', UNIT_A_ID],
    [UNIT_B_STAFF_ID, 'contract-unit-b', UNIT_B_ID],
    [MOVING_STAFF_ID, 'contract-moving', UNIT_A_ID],
    [LEAVING_STAFF_ID, 'contract-leaving', UNIT_A_ID],
  ] as const) {
    await seedAccount(env.DB, {
      userId,
      displayName: `เจ้าหน้าที่ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [{ role: 'service_unit_staff', serviceUnitId: unit }],
    });
  }
  await seedAccount(env.DB, {
    userId: DHO_STAFF_ID,
    displayName: 'เจ้าหน้าที่ สสอ. สัญญา',
    status: 'approved',
    issuer: 'test',
    subject: 'contract-dho',
    roles: [{ role: 'district_health_office_staff' }],
  });
  for (const manifest of [registryModule, exampleModule]) {
    await activateModule(
      env.DB,
      manifest.moduleId,
      manifest.processingDeclaration.version,
      ADMIN_ID,
    );
  }
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ตำบลสัญญา' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านสัญญา' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_A_ID, name: 'รพ.สต.สัญญาเอ', kind: 'health_promoting_hospital' },
    ],
    [
      '/service-units',
      { serviceUnitId: UNIT_B_ID, name: 'สสช.สัญญาบี', kind: 'community_health_station' },
    ],
  ] as const) {
    expect((await send('POST', `${REGISTRY}/master-data${path}`, ADMIN, body)).status).toBe(201);
  }
});

describe('Persons by area through the Public Contract (#24)', () => {
  it("gives a Feature Module only the Persons in its caller's Organization Scope (BEH-002)", async () => {
    await register(UNIT_A, 'นางสมมติ สัญญาเอ');
    await register(UNIT_B, 'นายสมมติ สัญญาบี');

    const { people } = await peopleInVillage(UNIT_A);

    expect(people).toHaveLength(1);
    expect(await nameOf(people[0]?.handle ?? '', UNIT_A)).toBe('นางสมมติ สัญญาเอ');
  });
});

/** What one batched query of the Public Contract answers, keyed by handle, for the Persons found. */
async function batch(query: string, headers: Record<string, string>, handles: string[]) {
  const response = await read(
    `${EXAMPLE}/people/batch/${query}?handles=${handles.join(',')}`,
    headers,
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { results: Record<string, unknown>[] }).results;
}

interface PersonState {
  handle: string;
  found: boolean;
  registrationStatus?: string;
  vitalStatus?: string;
}

/** Whether each Person exists for the caller, and in what state, through the Public Contract. */
async function personStates(headers: Record<string, string>, handles: string[]) {
  const found = new Map(
    (await batch('states', headers, handles)).map((state) => [state.handle, state]),
  );
  return handles.map((handle): PersonState => {
    const state = found.get(handle);
    return state
      ? {
          handle,
          found: true,
          registrationStatus: state.registrationStatus as string,
          vitalStatus: state.vitalStatus as string,
        }
      : { handle, found: false };
  });
}

describe('Person exists and is in an allowed state, through the Public Contract (#24)', () => {
  it('answers a batch with the Registration Status and Vital Status of each Person in scope', async () => {
    const first = await register(UNIT_A, 'นางสมมติ สถานะหนึ่ง');
    const second = await register(UNIT_A, 'นายสมมติ สถานะสอง');

    expect(await personStates(UNIT_A, [first, second])).toEqual([
      { handle: first, found: true, registrationStatus: 'active', vitalStatus: 'alive' },
      { handle: second, found: true, registrationStatus: 'active', vitalStatus: 'alive' },
    ]);
  });

  it('answers a Person outside the scope as not found, as it does one who never existed', async () => {
    const kept = await register(MOVING, 'นางสมมติ ย้ายหน่วยสัญญา');
    await moveToServiceUnit(env.DB, MOVING_STAFF_ID, UNIT_B_ID);

    expect(await personStates(MOVING, [kept])).toEqual([{ handle: kept, found: false }]);
  });
});

describe('what a Feature Module reads of a Person through the Public Contract (#24)', () => {
  // Product Owner, 2026-12-14: what the registry already holds; devices joined with #16.
  it('gives a Person summary: the name, age, village, Dependency Level, devices and both statuses', async () => {
    const handle = await register(UNIT_A, 'นางสมมติ สรุปหนึ่ง');

    expect(await batch('summaries', UNIT_A, [handle])).toEqual([
      {
        handle,
        fullName: 'นางสมมติ สรุปหนึ่ง',
        // Born in 1950, as of 2026-12-14: a year of birth gives an approximate age.
        age: { years: 76, basis: 'year' },
        village: { code: VILLAGE, villageNumber: 1, name: 'บ้านสัญญา' },
        // ADL total score 3 under the provisional criteria, never shown as settled (OI-24).
        adl: { state: 'assessed', level: 'bed_bound', provisional: true },
        // Nothing recorded yet is never passed off as no device (#16).
        medicalDeviceDependency: { state: 'not_recorded' },
        registrationStatus: 'active',
        vitalStatus: 'alive',
      },
    ]);
  });

  it('gives the devices in effect, or No Device, each told apart from not recorded (#16)', async () => {
    const relying = await register(UNIT_A, 'นางสมมติ สรุปใช้อุปกรณ์');
    const none = await register(UNIT_A, 'นายสมมติ สรุปไม่ใช้อุปกรณ์');
    for (const device of ['oxygen_concentrator', 'air_mattress']) {
      const added = await send('POST', `${REGISTRY}/people/${relying}/devices`, UNIT_A, { device });
      expect(added.status).toBe(201);
    }
    expect((await send('POST', `${REGISTRY}/people/${none}/no-device`, UNIT_A, {})).status).toBe(
      201,
    );

    const unasked = await register(UNIT_A, 'นางสมมติ สรุปยังไม่ถามอุปกรณ์');
    // The same fact on its own, for a Module that needs no more of the Person (ADR-0010).
    expect(await batch('device-dependencies', UNIT_A, [relying, none, unasked])).toEqual([
      {
        handle: relying,
        medicalDeviceDependency: {
          state: 'recorded',
          devices: ['oxygen_concentrator', 'air_mattress'],
        },
      },
      { handle: none, medicalDeviceDependency: { state: 'none' } },
      { handle: unasked, medicalDeviceDependency: { state: 'not_recorded' } },
    ]);

    expect(await batch('summaries', UNIT_A, [relying, none])).toEqual([
      expect.objectContaining({
        handle: relying,
        medicalDeviceDependency: {
          state: 'recorded',
          devices: ['oxygen_concentrator', 'air_mattress'],
        },
      }),
      expect.objectContaining({ handle: none, medicalDeviceDependency: { state: 'none' } }),
    ]);
  });

  it('gives each device entry with its reference, ended ones included, for a Module to cite (#44)', async () => {
    const relying = await register(UNIT_A, 'นางสมมติ อ้างอุปกรณ์');
    const unasked = await register(UNIT_A, 'นางสมมติ อ้างยังไม่ถามอุปกรณ์');
    for (const [device, effectiveDate] of [
      ['oxygen_cylinder', '2026-12-01'],
      ['air_mattress', '2026-12-03'],
    ]) {
      const added = await send('POST', `${REGISTRY}/people/${relying}/devices`, UNIT_A, {
        device,
        effectiveDate,
      });
      expect(added.status).toBe(201);
    }
    const page = await read(`${REGISTRY}/people/${relying}`, UNIT_A);
    const { person } = (await page.json()) as {
      person: { devices: { entries: { handle: string; device: string }[] } };
    };
    const cylinder = person.devices.entries.find(({ device }) => device === 'oxygen_cylinder');
    const ended = await send(
      'POST',
      `${REGISTRY}/people/${relying}/devices/${cylinder?.handle ?? ''}/end`,
      UNIT_A,
      { effectiveDate: '2026-12-10' },
    );
    expect(ended.status).toBe(200);

    const answered = await batch('device-entries', UNIT_A, [relying, unasked]);

    const entryId = expect.any(String) as string;
    expect(answered).toEqual([
      {
        handle: relying,
        entries: [
          {
            entryId,
            device: 'oxygen_cylinder',
            since: '2026-11-30T17:00:00.000Z',
            until: '2026-12-09T17:00:00.000Z',
          },
          { entryId, device: 'air_mattress', since: '2026-12-02T17:00:00.000Z', until: null },
        ],
      },
      { handle: unasked, entries: [] },
    ]);
  });

  it('says Not Assessed, never a level, once the only assessment that counted is recorded in error (#15)', async () => {
    const handle = await register(UNIT_A, 'นางสมมติ สรุปไม่ได้ประเมิน');
    const page = await read(`${REGISTRY}/people/${handle}`, UNIT_A);
    const { adlHistory } = ((await page.json()) as { person: { adlHistory: { handle: string }[] } })
      .person;
    const marked = await send(
      'POST',
      `${REGISTRY}/people/${handle}/adl-assessments/${adlHistory[0]!.handle}/error`,
      UNIT_A,
      { reason: 'บันทึกผิดคน' },
    );
    expect(marked.status).toBe(200);

    expect(await batch('summaries', UNIT_A, [handle])).toEqual([
      expect.objectContaining({ handle, adl: { state: 'not_assessed' } }),
    ]);
  });

  it("gives Care Network contact: the Person's numbers and the Primary Caregiver's, or No Caregiver (#16)", async () => {
    const cared = await register(UNIT_A, 'นางสมมติ ติดต่อผู้ดูแล');
    const alone = await register(UNIT_A, 'นายสมมติ ติดต่อไม่มีผู้ดูแล');
    const people = `${REGISTRY}/people`;
    expect(
      (
        await send('POST', `${people}/${cared}/caregivers`, UNIT_A, {
          who: { name: 'นางสาวสมมติ ลูกสาวติดต่อ' },
          role: 'child',
          primary: true,
        })
      ).status,
    ).toBe(201);
    const page = await read(`${people}/${cared}`, UNIT_A);
    const { caregivers } = ((await page.json()) as { person: { caregivers: { handle: string }[] } })
      .person;
    for (const body of [
      { owner: { kind: 'person' }, number: '0810000024' },
      { owner: { kind: 'member', handle: caregivers[0]!.handle }, number: '0820000024' },
    ]) {
      expect((await send('POST', `${people}/${cared}/contact-numbers`, UNIT_A, body)).status).toBe(
        201,
      );
    }
    expect((await send('POST', `${people}/${alone}/no-caregiver`, UNIT_A, {})).status).toBe(201);

    expect(await batch('care-network-contact', UNIT_A, [cared, alone])).toEqual([
      {
        handle: cared,
        contactNumbers: ['0810000024'],
        caregiver: { state: 'recorded' },
        primaryCaregiver: {
          name: 'นางสาวสมมติ ลูกสาวติดต่อ',
          role: 'child',
          contactNumbers: ['0820000024'],
        },
      },
      {
        handle: alone,
        contactNumbers: [],
        caregiver: { state: 'no_caregiver' },
        primaryCaregiver: null,
      },
    ]);
  });

  it("gives a linked Primary Caregiver's own numbers only to a caller who may reach that Person (#16)", async () => {
    const people = `${REGISTRY}/people`;
    const mother = await register(DHO, 'นางสมมติ แม่ติดต่อข้ามหน่วย', {
      kind: 'unit',
      serviceUnitId: UNIT_A_ID,
    });
    const son = await register(DHO, 'นายสมมติ ลูกติดต่อข้ามหน่วย', {
      kind: 'unit',
      serviceUnitId: UNIT_B_ID,
    });
    expect(
      (
        await send('POST', `${people}/${mother}/caregivers`, DHO, {
          who: { person: son },
          role: 'child',
          primary: true,
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await send('POST', `${people}/${son}/contact-numbers`, DHO, {
          owner: { kind: 'person' },
          number: '0870000024',
        })
      ).status,
    ).toBe(201);
    const list = (await (await read(people, UNIT_A)).json()) as {
      people: { handle: string; fullName: string }[];
    };
    const mine = list.people.find((p) => p.fullName === 'นางสมมติ แม่ติดต่อข้ามหน่วย')!.handle;

    expect(await batch('care-network-contact', UNIT_A, [mine])).toEqual([
      expect.objectContaining({
        primaryCaregiver: {
          name: 'นายสมมติ ลูกติดต่อข้ามหน่วย',
          role: 'child',
          contactNumbers: [],
        },
      }),
    ]);
  });

  it('gives the Dwelling of the Primary Residence: its address, village, and location state', async () => {
    const handle = await register(UNIT_A, 'นางสมมติ หลังคาเรือน');

    expect(await batch('dwellings', UNIT_A, [handle])).toEqual([
      {
        handle,
        dwellingId: expect.any(String),
        houseNumber: '24/1',
        villageCode: VILLAGE,
        villageNumber: 1,
        villageName: 'บ้านสัญญา',
        subdistrictCode: SUBDISTRICT,
        subdistrictName: 'ตำบลสัญญา',
        locationState: 'none',
      },
    ]);
  });

  it('gives the Primary Responsible Unit, or Unassigned, never a default unit', async () => {
    const assigned = await register(DHO, 'นางสมมติ มีหน่วยหลัก', {
      kind: 'unit',
      serviceUnitId: UNIT_A_ID,
    });
    const unassigned = await register(DHO, 'นายสมมติ รอหน่วยหลัก', { kind: 'unassigned' });

    expect(await batch('responsible-units', DHO, [assigned, unassigned])).toEqual([
      {
        handle: assigned,
        responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_A_ID, name: 'รพ.สต.สัญญาเอ' },
      },
      { handle: unassigned, responsibleUnit: { kind: 'unassigned' } },
    ]);
  });

  it('gives the Vulnerability Memberships each Person holds, and since when', async () => {
    const handle = await register(UNIT_A, 'นางสมมติ ติดเตียง');

    expect(await batch('memberships', UNIT_A, [handle])).toEqual([
      { handle, memberships: [{ vulnerabilityGroup: 'bed_bound', since: '2026-12-13' }] },
    ]);
  });

  it('gives where a Dwelling is and whether that is verified, or that there is no location (#28)', async () => {
    const verified = await register(UNIT_A, 'นางสมมติ พิกัดยืนยัน', undefined, {
      state: 'verified',
      latitude: 0.05,
      longitude: 0.0625,
      accuracyMeters: 8,
    });
    const unverified = await register(UNIT_A, 'นายสมมติ พิกัดไม่ยืนยัน', undefined, {
      state: 'unverified',
      latitude: 0.07,
      longitude: 0.08,
    });
    const none = await register(UNIT_A, 'นางสมมติ ไม่มีพิกัด');

    expect(await batch('dwelling-locations', UNIT_A, [verified, unverified, none])).toEqual([
      {
        handle: verified,
        location: { state: 'verified', latitude: 0.05, longitude: 0.0625, accuracyMeters: 8 },
      },
      { handle: unverified, location: { state: 'unverified', latitude: 0.07, longitude: 0.08 } },
      { handle: none, location: { state: 'none' } },
    ]);
  });

  it('keeps the day a membership began when a later assessment keeps the Person in it', async () => {
    const handle = await register(UNIT_A, 'นางสมมติ ประเมินซ้ำ');
    await recordMembership(env.DB, 'นางสมมติ ประเมินซ้ำ', {
      group: 'bed_bound',
      state: 'member',
      effectiveFrom: '2026-12-14',
    });

    expect(await batch('memberships', UNIT_A, [handle])).toEqual([
      { handle, memberships: [{ vulnerabilityGroup: 'bed_bound', since: '2026-12-13' }] },
    ]);
  });

  it('answers a Person whose membership ended with none, still in the answer', async () => {
    const handle = await register(UNIT_A, 'นายสมมติ พ้นกลุ่ม');
    await recordMembership(env.DB, 'นายสมมติ พ้นกลุ่ม', {
      group: 'bed_bound',
      state: 'ended',
      effectiveFrom: '2026-12-14',
    });

    expect(await batch('memberships', UNIT_A, [handle])).toEqual([{ handle, memberships: [] }]);
  });

  it('dates a membership taken up again from when it was taken up again', async () => {
    const handle = await register(UNIT_A, 'นางสมมติ กลับเข้ากลุ่ม');
    for (const [state, effectiveFrom] of [
      ['ended', '2026-12-13'],
      ['member', '2026-12-14'],
    ] as const) {
      await recordMembership(env.DB, 'นางสมมติ กลับเข้ากลุ่ม', {
        group: 'bed_bound',
        state,
        effectiveFrom,
      });
    }

    expect(await batch('memberships', UNIT_A, [handle])).toEqual([
      { handle, memberships: [{ vulnerabilityGroup: 'bed_bound', since: '2026-12-14' }] },
    ]);
  });

  it('gives the latest Registration Status and Vital Status apart, each with when it took effect', async () => {
    const handle = await register(UNIT_A, 'นายสมมติ สถานะล่าสุด');

    expect(await batch('statuses', UNIT_A, [handle])).toEqual([
      {
        handle,
        registrationStatus: { status: 'active', effectiveFrom: '2026-12-14T03:00:00.000Z' },
        vitalStatus: { status: 'alive', effectiveFrom: '2026-12-14T03:00:00.000Z' },
      },
    ]);
  });

  // Product Owner, 2026-12-15 (#116): the reason is free text and may hold health details.
  it('keeps back the reason for a Registration Status, and says nothing of one', async () => {
    const handle = await register(UNIT_A, 'นางสมมติ สถานะมีเหตุผล');
    await recordStatus(env.DB, 'นางสมมติ สถานะมีเหตุผล', {
      kind: 'registration',
      status: 'inactive',
      reason: 'เหตุผลสมมติที่อาจมีข้อมูลสุขภาพ',
    });

    expect(await batch('statuses', UNIT_A, [handle])).toEqual([
      {
        handle,
        registrationStatus: { status: 'inactive', effectiveFrom: '2026-12-14T00:00:00.000Z' },
        vitalStatus: { status: 'alive', effectiveFrom: '2026-12-14T03:00:00.000Z' },
      },
    ]);
  });
});

describe('open Data Quality Review items through the Public Contract (#55, Spec #4 story 46)', () => {
  it("gives each Person's open items, their Dwelling's included, and none for a Person with nothing open", async () => {
    // Outside every configured subdistrict boundary, so the village is questioned.
    const questioned = await register(UNIT_A, 'นางสมมติ รอทบทวนสัญญา', undefined, {
      state: 'unverified',
      latitude: 0.05,
      longitude: 0.05,
    });
    const clear = await register(UNIT_A, 'นายสมมติ ไม่มีรายการสัญญา');

    expect(await batch('open-items', UNIT_A, [questioned, clear])).toEqual([
      {
        handle: questioned,
        items: [
          {
            ownerModuleId: 'registry',
            itemType: 'village_location_mismatch',
            openedAt: '2026-12-14T03:00:00.000Z',
          },
        ],
      },
      { handle: clear, items: [] },
    ]);
  });
});

/** The batched queries of the contract, by the name the example Module's route takes. */
const BATCHED = [
  'states',
  'canonical-persons',
  'recorded-ids',
  'summaries',
  'dwellings',
  'dwelling-locations',
  'responsible-units',
  'memberships',
  'device-entries',
  'statuses',
  'care-network-contact',
  'open-items',
] as const;

describe('every batched query leaves out a Person outside the scope (BEH-002, #24 Q3)', () => {
  let outOfScope: string;
  beforeAll(async () => {
    outOfScope = await register(LEAVING, 'นางสมมติ ออกจากหน่วย');
    await moveToServiceUnit(env.DB, LEAVING_STAFF_ID, UNIT_B_ID);
  });

  it.each(BATCHED)('the %s query answers nothing of them', async (query) => {
    expect(await batch(query, LEAVING, [outOfScope])).toEqual([]);
  });
});

describe('District Health Office Staff through a Feature Module (#1 story 15)', () => {
  // Characterization: the district-wide scope has applied no unit filter since #12.
  it('reach every Person in the district, Unassigned included', async () => {
    await register(DHO, 'นายสมมติ ยังไม่มีหน่วย', { kind: 'unassigned' });

    const { people } = await peopleInVillage(DHO);
    const names = await Promise.all(people.map((person) => nameOf(person.handle, DHO)));

    expect(names).toEqual(
      expect.arrayContaining(['นางสมมติ สัญญาเอ', 'นายสมมติ สัญญาบี', 'นายสมมติ ยังไม่มีหน่วย']),
    );
  });

  it('find every Person they reach in an allowed state, Unassigned included', async () => {
    const { people } = await peopleInVillage(DHO);
    const handles = people.map((person) => person.handle);

    const states = await personStates(DHO, handles);

    expect(states).toHaveLength(handles.length);
    expect(states.every((state) => state.found)).toBe(true);
  });
});

describe('a Service Unit exists in master data, through the Public Contract (9GotStory/care-map#97)', () => {
  it.each([
    ['a unit in master data', UNIT_A_ID, true],
    ['an ID master data does not hold', 'SU-T24-NONE', false],
    ['an ID misspelt by its case', UNIT_A_ID.toLowerCase(), false],
  ])('answers for %s', async (_label, serviceUnitId, exists) => {
    const response = await read(`${EXAMPLE}/service-units/${serviceUnitId}/exists`, UNIT_B);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ exists });
  });
});

interface Entry {
  action: string;
  outcome: string;
  reason: string | null;
  actorId: string;
}

/** The example Module's Audit Log entries, read through the Audit Viewer. */
async function auditEntries(filters: Record<string, string>): Promise<Entry[]> {
  const response = await send('POST', `${BASE}/api/audit/search`, AUDITOR, {
    filters: { moduleId: 'example', ...filters },
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as { entries: Entry[] }).entries;
}

const CALLS = {
  area: 'contract.registry.persons-by-area',
  states: 'contract.registry.person-states',
  'canonical-persons': 'contract.registry.canonical-persons',
  'recorded-ids': 'contract.registry.recorded-person-ids',
  summaries: 'contract.registry.person-summaries',
  dwellings: 'contract.registry.dwellings',
  'dwelling-locations': 'contract.registry.dwelling-locations',
  'responsible-units': 'contract.registry.responsible-units',
  memberships: 'contract.registry.memberships',
  'device-dependencies': 'contract.registry.medical-device-dependencies',
  'device-entries': 'contract.registry.medical-device-entries',
  statuses: 'contract.registry.latest-statuses',
  'care-network-contact': 'contract.registry.care-network-contact',
  'subdistrict-names': 'contract.registry.subdistrict-names',
  'standing-dwellings': 'contract.registry.standing-dwellings',
  subdistricts: 'contract.registry.subdistricts',
  'service-unit-names': 'contract.registry.service-unit-names',
  'service-unit-exists': 'contract.registry.service-unit-exists',
  'open-items': 'contract.registry.open-data-quality-items',
  'new-references': 'contract.registry.new-references',
  'raise-items': 'contract.registry.raise-data-quality-items',
  'raise-duplicates': 'contract.registry.raise-possible-duplicates',
  'register-in-emergency': 'contract.registry.register-in-emergency',
  'end-temporary-reason': 'contract.registry.end-temporary-reason',
  'request-membership': 'contract.registry.request-membership',
} as const;

/**
 * How many of this staff member's calls were refused for this reason, filed under
 * the calling Module. The clock is fixed, so entries are counted, never ordered.
 */
async function refusals(call: keyof typeof CALLS, reason: string, actorId = UNIT_A_STAFF_ID) {
  const entries = await auditEntries({ action: CALLS[call], outcome: 'refused' });
  return entries.filter((entry) => entry.reason === reason && entry.actorId === actorId).length;
}

describe('every contract call is refused, and recorded, unless its context fits (BEH-062, #24 Q3, Q4)', () => {
  beforeAll(async () => {
    // A District Health Office Staff member's request leaves its context with the Module.
    expect((await read(`${EXAMPLE}/keep-context`, DHO)).status).toBe(200);
  });

  const REFUSED_CASES = [
    ['without a context', 'without-context', 'NO_AUTHORIZATION_CONTEXT'],
    ['with a context the Module made up', 'made-up-context', 'NO_AUTHORIZATION_CONTEXT'],
    [
      "with another user's context kept from an earlier request",
      'kept-context',
      'CONTEXT_FROM_ANOTHER_REQUEST',
    ],
    [
      "with a context issued for the registry's own action",
      'registry-context',
      'CONTEXT_FOR_ANOTHER_MODULE',
    ],
    [
      'with a context decided on permissions the manifest does not declare',
      'undeclared-permissions',
      'CONTEXT_FOR_ANOTHER_MODULE',
    ],
    [
      'with a context that does not cover the fields it reads',
      'uncovered-fields',
      'FIELDS_NOT_COVERED',
    ],
  ] as const;
  /** Master data holds no protected field, so no context can fail to cover one (#41). */
  const READS_NO_FIELD: readonly string[] = [
    'subdistrict-names',
    'subdistricts',
    'service-unit-names',
    'service-unit-exists',
  ];

  describe.each(Object.keys(CALLS) as (keyof typeof CALLS)[])('the %s call', (call) => {
    it.each(
      REFUSED_CASES.filter(
        ([, refusedCase]) => refusedCase !== 'uncovered-fields' || !READS_NO_FIELD.includes(call),
      ),
    )('is refused whole %s', async (_label, refusedCase, reason) => {
      const before = await refusals(call, reason);

      const response = await read(`${EXAMPLE}/refused/${refusedCase}?call=${call}`, UNIT_A);

      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ error: { code: 'FORBIDDEN' } });
      expect(await refusals(call, reason)).toBe(before + 1);
    });
  });

  it('gives a Module that changes its context no further reach (#24 Q3)', async () => {
    const response = await read(`${EXAMPLE}/people/widened?village=${VILLAGE}`, UNIT_A);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ count: (await peopleInVillage(UNIT_A)).people.length });
    expect((await peopleInVillage(UNIT_A)).people.length).toBeLessThan(
      (await peopleInVillage(DHO)).people.length,
    );
  });
});

describe('a contract query stays within its bounds (#24 Q4)', () => {
  it.each([
    ['a page larger than the contract serves', `people?village=${VILLAGE}&page=1&size=101`, 'area'],
    ['a page before the first', `people?village=${VILLAGE}&page=0&size=10`, 'area'],
  ] as const)('refuses %s, and records it', async (_label, path, call) => {
    const before = await refusals(call, 'INVALID_CONTRACT_QUERY');

    const response = await read(`${EXAMPLE}/${path}`, UNIT_A);

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: 'INVALID_CONTRACT_QUERY' } });
    expect(await refusals(call, 'INVALID_CONTRACT_QUERY')).toBe(before + 1);
  });

  it.each(BATCHED)(
    'refuses a %s batch of more Persons than the contract answers at once',
    async (query) => {
      const handle = await register(UNIT_A, `นางสมมติ ชุดใหญ่ ${query}`);
      const before = await refusals(query, 'INVALID_CONTRACT_QUERY');

      const response = await read(
        `${EXAMPLE}/people/batch/${query}?handles=${Array<string>(101).fill(handle).join(',')}`,
        UNIT_A,
      );

      expect(response.status).toBe(400);
      expect(await refusals(query, 'INVALID_CONTRACT_QUERY')).toBe(before + 1);
    },
  );
});

describe('Persons by area comes a page at a time (#24 Q4)', () => {
  // Characterization: the page is taken inside the query, as the People list does since #12.
  it('pages through every Person in scope once, and says when no page follows', async () => {
    const everyone = (await peopleInVillage(DHO)).people.length;
    const seen: string[] = [];
    let page = 1;
    for (;;) {
      const { people, hasMore } = await peopleInVillage(DHO, page, 2);
      expect(people.length).toBeLessThanOrEqual(2);
      seen.push(...(await Promise.all(people.map((person) => nameOf(person.handle, DHO)))));
      if (!hasMore) break;
      page += 1;
    }

    expect(seen).toHaveLength(everyone);
    expect(new Set(seen).size).toBe(everyone);
  });
});

describe("a Module's own actions are decided apart from registry access (#1 story 17)", () => {
  // Characterization: requirePermission decides in the Module's namespace since #10.
  it('refuses Service Unit Staff an example action they were never granted, registry access or not', async () => {
    expect((await read(`${EXAMPLE}/district-people`, UNIT_A)).status).toBe(403);
    expect((await read(`${EXAMPLE}/district-people`, DHO)).status).toBe(200);
  });
});
