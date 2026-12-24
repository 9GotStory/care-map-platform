import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp, type AppDependencies } from './app';
import { MODULES } from './modules';
import { aliasStatements } from './modules/registry/aliases/alias-repository';
import { registryModule } from './modules/registry/manifest';
import { seedAccount } from './test/accounts';
import { exampleModule } from './test/example-module';
import { activateModule } from './test/modules';
import { mergeAway, named, recordedIdOf, recordStatus, registeringAnyway } from './test/registry';

/**
 * The registry's alias model (#113): a merged-away Person ID or Dwelling ID leads to the one
 * that stands. Asked through the Public Contract by the test-only example Module, over the
 * Worker HTTP API against Local D1. No merge workflow exists until #61 and #63, so aliases are
 * made by the registry's own operation. Synthetic Data only (ADR-0018).
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const EXAMPLE = `${BASE}/api/modules/example`;
const NOW = Date.parse('2026-12-14T03:00:00.000Z');

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000113a1';

const as = (subject: string) => ({ 'X-Test-Identity': `test|${subject}`, 'X-Test-Session': 's1' });
const ADMIN = as('alias-admin');
const UNIT_A = as('alias-unit-a');
const UNIT_B = as('alias-unit-b');

const UNIT_A_ID = 'SU-T113-A';
const UNIT_B_ID = 'SU-T113-B';
const SUBDISTRICT = '990113';
const VILLAGE = '99011301';
const OTHER_VILLAGE = '99011302';

const dependencies: AppDependencies = {
  now: () => NOW,
  modules: [...MODULES, exampleModule],
};

function post(url: string, headers: Record<string, string>, body: unknown) {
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
  createApp(dependencies).request(url, { headers }, env);

/** Registers the minimum for a Person (#12) at a new Dwelling, and returns their handle. */
async function register(
  headers: Record<string, string>,
  fullName: string,
  villageCode: string = VILLAGE,
  location?: unknown,
) {
  const response = await registeringAnyway((body) => post(`${REGISTRY}/people`, headers, body), {
    ...named(fullName),
    sex: 'female',
    dateOfBirth: { precision: 'year', year: 1950 },
    dwelling: { houseNumber: '113/1', villageCode, ...(location ? { location } : {}) },
    nationalId: { answer: 'reason', reason: 'no_card' },
    adl: { totalScore: 3, carriedOutOn: '2026-12-13' },
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { handle: string }).handle;
}

/** A handle of the Dwelling a Person lives at, as the registry's own person page gives it. */
async function dwellingOf(handle: string, headers: Record<string, string>) {
  const response = await read(`${REGISTRY}/people/${handle}`, headers);
  expect(response.status).toBe(200);
  return ((await response.json()) as { person: { dwelling: { handle: string } } }).person.dwelling
    .handle;
}

/** What one batched query of the Public Contract answers, by handle, for the Persons found. */
async function batch(query: string, headers: Record<string, string>, handles: string[]) {
  const response = await read(
    `${EXAMPLE}/people/batch/${query}?handles=${handles.join(',')}`,
    headers,
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { results: Record<string, unknown>[] }).results;
}

/** The batched queries that say something of a Person, by the name the example Module's route takes. */
const BATCHED = [
  'states',
  'summaries',
  'dwellings',
  'dwelling-locations',
  'responsible-units',
  'memberships',
  'device-dependencies',
  'device-entries',
  'statuses',
  'care-network-contact',
  'open-items',
] as const;

beforeAll(async () => {
  await seedAccount(env.DB, {
    userId: ADMIN_ID,
    displayName: 'ผู้ดูแลระบบ นามแฝง',
    status: 'approved',
    issuer: 'test',
    subject: 'alias-admin',
    roles: [{ role: 'system_administrator' }],
  });
  for (const [userId, subject, serviceUnitId] of [
    ['0b9f6a2e-0000-4000-8000-0000000113a2', 'alias-unit-a', UNIT_A_ID],
    ['0b9f6a2e-0000-4000-8000-0000000113a3', 'alias-unit-b', UNIT_B_ID],
  ] as const) {
    await seedAccount(env.DB, {
      userId,
      displayName: `เจ้าหน้าที่ ${subject}`,
      status: 'approved',
      issuer: 'test',
      subject,
      roles: [{ role: 'service_unit_staff', serviceUnitId }],
    });
  }
  for (const manifest of [registryModule, exampleModule]) {
    await activateModule(
      env.DB,
      manifest.moduleId,
      manifest.processingDeclaration.version,
      ADMIN_ID,
    );
  }
  for (const [path, body] of [
    ['/subdistricts', { code: SUBDISTRICT, name: 'ตำบลนามแฝง' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 1, name: 'บ้านนามแฝงหนึ่ง' }],
    ['/villages', { subdistrictCode: SUBDISTRICT, villageNumber: 2, name: 'บ้านนามแฝงสอง' }],
    [
      '/service-units',
      { serviceUnitId: UNIT_A_ID, name: 'รพ.สต.นามแฝงเอ', kind: 'health_promoting_hospital' },
    ],
    [
      '/service-units',
      { serviceUnitId: UNIT_B_ID, name: 'สสช.นามแฝงบี', kind: 'community_health_station' },
    ],
  ] as const) {
    expect((await post(`${REGISTRY}/master-data${path}`, ADMIN, body)).status).toBe(201);
  }
});

describe('a merged-away ID leads to the one that stands (BEH-018, #1 story 119, #113)', () => {
  it('answers a merged-away Person ID for the Canonical Person ID, and says it is an alias', async () => {
    const mergedAway = await register(UNIT_A, 'นางสมมติ ถูกรวมหนึ่ง');
    const canonical = await register(UNIT_A, 'นางสมมติ ยืนอยู่หนึ่ง');
    await recordStatus(env.DB, 'นางสมมติ ยืนอยู่หนึ่ง', { kind: 'vital', status: 'unknown' });
    const canonicalId = await mergeAway(env.DB, 'person', 'นางสมมติ ถูกรวมหนึ่ง', 'นางสมมติ ยืนอยู่หนึ่ง');

    expect(await batch('states', UNIT_A, [mergedAway, canonical])).toEqual([
      {
        handle: mergedAway,
        aliasOf: canonicalId,
        registrationStatus: 'active',
        vitalStatus: 'unknown',
      },
      { handle: canonical, registrationStatus: 'active', vitalStatus: 'unknown' },
    ]);
  });

  // Characterization: batched() resolves aliases for every query alike.
  it.each(BATCHED)('the %s query answers it as it answers the Canonical one', async (query) => {
    const mergedAway = await register(UNIT_A, `นางสมมติ ถูกรวม ${query}`);
    const canonical = await register(UNIT_A, `นางสมมติ ยืนอยู่ ${query}`);
    const aliasOf = await mergeAway(
      env.DB,
      'person',
      `นางสมมติ ถูกรวม ${query}`,
      `นางสมมติ ยืนอยู่ ${query}`,
    );

    const [answer] = await batch(query, UNIT_A, [canonical]);

    expect(answer).toBeDefined();
    expect(answer).not.toHaveProperty('aliasOf');
    expect(await batch(query, UNIT_A, [mergedAway])).toEqual([
      { ...answer, handle: mergedAway, aliasOf },
    ]);
  });

  // Characterization: the scope is applied to the Canonical Person ID, inside the query.
  it('answers nothing of it, not even that it is an alias, when the one that stands is out of reach', async () => {
    const mergedAway = await register(UNIT_A, 'นางสมมติ ถูกรวมข้ามหน่วย');
    await register(UNIT_B, 'นางสมมติ ยืนอยู่หน่วยบี');
    await mergeAway(env.DB, 'person', 'นางสมมติ ถูกรวมข้ามหน่วย', 'นางสมมติ ยืนอยู่หน่วยบี');

    for (const query of BATCHED) expect(await batch(query, UNIT_A, [mergedAway])).toEqual([]);
  });

  it('gives the Canonical Person ID of each Person asked about, their own when it stands', async () => {
    const mergedAway = await register(UNIT_A, 'นางสมมติ ถูกรวมหาไอดี');
    const canonical = await register(UNIT_A, 'นางสมมติ ยืนอยู่หาไอดี');
    const canonicalPersonId = await mergeAway(
      env.DB,
      'person',
      'นางสมมติ ถูกรวมหาไอดี',
      'นางสมมติ ยืนอยู่หาไอดี',
    );

    expect(await batch('canonical-persons', UNIT_A, [mergedAway, canonical])).toEqual([
      { handle: mergedAway, canonicalPersonId },
      { handle: canonical, canonicalPersonId },
    ]);
  });

  it('gives every Person ID that what is known of a Person may be recorded under (#38)', async () => {
    const [first, second, standing, alone] = [
      'นางสมมติ ไอดีแรก',
      'นางสมมติ ไอดีสอง',
      'นางสมมติ ไอดีที่ยืนอยู่',
      'นางสมมติ ไอดีเดียว',
    ] as const;
    const handles = [];
    for (const name of [first, standing, alone]) handles.push(await register(UNIT_A, name));
    await register(UNIT_A, second);
    // The first leads to the one that stands by a later merge, as the second does by its own.
    await mergeAway(env.DB, 'person', first, second);
    await mergeAway(env.DB, 'person', second, standing);
    const idOf = (name: string) => recordedIdOf(env.DB, 'person', name);
    const all = await Promise.all([first, second, standing].map(idOf));

    const answers = await batch('recorded-ids', UNIT_A, handles);

    expect(answers.map(({ recordedIds }) => [...(recordedIds as string[])].sort())).toEqual([
      all.toSorted(),
      all.toSorted(),
      [await idOf(alone)],
    ]);
    expect(await batch('recorded-ids', UNIT_B, handles)).toEqual([]);
  });

  it('gives the Dwelling that stands for each Dwelling asked about, itself when it stands', async () => {
    const away = await dwellingOf(await register(UNIT_A, 'นางสมมติ บ้านถูกรวมหาไอดี'), UNIT_A);
    const kept = await dwellingOf(await register(UNIT_A, 'นางสมมติ บ้านยืนอยู่หาไอดี'), UNIT_A);
    const awayId = await recordedIdOf(env.DB, 'dwelling', 'นางสมมติ บ้านถูกรวมหาไอดี');
    const standingDwellingId = await mergeAway(
      env.DB,
      'dwelling',
      'นางสมมติ บ้านถูกรวมหาไอดี',
      'นางสมมติ บ้านยืนอยู่หาไอดี',
    );

    const response = await read(`${EXAMPLE}/dwellings/standing?handles=${away},${kept}`, UNIT_A);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      dwellings: [
        { dwellingId: awayId, standingDwellingId },
        { dwellingId: standingDwellingId, standingDwellingId },
      ],
    });
  });

  // Characterization: the call is bounded and scoped as every other is.
  it('refuses more Dwellings than the contract answers at once, and leaves out one out of reach', async () => {
    const home = await dwellingOf(await register(UNIT_A, 'นางสมมติ บ้านร้าง'), UNIT_A);
    const asked = (handles: string[]) =>
      read(`${EXAMPLE}/dwellings/standing?handles=${handles.join(',')}`, UNIT_A);
    expect((await asked(Array<string>(101).fill(home))).status).toBe(400);

    // A Dwelling is reached through someone in scope who lives there now: here, nobody any more.
    await recordStatus(env.DB, 'นางสมมติ บ้านร้าง', { kind: 'registration', status: 'inactive' });

    expect(await (await asked([home])).json()).toEqual({ dwellings: [] });
  });
});

