import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp, type AppDependencies } from './app';
import { registryModule } from './modules/registry/manifest';
import { seedAccount } from './test/accounts';
import { activateModule } from './test/modules';
import { named, recordStatus } from './test/registry';

/**
 * Search-first registration and Duplicate Detection (#14), through the Worker HTTP API
 * against Local D1. Synthetic Data only (ADR-0018): every name and code is made up.
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const NOW = Date.parse('2026-12-16T03:00:00.000Z');

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000014a1';

const as = (subject: string, session = 'session-1') => ({
  'X-Test-Identity': `test|${subject}`,
  'X-Test-Session': session,
});
const ADMIN = as('duplicates-admin');
const UNIT_A = as('duplicates-unit-a');
const UNIT_B = as('duplicates-unit-b');
const DHO = as('duplicates-dho');
const AUDITOR = as('duplicates-auditor');

const UNIT_A_ID = 'SU-T14-A';
const UNIT_B_ID = 'SU-T14-B';
const SUBDISTRICT = '990140';
const VILLAGE = '99014001';
const OTHER_VILLAGE = '99014002';
const OTHER_SUBDISTRICT = '990141';
const ELSEWHERE_VILLAGE = '99014101';

const at = (now: number): AppDependencies => ({ now: () => now });

function post(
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

const read = (url: string, headers: Record<string, string>) =>
  createApp(at(NOW)).request(url, { headers }, env);

/** A minimum registration (#1 story 75), in the year and village given. */
const minimum = (
  fullName: string,
  { year = 1948 as number | null, village = VILLAGE, ...more }: Record<string, unknown> = {},
) => ({
  ...named(fullName),
  sex: 'female',
  dateOfBirth: year === null ? { precision: 'unknown' } : { precision: 'year', year },
  dwelling: { houseNumber: '12/1', villageCode: village },
  nationalId: { answer: 'reason', reason: 'no_card' },
  adl: { totalScore: 3, carriedOutOn: '2026-12-12' },
  ...more,
});

const attempt = (headers: Record<string, string>, body: unknown) =>
  post(`${REGISTRY}/people`, headers, body);

