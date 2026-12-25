import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ModuleActivationStatus } from '@shared/schemas/modules';
import { createApp, type AppDependencies } from './app';
import { mockAirQualityProvider } from './modules/pm25/air-quality/mock-provider';
import { createPm25Module } from './modules/pm25/manifest';
import { registryModule } from './modules/registry/manifest';
import { seedAccount } from './test/accounts';
import { overtakenBy } from './test/overtaken';
import { withStatuses } from './test/modules';
import { recordMonitoring } from './test/pm25';
import {
  insertPersonWithoutResidence,
  mergeAway,
  named,
  recordedIdOf,
  recordResponsibleUnit,
  recordStatus,
  startDisposition,
  registeringAnyway,
} from './test/registry';

/**
 * Equipment issued to the Dwelling of a Person under Individual Monitoring (#50; Spec #3
 * stories 71 and 72), through the Worker HTTP API against Local D1. Synthetic Data only
 * (ADR-0018): every name and code is made up, in a synthetic district that is not Song
 * (BEH-058), under the synthetic Enrollment Criteria.
 */

const BASE = 'https://caremap.test';
const REGISTRY = '/modules/registry';

/** 10:00 in Thailand. */
const NOW = Date.parse('2026-12-16T03:00:00.000Z');

type Headers = Record<string, string>;
const as = (subject: string) => ({ 'X-Test-Identity': `test|${subject}`, 'X-Test-Session': 's1' });
const DHO = as('equipment-dho');
const UNIT_A = as('equipment-unit-a');
const UNIT_B = as('equipment-unit-b');
const ADMIN = as('equipment-admin');

const UNIT_A_ID = 'SU-T50-A';
const UNIT_B_ID = 'SU-T50-B';
const UNIT_A_NAME = 'รพ.สต.ทดสอบเครื่องเอ';

const SUBDISTRICT = '995001';
const VILLAGE = '99500101';

interface Scene {
  now?: number;
  pm25?: ModuleActivationStatus;
  extra?: AppDependencies;
  /** The bindings, where something else gets in before a save. */
  bindings?: Env;
}

const square = [[[[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1], [0, 0]]]]; // prettier-ignore

/** Care Map as this scene has it. */
function careMap({ now = NOW, pm25 = 'activated', extra, bindings = env }: Scene = {}) {
  const deployment = {
    ...bindings,
    GEOGRAPHIC_SCOPE_DISTRICT: '9950',
    SUBDISTRICT_BOUNDARIES: JSON.stringify({ [SUBDISTRICT]: square }),
    SYNTHETIC_CRITERIA: 'on',
  } as unknown as Cloudflare.Env;
  const dependencies: AppDependencies = withStatuses(
    {
      modules: [registryModule, createPm25Module(() => mockAirQualityProvider({ now: () => now }))],
      now: () => now,
      ...extra,
    },
    [
      ['registry', 'activated'],
      ['pm25', pm25],
    ],
  );
  const get = (path: string, headers: Headers) =>
    createApp(dependencies).request(`${BASE}/api${path}`, { headers }, deployment);
  const send = (path: string, headers: Headers, body: unknown) =>
    createApp(dependencies).request(
      `${BASE}/api${path}`,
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
      deployment,
    );
  const person = (handle: string) => `/modules/pm25/people/${handle}`;
  return {
    get,
    send,
    section: async (handle: string, headers: Headers = UNIT_A) => {
      const response = await get(`${person(handle)}/monitoring`, headers);
      expect(response.status).toBe(200);
      return response.json<Section>();
    },
    issue: (handle: string, body: unknown, headers: Headers = UNIT_A) =>
      send(`${person(handle)}/equipment`, headers, body),
    /** Records the return of the item the section shows as out, unless the body names another. */
    giveBack: async (handle: string, body: object = {}, headers: Headers = UNIT_A) =>
      send(`${person(handle)}/equipment/return`, headers, {
        equipment: (await careMap().section(handle, headers)).equipment.out[0]?.handle ?? 'made-up',
        ...body,
      }),
    endEnrollment: async (handle: string, headers: Headers = UNIT_A) => {
      const { enrollment } = await careMap().section(handle, headers);
      const response = await send(`${person(handle)}/monitoring/end`, headers, {
        enrollment: enrollment?.handle,
        reason: 'ทดสอบ',
      });
      expect(response.status).toBe(200);
    },
  };
}