/** The names of the Persons the example Module finds in a village through the Public Contract. */
async function namesInVillage(headers: Record<string, string>, village: string) {
  const response = await read(`${EXAMPLE}/people?village=${village}&page=1&size=100`, headers);
  expect(response.status).toBe(200);
  const { people } = (await response.json()) as { people: { handle: string }[] };
  const summaries = await batch(
    'summaries',
    headers,
    people.map(({ handle }) => handle),
  );
  return summaries.map(({ fullName }) => fullName);
}

describe('a Person whose Residence was recorded at a merged-away Dwelling (#1 story 119, #113)', () => {
  it('lives at the Dwelling that stands, for every query that asks where', async () => {
    const person = await register(UNIT_A, 'นางสมมติ อยู่บ้านถูกรวม');
    const standsAt = { latitude: 0.07, longitude: 0.08 };
    const neighbour = await register(UNIT_A, 'นางสมมติ อยู่บ้านยืนอยู่', OTHER_VILLAGE, {
      state: 'unverified',
      ...standsAt,
    });
    const dwellingId = await mergeAway(
      env.DB,
      'dwelling',
      'นางสมมติ อยู่บ้านถูกรวม',
      'นางสมมติ อยู่บ้านยืนอยู่',
    );

    const [home, neighbours] = await batch('dwellings', UNIT_A, [person, neighbour]);
    expect(home).toEqual({ ...neighbours, handle: person });
    expect(home).toMatchObject({ dwellingId, villageCode: OTHER_VILLAGE });
    expect(await batch('summaries', UNIT_A, [person])).toMatchObject([
      { village: { code: OTHER_VILLAGE } },
    ]);
    expect(await batch('dwelling-locations', UNIT_A, [person])).toEqual([
      { handle: person, location: { ...standsAt, state: 'unverified' } },
    ]);
    expect(await namesInVillage(UNIT_A, OTHER_VILLAGE)).toContain('นางสมมติ อยู่บ้านถูกรวม');
    expect(await namesInVillage(UNIT_A, VILLAGE)).not.toContain('นางสมมติ อยู่บ้านถูกรวม');
  });
});