async function register(headers: Record<string, string>, body: unknown) {
  const response = await attempt(headers, body);
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

interface FoundPerson {
  handle: string;
  fullName: string;
  age: { years: number; basis: string } | null;
  houseNumber: string | null;
  village: { code: string; villageNumber: number; name: string } | null;
  responsibleUnit: { kind: string; serviceUnitId?: string; name?: string };
  registrationStatus: string;
  vitalStatus: string;
}

interface PossibleDuplicates {
  people: FoundPerson[];
  elsewhere: { kind: string; serviceUnitId?: string; name?: string }[];
  seen: string;
}

/** What a registration that meets a possible duplicate is answered with. */
async function possibleDuplicates(response: Response): Promise<PossibleDuplicates> {
  expect(response.status).toBe(409);
  const { error } = (await response.json()) as {
    error: { code: string; details: PossibleDuplicates };
  };
  expect(error.code).toBe('POSSIBLE_DUPLICATE');
  return error.details;
}

async function myPeople(headers: Record<string, string>) {
  const response = await read(`${REGISTRY}/people`, headers);
  expect(response.status).toBe(200);
  return (
    (await response.json()) as {
      people: { handle: string; fullName: string; possibleDuplicate: boolean }[];
    }
  ).people;
}

beforeAll(async () => {
  for (const [userId, subject, more] of [
    [ADMIN_ID, 'duplicates-admin', { roles: [{ role: 'system_administrator' }] }],
    [
      '0b9f6a2e-0000-4000-8000-0000000014a2',
      'duplicates-unit-a',
      { roles: [{ role: 'service_unit_staff', serviceUnitId: UNIT_A_ID }] },
    ],
    [
      '0b9f6a2e-0000-4000-8000-0000000014a3',
      'duplicates-unit-b',
      { roles: [{ role: 'service_unit_staff', serviceUnitId: UNIT_B_ID }] },
    ],
    [
      '0b9f6a2e-0000-4000-8000-0000000014a4',
      'duplicates-dho',
      { roles: [{ role: 'district_health_office_staff' }] },
    ],
    [
      '0b9f6a2e-0000-4000-8000-0000000014a5',
      'duplicates-auditor',
      { permissionSets: ['audit_viewer'] },
    ],
  ] as const) {
    await seedAccount(env.DB, {
      userId,
      displayName: `บัญชีสมมติ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      ...(more as object),
    });
  }
  await activateModule(
    env.DB,
    registryModule.moduleId,
    registryModule.processingDeclaration.version,
    ADMIN_ID,
  );
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ตำบลซ้ำหนึ่ง' }],
    ['/subdistricts', { code: OTHER_SUBDISTRICT, name: 'ตำบลซ้ำสอง' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านซ้ำหนึ่ง' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 2, name: 'บ้านซ้ำสอง' }],
    ['/villages', { subdistrictCode: OTHER_SUBDISTRICT, villageNumber: 1, name: 'บ้านต่างตำบล' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_A_ID, name: 'รพ.สต.ซ้ำเอ', kind: 'health_promoting_hospital' },
    ],
    [
      '/service-units',
      { serviceUnitId: UNIT_B_ID, name: 'รพ.สต.ซ้ำบี', kind: 'health_promoting_hospital' },
    ],
  ] as const) {
    expect((await post(`${REGISTRY}/master-data${path}`, ADMIN, body)).status).toBe(201);
  }
});

describe('a possible duplicate in my scope (#1 story 72)', () => {
  it('is shown before anything is saved, with who it may be', async () => {
    await register(UNIT_A, minimum('นางบัวเรียน สมมุติ', { year: 1940 }));

    const response = await attempt(
      UNIT_A,
      minimum('นางบัวเรียม สมมุติ', { year: 1940, village: OTHER_VILLAGE }),
    );

    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const found = await possibleDuplicates(response);
    expect(found.people).toEqual([
      {
        handle: expect.any(String) as string,
        fullName: 'นางบัวเรียน สมมุติ',
        age: { years: 86, basis: 'year' },
        houseNumber: '12/1',
        village: { code: VILLAGE, villageNumber: 1, name: 'บ้านซ้ำหนึ่ง' },
        responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_A_ID, name: 'รพ.สต.ซ้ำเอ' },
        registrationStatus: 'active',
        vitalStatus: 'alive',
      },
    ]);
    expect(found.elsewhere).toEqual([]);
    expect((await myPeople(UNIT_A)).map((person) => person.fullName)).not.toContain(
      'นางบัวเรียม สมมุติ',
    );
    // The one it may be opens from there.
    const page = await read(`${REGISTRY}/people/${found.people[0]?.handle}`, UNIT_A);
    expect(page.status).toBe(200);
  });
});

interface OpenItem {
  kind: string;
  opened?: { at: string; by: string | null };
  mayBe?: { handle: string; fullName: string }[];
  outOfReach?: boolean;
}

async function openItems(handle: string, headers: Record<string, string>) {
  const response = await read(`${REGISTRY}/people/${handle}`, headers);
  expect(response.status).toBe(200);
  return ((await response.json()) as { person: { openItems: OpenItem[] } }).person.openItems;
}

describe('registering anyway (#1 story 72)', () => {
  it('saves the Person and flags them, in the list and on their page, with who they may be', async () => {
    await register(UNIT_A, minimum('นางจันตี ทดสอบธง', { year: 1941 }));
    const again = minimum('นางจันดี ทดสอบธง', { year: 1941 });
    const { seen } = await possibleDuplicates(await attempt(UNIT_A, again));

    const handle = await register(UNIT_A, { ...again, registerAnyway: { seen } });

    const people = await myPeople(UNIT_A);
    const flagOf = (fullName: string) =>
      people.find((person) => person.fullName === fullName)?.possibleDuplicate;
    expect(flagOf('นางจันดี ทดสอบธง')).toBe(true);
    // The one already registered keeps its record, unflagged and unmerged.
    expect(flagOf('นางจันตี ทดสอบธง')).toBe(false);
    expect(await openItems(handle, UNIT_A)).toEqual([
      {
        kind: 'possible_duplicate',
        opened: { at: new Date(NOW).toISOString(), by: 'บัญชีสมมติ duplicates-unit-a' },
        mayBe: [
          expect.objectContaining({
            handle: expect.any(String) as string,
            fullName: 'นางจันตี ทดสอบธง',
            houseNumber: '12/1',
            age: { years: 85, basis: 'year' },
          }) as unknown,
        ],
        outOfReach: false,
      },
    ]);
  });
});

describe('a possible duplicate held by another unit (#1 story 73)', () => {
  it('tells only which unit, and none of the Person, before and after registering anyway', async () => {
    await register(
      UNIT_B,
      minimum('นายคำปัน ต่างหน่วย', {
        year: 1942,
        dwelling: { houseNumber: '77/7', villageCode: OTHER_VILLAGE },
      }),
    );
    const mine = minimum('นายคำปัง ต่างหน่วย', { year: 1942 });

    const response = await attempt(UNIT_A, mine);
    const text = await response.clone().text();
    const found = await possibleDuplicates(response);

    expect(found).toEqual({
      people: [],
      elsewhere: [{ kind: 'unit', serviceUnitId: UNIT_B_ID, name: 'รพ.สต.ซ้ำบี' }],
      seen: expect.any(String) as string,
    });
    for (const secret of ['คำปัน', '77/7', OTHER_VILLAGE, '2485', '1942']) {
      expect(text).not.toContain(secret);
    }

    const handle = await register(UNIT_A, { ...mine, registerAnyway: { seen: found.seen } });
    const page = await read(`${REGISTRY}/people/${handle}`, UNIT_A);
    expect(await page.text()).not.toContain('คำปัน');
    expect(await openItems(handle, UNIT_A)).toMatchObject([
      { kind: 'possible_duplicate', mayBe: [], outOfReach: true },
    ]);
  });

  it('names each unit once, and says when the Person is Unassigned', async () => {
    for (const responsibleUnit of [
      { kind: 'unit', serviceUnitId: UNIT_B_ID },
      { kind: 'unassigned' },
    ]) {
      const body = minimum('นางปี๋ หลายหน่วย', { year: 1943, responsibleUnit });
      const first = await attempt(DHO, body);
      if (first.status === 201) continue;
      const { seen } = await possibleDuplicates(first);
      await register(DHO, { ...body, registerAnyway: { seen } });
    }
    const twice = minimum('นางปี๋ หลายหน่วย', { year: 1943 });
    const { seen } = await possibleDuplicates(await attempt(UNIT_B, twice));
    await register(UNIT_B, { ...twice, registerAnyway: { seen } });

    const { people, elsewhere } = await possibleDuplicates(await attempt(UNIT_A, twice));

    expect(people).toEqual([]);
    expect(elsewhere).toHaveLength(2);
    expect(elsewhere).toEqual(
      expect.arrayContaining([
        { kind: 'unit', serviceUnitId: UNIT_B_ID, name: 'รพ.สต.ซ้ำบี' },
        { kind: 'unassigned' },
      ]),
    );
  });

  it('goes to the District Health Office as a case that names both, once registered', async () => {
    const countOf = async () => {
      const response = await read(`${REGISTRY}/work-queues/counts`, DHO);
      expect(response.status).toBe(200);
      return ((await response.json()) as { possibleDuplicates: { open: number } })
        .possibleDuplicates.open;
    };
    await register(UNIT_B, minimum('นายอินถา ส่งเรื่อง', { year: 1944 }));
    const mine = minimum('นายอินทา ส่งเรื่อง', { year: 1944 });
    const before = await countOf();

    const { seen } = await possibleDuplicates(await attempt(UNIT_A, mine));
    // Shown but not registered yet: there is no second Person to compare.
    expect(await countOf()).toBe(before);
    await register(UNIT_A, { ...mine, registerAnyway: { seen } });

    expect(await countOf()).toBe(before + 1);
    const listed = (await myPeople(DHO)).find((person) => person.fullName === 'นายอินทา ส่งเรื่อง');
    expect(await openItems(String(listed?.handle), DHO)).toMatchObject([
      { kind: 'possible_duplicate', mayBe: [{ fullName: 'นายอินถา ส่งเรื่อง' }] },
    ]);
  });
});

/** Whether registering `second` after `first` is stopped as a possible duplicate. */
async function meets(first: unknown, second: unknown) {
  await register(UNIT_A, first);
  const response = await attempt(UNIT_A, second);
  if (response.status === 201) return false;
  await possibleDuplicates(response);
  return true;
}

/**
 * The similarity measure (Product Owner, 2026-12-16). Given and family name are compared
 * apart, without Name Title or tone marks, and may differ by no letter up to 3 letters
 * long, one up to 7, two from 8. A part that is not recorded rules nothing out.
 */
describe('how similar two Thai names must be (Spec #1, Duplicate Detection)', () => {
  // Each pair has a birth year of its own, so no pair meets another.
  it.each(
    [
      ['the same name', 'นางสมพร คงทดสอบ', 'นางสมพร คงทดสอบ', true],
      ['another Name Title', 'นางสาวสมพร คงทดสอบ', 'นางสมพร คงทดสอบ', true],
      ['a title set apart by a space', 'นาง สมพร คงทดสอบ', 'สมพร คงทดสอบ', true],
      ['a shortened title', 'น.ส.สมพร คงทดสอบ', 'นางสาวสมพร คงทดสอบ', true],
      ['a given name that begins like a title', 'นางนวล คงทดสอบ', 'นางสาวนางนวล คงทดสอบ', true],
      ['other tone marks', 'นายก้อน คงทดสอบ', 'นายก่อน คงทดสอบ', true],
      ['a silent mark left out', 'นายสุรศักดิ์ คงทดสอบ', 'นายสุรศักดิ คงทดสอบ', true],
      ['more spaces', 'นายสุรศักดิ์   คงทดสอบ ', 'นายสุรศักดิ์ คงทดสอบ', true],
      ['sara am typed as two letters', 'นายคำมา คงทดสอบ', 'นายคํามา คงทดสอบ', true],
      ['sara ae typed as two letters', 'นางแสงดาว คงทดสอบ', 'นางเเสงดาว คงทดสอบ', true],
      ['one letter in a name of eight', 'นางบัวเรียน คงทดสอบ', 'นางบัวเรียม คงทดสอบ', true],
      ['two letters in a name of eight', 'นางบัวเรียน คงทดสอบ', 'นางบัวเขียม คงทดสอบ', true],
      ['four letters in a name of eight', 'นางบุญเรือน คงทดสอบ', 'นางบุญเลียง คงทดสอบ', false],
      ['one letter in a name of seven', 'นางกานดารา คงทดสอบ', 'นางกานดาลา คงทดสอบ', true],
      ['two letters in a name of seven', 'นางกานดารา คงทดสอบ', 'นางกานบาลา คงทดสอบ', false],
      ['two letters in a name of eight', 'นางบัวเรียน คงทดสอบ', 'นางบัวเขียง คงทดสอบ', true],
      ['three letters in a name of eight', 'นางบัวเรียน คงทดสอบ', 'นางปัวเขียง คงทดสอบ', false],
      ['a family name one letter off', 'นางสมพร คงทดสอบ', 'นางสมพร คงทดสอง', true],
      ['a title shortened without its last dot', 'น.ส สมพร คงทดสอบ', 'นางสาวสมพร คงทดสอบ', true],
      ['a title shortened with one dot', 'นส.สมพร คงทดสอบ', 'นางสาวสมพร คงทดสอบ', true],
      ["a boy's title shortened with one dot", 'ดช.สมพร คงทดสอบ', 'เด็กชายสมพร คงทดสอบ', true],
      ['one letter in a name of five', 'นางทองดี คงทดสอบ', 'นางทองมี คงทดสอบ', true],
      ['two letters in a name of six', 'นายสมชาย คงทดสอบ', 'นายสมหมาย คงทดสอบ', false],
      ['one letter in a name of three', 'นางแดง คงทดสอบ', 'นางแตง คงทดสอบ', false],
      ['another family name', 'นางสมพร คงทดสอบ', 'นางสมพร ใจสมมุติ', false],
      ['a family name not recorded', 'นางสมพร คงทดสอบ', 'นางสมพร', true],
      ['a title with no name after it', 'นางสาว สมพร คงทดสอบ', 'นางสาว', true],
      ['a given name that goes on from a title', 'นางสาวิตรี คงทดสอบ', 'สาวิตรี คงทดสอบ', true],
    ].map((row, index) => [...row, 1890 + index] as [string, string, string, boolean, number]),
  )('compares %s', async (_what, one, other, similar, year) => {
    expect(await meets(minimum(one, { year }), minimum(other, { year }))).toBe(similar);
  });
});

describe('birth year and subdistrict (brief decision 2)', () => {
  const NAME = 'นางเกณฑ์ เทียบปีเกิด';
  it.each([
    [
      'the same year, in a full date',
      1911,
      { dateOfBirth: { precision: 'date', date: '1911-03-05' } },
      true,
    ],
    ['another year', 1912, { year: 1913 }, false],
    [
      'the same year in another subdistrict',
      1914,
      { year: 1914, village: ELSEWHERE_VILLAGE },
      false,
    ],
  ])('compares %s', async (_what, year, second, expected) => {
    expect(await meets(minimum(NAME, { year }), minimum(NAME, second))).toBe(expected);
  });

  it('does not rule out a match when either birth year is unknown', async () => {
    const [known, unknown] = ['นางเกณฑ์ รู้ปีเกิด', 'นางพิกุล ว่างปีเกิด'];

    expect(await meets(minimum(known, { year: 1915 }), minimum(known, { year: null }))).toBe(true);
    expect(await meets(minimum(unknown, { year: null }), minimum(unknown, { year: 1916 }))).toBe(
      true,
    );
  });

  it('compares the village of an existing house chosen for the new Person', async () => {
    const first = minimum('นายเกณฑ์ บ้านเดิม', { year: 1917 });
    await register(UNIT_A, first);
    const dwellings = await read(`${REGISTRY}/dwellings?village=${VILLAGE}`, UNIT_A);
    const { dwellings: houses } = (await dwellings.json()) as {
      dwellings: { handle: string; residents: string[] }[];
    };
    const home = houses.find((house) => house.residents.includes('นายเกณฑ์ บ้านเดิม'));

    const response = await attempt(UNIT_A, { ...first, dwelling: { handle: home?.handle } });

    expect((await possibleDuplicates(response)).people).toHaveLength(1);
  });
});

describe('a Person who left the working list may still be the same individual (ADR-0008)', () => {
  it.each([
    ['Deceased', 1920, { kind: 'vital', status: 'deceased' }, true],
    ['Moved Out', 1921, { kind: 'registration', status: 'moved_out' }, true],
    ['Inactive', 1922, { kind: 'registration', status: 'inactive' }, true],
    ['Registered in Error', 1923, { kind: 'registration', status: 'registered_in_error' }, false],
  ] as const)('compares one who is %s', async (what, year, status, expected) => {
    const name = `นายสถานะ ${what.replaceAll(' ', '')}`;
    await register(UNIT_A, minimum(name, { year }));
    await recordStatus(env.DB, name, status);

    const response = await attempt(UNIT_A, minimum(name, { year }));

    expect(response.status).toBe(expected ? 409 : 201);
    if (expected) {
      const [person] = (await possibleDuplicates(response)).people;
      expect([person?.registrationStatus, person?.vitalStatus]).toContain(status.status);
    }
  });
});

interface Entry {
  action: string;
  outcome: string;
  targetReference: string | null;
  reason: string | null;
  details: { list: string; filters: Record<string, unknown>; resultCount: number } | null;
}

/** The registry's Audit Log entries of one action, the newest first, as the Audit Viewer gives them. */
async function auditText(action: string) {
  const response = await post(`${BASE}/api/audit/search`, AUDITOR, {
    filters: { moduleId: 'registry', action },
  });
  expect(response.status).toBe(200);
  const text = await response.text();
  return { text, entries: (JSON.parse(text) as { entries: Entry[] }).entries };
}

describe('what was shown, and what was decided on it', () => {
  // Characterization: what was shown has been checked again since registering anyway was built.
  it('asks again when another possible duplicate was registered since', async () => {
    await register(UNIT_A, minimum('นางแก้วตา เพิ่มระหว่าง', { year: 1930 }));
    const mine = minimum('นางแก้วตา เพิ่มระหว่าง', { year: 1930 });
    const first = await possibleDuplicates(await attempt(UNIT_A, mine));
    const theirs = await possibleDuplicates(await attempt(UNIT_B, mine));
    await register(UNIT_B, { ...mine, registerAnyway: { seen: theirs.seen } });

    const second = await possibleDuplicates(
      await attempt(UNIT_A, { ...mine, registerAnyway: { seen: first.seen } }),
    );

    expect(second.elsewhere).toMatchObject([{ serviceUnitId: UNIT_B_ID }]);
    await register(UNIT_A, { ...mine, registerAnyway: { seen: second.seen } });
  });

  it('takes only the confirmation given for this very answer, in the session it was given to', async () => {
    const mine = minimum('นางกำไล ยืนยันเอง', { year: 1934 });
    const handle = await register(UNIT_A, mine);
    const first = await possibleDuplicates(await attempt(UNIT_A, mine));
    const page = await read(`${REGISTRY}/people/${handle}`, UNIT_A);
    const { dwelling } = ((await page.json()) as { person: { dwelling: { handle: string } } })
      .person;
    const house = await read(`${REGISTRY}/dwellings/${dwelling.handle}`, UNIT_A);
    const { residentsSeen } = ((await house.json()) as { dwelling: { residentsSeen: string } })
      .dwelling;
    const elsewhere = await possibleDuplicates(
      await attempt(as('duplicates-unit-a', 'session-2'), mine),
    );

    // Never the same twice, so nothing can be matched by comparing it.
    expect((await possibleDuplicates(await attempt(UNIT_A, mine))).seen).not.toBe(first.seen);
    for (const seen of [residentsSeen, elsewhere.seen, 'made-up']) {
      await possibleDuplicates(await attempt(UNIT_A, { ...mine, registerAnyway: { seen } }));
    }
    await register(UNIT_A, { ...mine, registerAnyway: { seen: first.seen } });
  });

  it('never saves the same Person twice unseen when two units register at once', async () => {
    const same = minimum('นางพร้อมกัน สองหน่วย', { year: 1935 });

    const answers = await Promise.all([attempt(UNIT_A, same), attempt(UNIT_B, same)]);

    expect(answers.map((response) => response.status).sort()).toEqual([201, 409]);
    const stopped = answers.find((response) => response.status === 409)!;
    expect((await possibleDuplicates(stopped)).elsewhere).toHaveLength(1);
  });

  it('raises one case for each Person the new one may be', async () => {
    const same = minimum('นางสามคน คนละเรื่อง', { year: 1936 });
    await register(UNIT_A, same);
    const one = await possibleDuplicates(await attempt(UNIT_A, same));
    await register(UNIT_A, { ...same, registerAnyway: { seen: one.seen } });
    const two = await possibleDuplicates(await attempt(UNIT_A, same));
    expect(two.people).toHaveLength(2);

    const handle = await register(UNIT_A, { ...same, registerAnyway: { seen: two.seen } });

    const [item] = await openItems(handle, UNIT_A);
    expect(item?.mayBe).toHaveLength(2);
  });

  it('records each registration stopped, whose record it met, and how many were shown, never a name', async () => {
    // Each at a moment of its own, so that its entries are the newest.
    const body = minimum('นางบันทึก พบคนซ้ำ', { year: 1931 });
    await post(`${REGISTRY}/people`, UNIT_A, body, at(NOW + 60_000));
    const [registered] = (await auditText('person.register')).entries;
    await possibleDuplicates(await post(`${REGISTRY}/people`, UNIT_A, body, at(NOW + 120_000)));

    const { entries, text } = await auditText('person.register');
    expect(registered?.outcome).toBe('granted');
    expect(entries[0]).toMatchObject({
      outcome: 'refused',
      reason: 'POSSIBLE_DUPLICATE',
      targetReference: registered?.targetReference,
    });
    const shown = await auditText('person.search');
    expect(shown.entries[0]).toMatchObject({
      outcome: 'granted',
      details: { list: 'possible-duplicates', filters: {}, resultCount: 1 },
    });
    expect(text + shown.text).not.toContain('พบคนซ้ำ');
  });

  // Characterization: a refusal is recorded before it is answered.
  it('shows nobody, and saves nothing, when the Audit Log cannot be written', async () => {
    const mine = minimum('นางบันทึก ไม่ได้', { year: 1932 });
    await register(UNIT_A, mine);

    const response = await post(`${REGISTRY}/people`, UNIT_A, mine, {
      ...at(NOW),
      auditSink: {
        statementFor: () => {
          throw new Error('synthetic audit failure');
        },
      },
    });

    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('บันทึก ไม่ได้');
  });
});

interface SearchResult {
  people: FoundPerson[];
  hasMore: boolean;
}

async function search(headers: Record<string, string>, query: unknown, now = NOW) {
  const response = await post(`${REGISTRY}/people/search`, headers, query, at(now));
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  return (await response.json()) as SearchResult;
}

const namesOf = ({ people }: SearchResult) => people.map((person) => person.fullName);

describe('registering begins with a search (#1 story 71)', () => {
  beforeAll(async () => {
    await register(UNIT_A, minimum('นางเรไร ค้นพบ', { year: 1925 }));
    await register(UNIT_A, minimum('นายเมฆา ค้นพบ', { year: 1926, village: ELSEWHERE_VILLAGE }));
    await register(UNIT_A, minimum('นายวายุ ค้นพบ', { year: null, village: ELSEWHERE_VILLAGE }));
    await register(UNIT_B, minimum('นางเรไร ของหน่วยอื่น', { year: 1925 }));
  });

  it.each([
    ['part of a given name', { name: 'เรไ' }, ['นางเรไร ค้นพบ']],
    ['a name typed with a slip', { name: 'นางเมคา ค้นพบ' }, ['นายเมฆา ค้นพบ']],
    ['the family name alone', { name: 'ค้นพบ' }, ['นางเรไร ค้นพบ', 'นายวายุ ค้นพบ', 'นายเมฆา ค้นพบ']],
    ['a name and a village', { name: 'ค้นพบ', village: VILLAGE }, ['นางเรไร ค้นพบ']],
    // The one whose birth year is unknown may be the one looked for, so comes after.
    ['a name and a birth year', { name: 'ค้นพบ', birthYear: 1926 }, ['นายเมฆา ค้นพบ', 'นายวายุ ค้นพบ']],
    [
      'a birth year and a village',
      { birthYear: 1926, village: ELSEWHERE_VILLAGE },
      ['นายเมฆา ค้นพบ', 'นายวายุ ค้นพบ'],
    ],
    ['a name nobody has', { name: 'ไม่มีใครชื่อนี้เลย' }, []],
  ])('finds who is in my scope by %s', async (_what, query, names) => {
    expect(namesOf(await search(UNIT_A, query))).toEqual(names);
  });

  it('opens each Person found, and says nothing of one at another unit', async () => {
    const mine = await search(UNIT_A, { name: 'เรไร' });
    const office = await search(DHO, { name: 'เรไร' });

    expect((await read(`${REGISTRY}/people/${mine.people[0]?.handle}`, UNIT_A)).status).toBe(200);
    expect(JSON.stringify(mine)).not.toContain('รพ.สต.ซ้ำบี');
    expect(namesOf(office)).toEqual(['นางเรไร ของหน่วยอื่น', 'นางเรไร ค้นพบ']);
  });

  it.each([
    ['Registered in Error', { kind: 'registration', status: 'registered_in_error' }],
    ['Deceased', { kind: 'vital', status: 'deceased' }],
  ] as const)('finds one who is %s, with the status shown', async (what, status) => {
    const name = `นางค้นสถานะ ${what.replaceAll(' ', '')}`;
    await register(UNIT_A, minimum(name, { year: 1927, village: ELSEWHERE_VILLAGE }));
    await recordStatus(env.DB, name, status);

    const [person] = (await search(UNIT_A, { name })).people;

    expect([person?.registrationStatus, person?.vitalStatus]).toContain(status.status);
  });

  it('gives the first twenty, and says when there are more', async () => {
    const thai = 'กขคงจฉชซฌญฎฏฐฑฒณดตถทธ';
    for (const letter of thai) {
      await register(
        UNIT_A,
        minimum(`นาง${letter.repeat(4)} มากกว่าหน้า`, { year: 1928, village: ELSEWHERE_VILLAGE }),
      );
    }

    const found = await search(UNIT_A, { name: 'มากกว่าหน้า' });

    expect(found.people).toHaveLength(20);
    expect(found.hasMore).toBe(true);
    expect((await search(UNIT_A, { name: 'เรไร' })).hasMore).toBe(false);
  });

  it('records the search, what it was by and how many it found, never the name', async () => {
    await search(UNIT_A, { name: 'เรไร', birthYear: 1925, village: VILLAGE }, NOW + 180_000);

    const { entries, text } = await auditText('person.search');

    expect(entries[0]).toMatchObject({
      outcome: 'granted',
      details: {
        list: 'people-search',
        filters: { by: 'name,birthYear,village', village: VILLAGE },
        resultCount: 1,
      },
    });
    expect(text).not.toContain('เรไร');
  });

  it.each([
    ['nothing to look for', UNIT_A, {}, 400],
    ['a blank name', UNIT_A, { name: '  ' }, 400],
    ['a role that reaches no Person', ADMIN, { name: 'เรไร' }, 403],
  ])('refuses %s', async (_what, headers, query, status) => {
    const response = await post(`${REGISTRY}/people/search`, headers, query);

    expect(response.status).toBe(status);
  });
});