interface Item {
  handle: string;
  mark: string;
  kind: string;
  label: string;
  atFormerDwelling: boolean;
  issued: Record<string, unknown>;
}

interface Section {
  eligibility: { reasons?: { handle: string }[] };
  enrollment: { handle: string } | null;
  equipment: {
    kinds: { code: string; label: string }[];
    issuing: { open: boolean; because?: string; dwelling?: { handle: string } };
    out: Item[];
    returned: (Item & { returned: Record<string, unknown> })[];
  };
}

beforeAll(async () => {
  for (const [index, subject, role, unit, permissionSets] of [
    [1, 'equipment-dho', 'district_health_office_staff', undefined, []],
    [2, 'equipment-unit-a', 'service_unit_staff', UNIT_A_ID, []],
    [3, 'equipment-unit-b', 'service_unit_staff', UNIT_B_ID, []],
    [4, 'equipment-admin', 'system_administrator', undefined, ['audit_viewer']],
  ] as const) {
    await seedAccount(env.DB, {
      userId: `0b9f6a2e-0000-4000-8000-0000000050a${index}`,
      displayName: `ผู้ใช้สมมติ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [{ role, ...(unit === undefined ? {} : { serviceUnitId: unit }) }],
      permissionSets: [...permissionSets],
    });
  }
  const { send } = careMap();
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ทดสอบเครื่อง' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านเครื่องหนึ่ง' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_A_ID, name: UNIT_A_NAME, kind: 'health_promoting_hospital' },
    ],
    [
      '/service-units',
      { serviceUnitId: UNIT_B_ID, name: 'รพ.สต.ทดสอบเครื่องบี', kind: 'health_promoting_hospital' },
    ],
  ] as const) {
    expect((await send(`${REGISTRY}/master-data${path}`, ADMIN, body)).status).toBe(201);
  }
});

let houses = 0;
/** Registers a Person who relies on an oxygen cylinder, and gives their handle. */
async function register(
  fullName: string,
  { headers = UNIT_A, ...over }: { headers?: Headers } & Record<string, unknown> = {},
): Promise<string> {
  houses += 1;
  const { send } = careMap();
  const response = await registeringAnyway((body) => send(`${REGISTRY}/people`, headers, body), {
    ...named(fullName),
    sex: 'female',
    dateOfBirth: { precision: 'date', date: '1944-12-01' },
    dwelling: { houseNumber: `50/${houses}`, villageCode: VILLAGE },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 3, carriedOutOn: '2026-12-01' },
    ...over,
  });
  expect(response.status).toBe(201);
  const { handle } = await response.json<{ handle: string }>();
  const added = await send(`${REGISTRY}/people/${handle}/devices`, headers, {
    device: 'oxygen_cylinder',
    effectiveDate: '2026-12-01',
  });
  expect(added.status).toBe(201);
  return handle;
}

/** Someone under Individual Monitoring since 10 December, and their handle. */
async function enrolled(
  fullName: string,
  { headers = UNIT_A, ...over }: { headers?: Headers } & Record<string, unknown> = {},
): Promise<string> {
  const handle = await register(fullName, { headers, ...over });
  const { eligibility } = await careMap().section(handle, headers);
  const response = await careMap().send(`/modules/pm25/people/${handle}/monitoring`, headers, {
    reason: eligibility.reasons?.[0]?.handle,
    effectiveDate: '2026-12-10',
  });
  expect(response.status).toBe(201);
  return handle;
}

/** An air purifier for the Dwelling the section shows now, as its form would send it. */
async function purifierFor(handle: string, headers: Headers = UNIT_A) {
  const { equipment } = await careMap().section(handle, headers);
  return {
    record: crypto.randomUUID(),
    kind: 'air_purifier',
    dwelling: equipment.issuing.dwelling?.handle ?? 'made-up',
  };
}

/** Moves the Person to a new Dwelling in the village. */
async function relocate(handle: string) {
  houses += 1;
  const response = await careMap().send(`${REGISTRY}/people/${handle}/relocation`, UNIT_A, {
    dwelling: { houseNumber: `50/${houses}`, villageCode: VILLAGE },
    effectiveDate: '2026-12-16',
  });
  expect(response.status).toBe(200);
}

describe('issuing equipment to a Dwelling (Spec #3 story 71)', () => {
  it('records an air purifier with its day and recorder, and shows it from then on', async () => {
    const handle = await enrolled('นางสมมติ ยืมเครื่อง', {
      dwelling: { houseNumber: '50/99', villageCode: VILLAGE },
    });
    expect((await careMap().section(handle)).equipment).toEqual({
      kinds: [{ code: 'air_purifier', label: 'เครื่องฟอกอากาศ' }],
      issuing: {
        open: true,
        dwelling: {
          handle: expect.any(String) as string,
          houseNumber: '50/99',
          villageNumber: 1,
          villageName: 'บ้านเครื่องหนึ่ง',
        },
      },
      out: [],
      returned: [],
    });

    const response = await careMap().issue(handle, {
      ...(await purifierFor(handle)),
      effectiveDate: '2026-12-12',
    });

    expect(response.status).toBe(201);
    const { equipment } = await careMap().section(handle);
    expect(equipment.returned).toEqual([]);
    expect(equipment.out).toEqual([
      {
        handle: expect.any(String) as string,
        mark: expect.any(String) as string,
        kind: 'air_purifier',
        label: 'เครื่องฟอกอากาศ',
        atFormerDwelling: false,
        issued: {
          effectiveAt: '2026-12-11T17:00:00.000Z',
          enteredAt: '2026-12-16T03:00:00.000Z',
          by: 'ผู้ใช้สมมติ equipment-unit-a',
          organization: { kind: 'unit', name: UNIT_A_NAME },
        },
      },
    ]);
  });
});

const codeOf = async (response: Response) =>
  (await response.json<{ error: { code: string } }>()).error.code;

/** What the Audit Log holds of an equipment action with this outcome. */
async function auditedAs(action: string, outcome: 'granted' | 'refused') {
  const response = await careMap().send('/audit/search', ADMIN, {
    filters: { moduleId: 'pm25', action, outcome },
  });
  expect(response.status).toBe(200);
  const { entries } = await response.json<{ entries: { reason: string | null }[] }>();
  return entries;
}

const refusalsOf = async (action: string, reason: string) =>
  (await auditedAs(action, 'refused')).filter((entry) => entry.reason === reason).length;

describe('for whom nothing is issued', () => {
  it.each([
    ['has died', { kind: 'vital', status: 'deceased' }, 'person_deceased'],
    ['moved out', { kind: 'registration', status: 'moved_out' }, 'person_not_active'],
  ] as const)(
    'refuses someone who %s, even before their enrolment is ended, and the Audit Log does not say why (BEH-050)',
    async (_who, change, because) => {
      const fullName = `นางสมมติ ไม่ให้ยืม ${change.status}`;
      const handle = await enrolled(fullName);
      const body = await purifierFor(handle);
      const before = await refusalsOf('equipment.issue', 'NOT_ISSUABLE');
      await recordStatus(env.DB, fullName, change);

      const response = await careMap().issue(handle, body);

      expect(response.status).toBe(409);
      expect(await codeOf(response)).toBe(because.toUpperCase());
      expect(await refusalsOf('equipment.issue', 'NOT_ISSUABLE')).toBe(before + 1);
      expect(await refusalsOf('equipment.issue', because.toUpperCase())).toBe(0);
      const { equipment } = await careMap().section(handle);
      expect(equipment).toMatchObject({ issuing: { open: false, because }, out: [] });
    },
  );
});

/** The handle this reader's list gives for the Person of this name. */
async function handleOf(fullName: string, headers: Headers = UNIT_A): Promise<string> {
  const { people } = await (
    await careMap().get(`${REGISTRY}/people`, headers)
  ).json<{ people: { handle: string; fullName: string }[] }>();
  const found = people.find((person) => person.fullName === fullName);
  if (!found) throw new Error(`${fullName} is not listed`);
  return found.handle;
}

describe('someone enrolled with no Residence', () => {
  it('is issued nothing, for equipment goes to a Dwelling', async () => {
    const fullName = 'นางสมมติ ไม่มีบ้านให้ยืม';
    const personId = crypto.randomUUID();
    await insertPersonWithoutResidence(env.DB, personId, fullName);
    await recordResponsibleUnit(env.DB, personId, UNIT_A_ID);
    await recordMonitoring(env.DB, personId);
    const handle = await handleOf(fullName);
    const elsewhere = await purifierFor(await enrolled('นางสมมติ มีบ้านให้ยืม'));

    const response = await careMap().issue(handle, elsewhere);

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('NO_PRIMARY_RESIDENCE');
    expect((await careMap().section(handle)).equipment).toMatchObject({
      issuing: { open: false, because: 'no_primary_residence' },
      out: [],
    });
  });
});

describe('two people of one Dwelling, both under Individual Monitoring', () => {
  it('shows an item only for the Person it was issued for (Product Owner, 2026-12-25)', async () => {
    const lent = await lentTo('นางสมมติ ผู้ยืมในบ้าน');
    const { person } = await (
      await careMap().get(`${REGISTRY}/people/${lent}`, UNIT_A)
    ).json<{ person: { dwelling: { handle: string } } }>();
    const housemate = await enrolled('นายสมมติ ร่วมบ้าน', {
      dwelling: { handle: person.dwelling.handle },
    });

    expect((await careMap().section(lent)).equipment.out).toHaveLength(1);
    const { equipment } = await careMap().section(housemate);
    expect(equipment.issuing.open).toBe(true);
    expect(equipment).toMatchObject({ out: [], returned: [] });
  });
});

describe('what is issued, where and when', () => {
  it('takes only a kind of the declared list', async () => {
    const handle = await enrolled('นางสมมติ ชนิดไม่มีในรายการ');
    const response = await careMap().issue(handle, {
      ...(await purifierFor(handle)),
      kind: 'oxygen_tank',
    });
    expect(response.status).toBe(422);
    expect(await codeOf(response)).toBe('TYPE_NOT_DECLARED');
    expect((await careMap().section(handle)).equipment.out).toEqual([]);
  });

  it('never dates it before the enrolment began, nor after today', async () => {
    const handle = await enrolled('นางสมมติ วันให้ยืม');
    for (const [effectiveDate, code] of [
      ['2026-12-09', 'BEFORE_START'],
      ['2026-12-17', 'FUTURE_DATE'],
    ] as const) {
      const response = await careMap().issue(handle, {
        ...(await purifierFor(handle)),
        effectiveDate,
      });
      expect(response.status).toBe(422);
      expect(await codeOf(response)).toBe(code);
    }
    const firstDay = { ...(await purifierFor(handle)), effectiveDate: '2026-12-10' };
    expect((await careMap().issue(handle, firstDay)).status).toBe(201);
  });

  it('is refused to a Dwelling they have moved from since the page was opened', async () => {
    const handle = await enrolled('นางสมมติ ย้ายระหว่างกรอก');
    const body = await purifierFor(handle);
    await relocate(handle);

    const response = await careMap().issue(handle, body);

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('CHANGED_MEANWHILE');
    expect((await careMap().section(handle)).equipment.out).toEqual([]);
    expect((await careMap().issue(handle, await purifierFor(handle))).status).toBe(201);
  });

  it('says when it is at a Dwelling they have moved from', async () => {
    const handle = await enrolled('นางสมมติ เครื่องอยู่บ้านเดิม');
    expect((await careMap().issue(handle, await purifierFor(handle))).status).toBe(201);
    await relocate(handle);
    expect((await careMap().section(handle)).equipment.out).toMatchObject([
      { atFormerDwelling: true },
    ]);
  });
});

describe('one item, recorded once', () => {
  it('is known by the same mark each time the page is read, and by no other item', async () => {
    const handle = await enrolled('นางสมมติ สองเครื่อง');
    for (let item = 0; item < 2; item += 1) {
      expect((await careMap().issue(handle, await purifierFor(handle))).status).toBe(201);
    }
    const marks = async () =>
      (await careMap().section(handle)).equipment.out.map(({ mark }) => mark);
    const first = await marks();
    expect(new Set(first).size).toBe(2);
    expect(await marks()).toEqual(first);
  });

  it('records a save sent again once, and a second item apart', async () => {
    const handle = await enrolled('นางสมมติ กดซ้ำ');
    const body = { ...(await purifierFor(handle)), effectiveDate: '2026-12-12' };
    for (let press = 0; press < 2; press += 1) {
      expect((await careMap().issue(handle, body)).status).toBe(201);
    }
    expect((await careMap().section(handle)).equipment.out).toHaveLength(1);

    expect((await careMap().issue(handle, await purifierFor(handle))).status).toBe(201);
    expect((await careMap().section(handle)).equipment.out).toHaveLength(2);
  });

  it('never takes one item for another: not of another day, nor of another Person', async () => {
    const handle = await enrolled('นางสมมติ รหัสซ้ำ');
    const other = await enrolled('นางสมมติ รหัสซ้ำอีกคน');
    const body = { ...(await purifierFor(handle)), effectiveDate: '2026-12-12' };
    expect((await careMap().issue(handle, body)).status).toBe(201);

    for (const response of [
      await careMap().issue(handle, { ...body, effectiveDate: '2026-12-13' }),
      await careMap().issue(other, { ...(await purifierFor(other)), record: body.record }),
    ]) {
      expect(response.status).toBe(409);
      expect(await codeOf(response)).toBe('RECORD_ID_TAKEN');
    }
    expect((await careMap().section(other)).equipment.out).toEqual([]);
  });
});

/** Someone whose Dwelling was issued an air purifier on 12 December, and their handle. */
async function lentTo(
  fullName: string,
  over: { headers?: Headers } & Record<string, unknown> = {},
): Promise<string> {
  const handle = await enrolled(fullName, over);
  const headers = over.headers ?? UNIT_A;
  const body = { ...(await purifierFor(handle, headers)), effectiveDate: '2026-12-12' };
  expect((await careMap().issue(handle, body, headers)).status).toBe(201);
  return handle;
}

describe('recording its return (Spec #3 story 71)', () => {
  it('keeps when it was issued and when it came back, each with who recorded it', async () => {
    const handle = await lentTo('นางสมมติ คืนเครื่อง');
    const [asIssued] = (await careMap().section(handle)).equipment.out;

    const response = await careMap().giveBack(handle, { effectiveDate: '2026-12-15' });

    expect(response.status).toBe(200);
    const { equipment } = await careMap().section(handle);
    expect(equipment.out).toEqual([]);
    expect(equipment.returned).toEqual([
      {
        ...asIssued,
        handle: expect.any(String) as string,
        returned: {
          effectiveAt: '2026-12-14T17:00:00.000Z',
          enteredAt: '2026-12-16T03:00:00.000Z',
          by: 'ผู้ใช้สมมติ equipment-unit-a',
          organization: { kind: 'unit', name: UNIT_A_NAME },
        },
      },
    ]);
  });

  it('is recorded after they have moved from the Dwelling, or moved out', async () => {
    const moved = await lentTo('นางสมมติ ย้ายแล้วคืน');
    await relocate(moved);
    const gone = await lentTo('นางสมมติ ย้ายออกแล้วคืน');
    await recordStatus(env.DB, 'นางสมมติ ย้ายออกแล้วคืน', {
      kind: 'registration',
      status: 'moved_out',
    });
    for (const handle of [moved, gone]) {
      expect((await careMap().giveBack(handle)).status).toBe(200);
      expect((await careMap().section(handle)).equipment).toMatchObject({
        out: [],
        returned: [{ kind: 'air_purifier' }],
      });
    }
  });

  it('never dates it before it was issued, nor after today', async () => {
    const handle = await lentTo('นางสมมติ วันคืน');
    for (const [effectiveDate, code] of [
      ['2026-12-11', 'BEFORE_ISSUE'],
      ['2026-12-17', 'FUTURE_DATE'],
    ] as const) {
      const response = await careMap().giveBack(handle, { effectiveDate });
      expect(response.status).toBe(422);
      expect(await codeOf(response)).toBe(code);
    }
    expect((await careMap().giveBack(handle, { effectiveDate: '2026-12-12' })).status).toBe(200);
  });

  it('is recorded once, whatever two requests do at once', async () => {
    const handle = await lentTo('นางสมมติ คืนพร้อมกัน');
    const equipment = (await careMap().section(handle)).equipment.out[0]?.handle;

    const answers = await Promise.all([1, 2].map(() => careMap().giveBack(handle, { equipment })));

    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    const again = await careMap().giveBack(handle, { equipment });
    expect(again.status).toBe(409);
    expect(await codeOf(again)).toBe('ALREADY_RETURNED');
    expect((await careMap().section(handle)).equipment.returned).toHaveLength(1);
  });

  it('refuses what was issued for someone else, and what no page gave', async () => {
    const handle = await lentTo('นางสมมติ ของใครของมัน');
    const other = await enrolled('นางสมมติ ไม่ได้ยืม');
    const equipment = (await careMap().section(handle)).equipment.out[0]?.handle;
    for (const body of [{ equipment }, { equipment: 'made-up' }]) {
      const response = await careMap().giveBack(other, body);
      expect(response.status).toBe(404);
      expect(await codeOf(response)).toBe('EQUIPMENT_NOT_FOUND');
    }
    expect((await careMap().section(handle)).equipment.out).toHaveLength(1);
  });
});

describe('after the enrolment it was issued under has ended', () => {
  it('issues nothing more, but still records the return', async () => {
    const handle = await lentTo('นางสมมติ เลิกติดตามแล้ว');
    const more = await purifierFor(handle);
    await careMap().endEnrollment(handle);

    expect((await careMap().section(handle)).equipment).toMatchObject({
      issuing: { open: false, because: 'not_enrolled' },
      out: [{ kind: 'air_purifier', atFormerDwelling: false }],
    });
    const response = await careMap().issue(handle, more);
    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('NOT_ENROLLED');
    expect((await careMap().giveBack(handle)).status).toBe(200);
  });

  it('issues nothing when it ends as the item is saved', async () => {
    const handle = await enrolled('นางสมมติ ยุติพร้อมกัน');
    const body = await purifierFor(handle);
    const bindings = overtakenBy(() => careMap().endEnrollment(handle));

    const response = await careMap({ bindings }).issue(handle, body);

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe('NOT_ENROLLED');
    expect((await careMap().section(handle)).equipment.out).toEqual([]);
  });
});

describe('a Dwelling merged into another (ADR-0004)', () => {
  it('is still where they live, under the ID that stands', async () => {
    const handle = await lentTo('นางสมมติ บ้านถูกรวม');
    await enrolled('นางสมมติ บ้านที่คงไว้');
    await mergeAway(env.DB, 'dwelling', 'นางสมมติ บ้านถูกรวม', 'นางสมมติ บ้านที่คงไว้');
    expect((await careMap().section(handle)).equipment.out).toMatchObject([
      { atFormerDwelling: false },
    ]);
  });
});

describe('who may record it (ADR-0009; holders provisional until OI-52)', () => {
  it("keeps a unit to its own people, and answers another's as no Person at all", async () => {
    // Unit B is given a handle while they are its own, then they move to unit A.
    const moving = await lentTo('นางสมมติ ย้ายหน่วยยืม', { headers: UNIT_B });
    const { equipment } = await careMap().section(moving, UNIT_B);
    const issue = await purifierFor(moving, UNIT_B);
    await recordResponsibleUnit(
      env.DB,
      await recordedIdOf(env.DB, 'person', 'นางสมมติ ย้ายหน่วยยืม'),
      UNIT_A_ID,
    );

    for (const response of [
      await careMap().issue(moving, issue, UNIT_B),
      await careMap().send(`/modules/pm25/people/${moving}/equipment/return`, UNIT_B, {
        equipment: equipment.out[0]?.handle,
      }),
    ]) {
      expect(response.status).toBe(404);
      expect(await codeOf(response)).toBe('PERSON_NOT_FOUND');
    }
  });

  it('lets District Health Office Staff record both for anyone, Unassigned included, as theirs', async () => {
    const handle = await lentTo('นางสมมติ ยืมไม่มีหน่วย', {
      headers: DHO,
      responsibleUnit: { kind: 'unassigned' },
    });
    expect((await careMap().giveBack(handle, {}, DHO)).status).toBe(200);
    const theirs = {
      by: 'ผู้ใช้สมมติ equipment-dho',
      organization: { kind: 'district_health_office' },
    };
    expect((await careMap().section(handle, DHO)).equipment.returned).toMatchObject([
      { issued: theirs, returned: theirs },
    ]);
  });

  it('refuses a System Administrator both, and records it', async () => {
    const handle = await lentTo('นางสมมติ ผู้ดูแลระบบยืม');
    const { equipment } = await careMap().section(handle);
    for (const [action, path, body] of [
      ['equipment.issue', 'equipment', await purifierFor(handle)],
      ['equipment.return', 'equipment/return', { equipment: equipment.out[0]?.handle }],
    ] as const) {
      const before = await refusalsOf(action, 'FORBIDDEN');
      const response = await careMap().send(`/modules/pm25/people/${handle}/${path}`, ADMIN, body);
      expect(response.status).toBe(403);
      expect(await refusalsOf(action, 'FORBIDDEN')).toBe(before + 1);
    }
  });

  it.each(['not_activated', 'suspended'] as const)(
    'refuses both while the Module is %s',
    async (pm25) => {
      const handle = await lentTo(`นางสมมติ โมดูลยืม ${pm25}`);
      const body = await purifierFor(handle);
      for (const response of [
        await careMap({ pm25 }).issue(handle, body),
        await careMap({ pm25 }).giveBack(handle),
      ]) {
        expect(response.status).toBe(403);
        expect(await codeOf(response)).toBe('MODULE_NOT_ACTIVATED');
      }
    },
  );
});

describe('what is recorded, and what is left alone', () => {
  it('records each issue and return, with no name, kind or house (BEH-050)', async () => {
    const fullName = 'นางสมมติ บันทึกตรวจสอบยืม';
    const handle = await lentTo(fullName, {
      dwelling: { houseNumber: '50/777', villageCode: VILLAGE },
    });
    expect((await careMap().giveBack(handle)).status).toBe(200);
    for (const action of ['equipment.issue', 'equipment.return']) {
      const entries = await auditedAs(action, 'granted');
      expect(entries.length).toBeGreaterThan(0);
      const said = JSON.stringify(entries);
      for (const kept of [fullName, 'air_purifier', '50/777']) expect(said).not.toContain(kept);
    }
  });

  it('saves neither when the Audit Log cannot be written (BEH-047)', async () => {
    const handle = await lentTo('นางสมมติ บันทึกยืมไม่ได้');
    const broken = careMap({
      extra: {
        auditSink: {
          statementFor: (db) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
        },
      },
    });
    for (const response of [
      await broken.issue(handle, await purifierFor(handle)),
      await broken.giveBack(handle),
    ]) {
      expect(response.status).toBe(503);
      expect(await codeOf(response)).toBe('AUDIT_UNAVAILABLE');
    }
    expect((await careMap().section(handle)).equipment).toMatchObject({
      out: [{ kind: 'air_purifier' }],
      returned: [],
    });
  });

  it('saves neither once their Data Disposition has started (BEH-016)', async () => {
    const fullName = 'นางสมมติ เริ่มลบข้อมูล';
    const handle = await lentTo(fullName);
    const body = await purifierFor(handle);
    await startDisposition(env.DB, fullName);
    for (const response of [
      await careMap().issue(handle, body),
      await careMap().giveBack(handle),
    ]) {
      expect(response.status).toBe(409);
      expect(await codeOf(response)).toBe('DISPOSITION_STARTED');
    }
  });

  it("never changes the registry's Dwelling, nor anything else of theirs (story 72; ADR-0004)", async () => {
    const handle = await enrolled('นางสมมติ ทะเบียนไม่เปลี่ยน');
    const registryFacts = async () => {
      const response = await careMap().get(`${REGISTRY}/people/${handle}`, UNIT_A);
      const { person } = await response.json<{ person: Record<string, unknown> }>();
      // Handles are new each time; what they stand for is not.
      return JSON.parse(
        JSON.stringify(person, (key, value: unknown) => (key === 'handle' ? null : value)),
      ) as unknown;
    };
    const before = await registryFacts();
    expect((await careMap().issue(handle, await purifierFor(handle))).status).toBe(201);
    expect(await registryFacts()).toEqual(before);
    expect((await careMap().giveBack(handle)).status).toBe(200);
    expect(await registryFacts()).toEqual(before);
  });
});