describe('open Data Quality Review items after a merge (#1 story 119, #113)', () => {
  it('raised about the merged-away Dwelling, are open about everyone at the one that stands', async () => {
    // Outside every configured subdistrict boundary, so the village is questioned.
    const questioned = { state: 'unverified', latitude: 0.05, longitude: 0.05 };
    const moved = await register(UNIT_A, 'นางสมมติ รายการบ้านถูกรวม', VILLAGE, questioned);
    const neighbour = await register(UNIT_A, 'นางสมมติ รายการบ้านยืนอยู่');
    await mergeAway(env.DB, 'dwelling', 'นางสมมติ รายการบ้านถูกรวม', 'นางสมมติ รายการบ้านยืนอยู่');

    const items = [expect.objectContaining({ itemType: 'village_location_mismatch' })];
    expect(await batch('open-items', UNIT_A, [moved, neighbour])).toEqual([
      { handle: moved, items },
      { handle: neighbour, items },
    ]);
  });
});

describe('a Primary Caregiver linked by a merged-away Person ID (#16, #113)', () => {
  /** Registers someone whose Primary Caregiver is a registered Person, and gives their handle. */
  async function caredForBy(name: string, caregiver: string) {
    const people = `${REGISTRY}/people`;
    const cared = await register(UNIT_A, name);
    const linked = await register(UNIT_A, caregiver);
    const added = await post(`${people}/${cared}/caregivers`, UNIT_A, {
      who: { person: linked },
      role: 'child',
      primary: true,
    });
    expect(added.status).toBe(201);
    return cared;
  }
  async function addNumber(person: string, headers: Record<string, string>, number: string) {
    const added = await post(`${REGISTRY}/people/${person}/contact-numbers`, headers, {
      owner: { kind: 'person' },
      number,
    });
    expect(added.status).toBe(201);
  }

  it('is who stands for them: their name, and the numbers in use now', async () => {
    const cared = await caredForBy('นางสมมติ มีผู้ดูแลถูกรวม', 'นางสมมติ ผู้ดูแลถูกรวม');
    const canonical = await register(UNIT_A, 'นางสมมติ ผู้ดูแลยืนอยู่');
    await addNumber(canonical, UNIT_A, '0810000113');
    await mergeAway(env.DB, 'person', 'นางสมมติ ผู้ดูแลถูกรวม', 'นางสมมติ ผู้ดูแลยืนอยู่');

    expect(await batch('care-network-contact', UNIT_A, [cared])).toMatchObject([
      {
        primaryCaregiver: {
          name: 'นางสมมติ ผู้ดูแลยืนอยู่',
          role: 'child',
          contactNumbers: ['0810000113'],
        },
      },
    ]);
  });

  it('keeps back their numbers when who stands for them is out of reach', async () => {
    const cared = await caredForBy('นางสมมติ มีผู้ดูแลข้ามหน่วย', 'นางสมมติ ผู้ดูแลถูกรวมข้าม');
    const canonical = await register(UNIT_B, 'นางสมมติ ผู้ดูแลหน่วยบี');
    await addNumber(canonical, UNIT_B, '0820000113');
    await mergeAway(env.DB, 'person', 'นางสมมติ ผู้ดูแลถูกรวมข้าม', 'นางสมมติ ผู้ดูแลหน่วยบี');

    expect(await batch('care-network-contact', UNIT_A, [cared])).toMatchObject([
      { primaryCaregiver: { name: 'นางสมมติ ผู้ดูแลหน่วยบี', contactNumbers: [] } },
    ]);
  });
});

