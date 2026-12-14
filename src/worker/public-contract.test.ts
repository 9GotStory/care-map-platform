import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp, type AppDependencies } from './app';
import { registryModule } from './modules/registry/manifest';
import { exampleModule } from './test/example-module';
import { moveToServiceUnit, seedAccount } from './test/accounts';
import { activateModule } from './test/modules';
import { recordMembership } from './test/registry';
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
) {
  const response = await send('POST', `${REGISTRY}/people`, headers, {
    fullName,
    sex: 'female',
    dateOfBirth: { precision: 'year', year: 1950 },
    dwelling: { houseNumber: '24/1', villageCode: VILLAGE },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 3, carriedOutOn: '2026-12-13' },
    ...(responsibleUnit ? { responsibleUnit } : {}),
  });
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
  // Product Owner, 2026-12-14: what the registry already holds; devices and contacts join with #16.
  it('gives a Person summary: the name, age, village, Dependency Level and both statuses', async () => {
    const handle = await register(UNIT_A, 'นางสมมติ สรุปหนึ่ง');

    expect(await batch('summaries', UNIT_A, [handle])).toEqual([
      {
        handle,
        fullName: 'นางสมมติ สรุปหนึ่ง',
        // Born in 1950, as of 2026-12-14: a year of birth gives an approximate age.
        age: { years: 76, basis: 'year' },
        village: { code: VILLAGE, villageNumber: 1, name: 'บ้านสัญญา' },
        // ADL total score 3 under the provisional criteria, never shown as settled (OI-24).
        dependencyLevel: { level: 'bed_bound', provisional: true },
        registrationStatus: 'active',
        vitalStatus: 'alive',
      },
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
        position: null,
      },
    ]);
  });

  it('gives a located Dwelling its position, and a verified one the accuracy the device reported (#17)', async () => {
    const located = async (fullName: string, location: unknown) => {
      const response = await send('POST', `${REGISTRY}/people`, UNIT_A, {
        fullName,
        sex: 'female',
        dateOfBirth: { precision: 'year', year: 1950 },
        dwelling: { houseNumber: '24/2', villageCode: VILLAGE, location },
        nationalId: { answer: 'reason', reason: 'no_card' },
        adl: { totalScore: 3, carriedOutOn: '2026-12-13' },
      });
      expect(response.status).toBe(201);
      return ((await response.json()) as { handle: string }).handle;
    };
    const verified = await located('นางสมมติ พิกัดยืนยัน', {
      state: 'verified',
      latitude: 0.05,
      longitude: 0.05,
      accuracyMeters: 9,
    });
    const unverified = await located('นางสมมติ พิกัดหมุด', {
      state: 'unverified',
      latitude: 0.06,
      longitude: 0.04,
    });

    const dwellings = await batch('dwellings', UNIT_A, [verified, unverified]);

    expect(dwellings.map(({ locationState, position }) => ({ locationState, position }))).toEqual([
      {
        locationState: 'verified',
        position: { latitude: 0.05, longitude: 0.05, accuracyMeters: 9 },
      },
      {
        locationState: 'unverified',
        position: { latitude: 0.06, longitude: 0.04, accuracyMeters: null },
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
        registrationStatus: {
          status: 'active',
          reason: null,
          effectiveFrom: '2026-12-14T03:00:00.000Z',
        },
        vitalStatus: { status: 'alive', effectiveFrom: '2026-12-14T03:00:00.000Z' },
      },
    ]);
  });
});

/** The batched queries of the contract, by the name the example Module's route takes. */
const BATCHED = [
  'states',
  'summaries',
  'dwellings',
  'responsible-units',
  'memberships',
  'statuses',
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
  summaries: 'contract.registry.person-summaries',
  dwellings: 'contract.registry.dwellings',
  'responsible-units': 'contract.registry.responsible-units',
  memberships: 'contract.registry.memberships',
  statuses: 'contract.registry.latest-statuses',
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

  describe.each(Object.keys(CALLS) as (keyof typeof CALLS)[])('the %s call', (call) => {
    it.each([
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
    ])('is refused whole %s', async (_label, refusedCase, reason) => {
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