describe('Persons by area after a merge (#1 story 119, #113)', () => {
  it('names one individual once, by the Canonical Person ID', async () => {
    await register(UNIT_A, 'นางสมมติ พื้นที่ถูกรวม');
    await register(UNIT_A, 'นางสมมติ พื้นที่ยืนอยู่');
    await mergeAway(env.DB, 'person', 'นางสมมติ พื้นที่ถูกรวม', 'นางสมมติ พื้นที่ยืนอยู่');

    const found = (await namesInVillage(UNIT_A, VILLAGE)).filter((name) =>
      String(name).startsWith('นางสมมติ พื้นที่'),
    );

    expect(found).toEqual(['นางสมมติ พื้นที่ยืนอยู่']);
  });
});

describe('recording an alias (#1 story 119, #113)', () => {
  const canonicalOf = async (handle: string) =>
    (await batch('canonical-persons', UNIT_A, [handle]))[0]?.canonicalPersonId;

  it.each([
    ['person', 'canonical-persons', 'canonicalPersonId'],
    ['dwelling', 'dwellings', 'dwellingId'],
  ] as const)(
    'for a %s, leads in one step to the one that stands, when the one it led to is merged away later',
    async (kind, query, key) => {
      const [one, two, three] = ['หนึ่ง', 'สอง', 'สาม'].map(
        (which) => `นางสมมติ ทอด${which} ${kind}`,
      ) as [string, string, string];
      const handles = [await register(UNIT_A, one), await register(UNIT_A, two)];
      await register(UNIT_A, three);
      await mergeAway(env.DB, kind, one, two);

      const last = await mergeAway(env.DB, kind, two, three);

      const answers = await batch(query, UNIT_A, handles);
      expect(answers.map((answer) => answer[key])).toEqual([last, last]);
    },
  );

  it('keeps the merge each alias came from, when it was recorded and by whom', async () => {
    await register(UNIT_A, 'นางสมมติ ที่มาถูกรวม');
    await register(UNIT_A, 'นางสมมติ ที่มายืนอยู่');
    const mergedAwayId = await recordedIdOf(env.DB, 'person', 'นางสมมติ ที่มาถูกรวม');
    const standingId = await recordedIdOf(env.DB, 'person', 'นางสมมติ ที่มายืนอยู่');
    const merge = { mergeId: 'merge-113', at: '2026-12-14T04:00:00.000Z', by: 'steward-113' };

    await env.DB.batch(
      aliasStatements(env.DB, { kind: 'person', mergedAwayId, standingId, ...merge }),
    );

    // Read from the table: nothing shows an alias's merge until #61 brings the merge itself.
    const { results } = await env.DB.prepare(
      `SELECT standing_id AS standingId, merge_id AS mergeId, recorded_at AS at, recorded_by AS by
         FROM registry_alias WHERE alias_id = ?`,
    )
      .bind(mergedAwayId)
      .all();
    expect(results).toEqual([{ standingId, ...merge }]);
  });

  it.each(['person', 'dwelling'] as const)(
    'is refused for a %s that leads to an alias, to itself, or that was merged away already',
    async (kind) => {
      const [away, standing, other] = ['ถูกรวม', 'ยืนอยู่', 'อื่น'].map(
        (which) => `นางสมมติ กติกา${which} ${kind}`,
      ) as [string, string, string];
      const handle = await register(UNIT_A, away);
      for (const name of [standing, other]) await register(UNIT_A, name);
      await mergeAway(env.DB, kind, away, standing);
      const before = await batch('dwellings', UNIT_A, [handle]);

      await expect(mergeAway(env.DB, kind, other, away)).rejects.toThrow(
        /never leads to another alias/,
      );
      await expect(mergeAway(env.DB, kind, other, other)).rejects.toThrow(/CHECK constraint/);
      await expect(mergeAway(env.DB, kind, away, other)).rejects.toThrow(/UNIQUE constraint/);

      expect(await batch('dwellings', UNIT_A, [handle])).toEqual(before);
    },
  );

  it('is never edited or removed', async () => {
    const mergedAway = await register(UNIT_A, 'นางสมมติ แก้ไม่ได้');
    await register(UNIT_A, 'นางสมมติ ลบไม่ได้');
    const canonicalId = await mergeAway(env.DB, 'person', 'นางสมมติ แก้ไม่ได้', 'นางสมมติ ลบไม่ได้');

    for (const change of [
      "UPDATE registry_alias SET standing_id = 'another'",
      'DELETE FROM registry_alias',
    ]) {
      await expect(env.DB.prepare(change).run()).rejects.toThrow(/append-only/);
    }

    expect(await canonicalOf(mergedAway)).toBe(canonicalId);
  });

  // Characterization: an alias is one row of its own, and writes nothing else.
  it('rewrites no fact: the merged-away record reads as it did, under its own ID', async () => {
    const mergedAway = await register(UNIT_A, 'นางสมมติ ข้อเท็จจริงถูกรวม');
    await register(UNIT_A, 'นางสมมติ ข้อเท็จจริงยืนอยู่');
    const recorded = async () => {
      const page = await read(`${REGISTRY}/people/${mergedAway}`, UNIT_A);
      const { person } = (await page.json()) as { person: Record<string, unknown> };
      return { fullName: person.fullName, adl: person.adl, recordedStamps: person.recorded };
    };
    const before = await recorded();
    const id = await recordedIdOf(env.DB, 'person', 'นางสมมติ ข้อเท็จจริงถูกรวม');

    await mergeAway(env.DB, 'person', 'นางสมมติ ข้อเท็จจริงถูกรวม', 'นางสมมติ ข้อเท็จจริงยืนอยู่');

    expect(before.fullName).toBe('นางสมมติ ข้อเท็จจริงถูกรวม');
    expect(await recorded()).toEqual(before);
    expect(await recordedIdOf(env.DB, 'person', 'นางสมมติ ข้อเท็จจริงถูกรวม')).toBe(id);
  });
});

describe('nothing is merged by itself (BEH-018, ADR-0006)', () => {
  // Characterization: a likely duplicate is flagged for the office, as since #14.
  it('two Persons alike in every fact, at one address, stay two, each standing for themselves', async () => {
    const alike = [
      await register(UNIT_A, 'นางสมมติ เหมือนกันทุกอย่าง'),
      await register(UNIT_A, 'นางสมมติ เหมือนกันทุกอย่าง'),
    ];

    const persons = await batch('canonical-persons', UNIT_A, alike);
    const dwellings = await batch('dwellings', UNIT_A, alike);

    expect(new Set(persons.map(({ canonicalPersonId }) => canonicalPersonId)).size).toBe(2);
    expect(new Set(dwellings.map(({ dwellingId }) => dwellingId)).size).toBe(2);
    expect(await batch('states', UNIT_A, alike)).toEqual(
      alike.map((handle) => ({ handle, registrationStatus: 'active', vitalStatus: 'alive' })),
    );
  });
});
