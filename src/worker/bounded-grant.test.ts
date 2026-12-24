import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp, type AppDependencies } from './app';
import { MODULES } from './modules';
import { floodModule } from './modules/flood/manifest';
import { registryModule } from './modules/registry/manifest';
import { seedAccount } from './test/accounts';
import { createClosingTable, grantingModule } from './test/granting-module';
import { activateModule } from './test/modules';
import { named, registeringAnyway } from './test/registry';

/**
 * Bounded grants in the central authorization service (#115; Spec #1 story 25): what a grant
 * adds, and that it adds nothing outside any of its bounds (BEH-007). Exercised by a test-only
 * Module through the Worker HTTP API against Local D1. Synthetic Data only (ADR-0018).
 */

const BASE = 'https://caremap.test';
const REGISTRY = `${BASE}/api/modules/registry`;
const START = Date.parse('2026-12-21T03:00:00.000Z');
const HOUR = 60 * 60 * 1000;

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000115a1';
const HOLDER_ID = '0b9f6a2e-0000-4000-8000-0000000115a2';
const UNIT_B_ID = '0b9f6a2e-0000-4000-8000-0000000115a3';
const GIVER_ID = '0b9f6a2e-0000-4000-8000-0000000115a4';

const as = (subject: string) => ({ 'X-Test-Identity': `test|${subject}`, 'X-Test-Session': 's1' });
const ADMIN = as('grant-admin');
/** Staff of unit A, who help outside it under a grant. */
const HOLDER = as('grant-holder');
/** Staff of unit B, whose people the grants reach. */
const UNIT_B = as('grant-unit-b');
const GIVER = as('grant-giver');

const VILLAGE = '99011501';
const OTHER_VILLAGE = '99011502';
const OWN_VILLAGE = '99011503';

const granting = grantingModule('granting');
/** Another Module, whose events and actions go by the same names. */
const neighbour = grantingModule('neighbour');

let now = START;
const dependencies: AppDependencies = {
  now: () => now,
  modules: [...MODULES, granting, neighbour],
};

const read = (url: string, headers: Record<string, string>, overrides: AppDependencies = {}) =>
  createApp({ ...dependencies, ...overrides }).request(url, { headers }, env);

const send = (
  url: string,
  headers: Record<string, string>,
  body: unknown,
  overrides: AppDependencies = {},
) =>
  createApp({ ...dependencies, ...overrides }).request(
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

const events = (moduleId = 'granting') => `${BASE}/api/modules/${moduleId}/events`;

/** Every bound a grant needs; each test names an event of its own. */
const bounds = (eventReference: string, changed: Record<string, unknown> = {}) => ({
  userId: HOLDER_ID,
  eventReference,
  villageCodes: [VILLAGE],
  fields: ['identity', 'residence'],
  actions: ['person.assist'],
  reason: 'ช่วยหน่วยข้างเคียง (ข้อมูลสมมติ)',
  startsAt: START,
  expiresAt: START + HOUR,
  ...changed,
});

const give = (body: unknown, overrides: AppDependencies = {}) =>
  send(`${BASE}/api/modules/granting/grants`, GIVER, body, overrides);

async function given(eventReference: string, changed: Record<string, unknown> = {}) {
  const response = await give(bounds(eventReference, changed));
  expect(response.status).toBe(201);
  return ((await response.json()) as { grantId: string }).grantId;
}

/** The Persons a route of the Module answers with, or its refusal. */
const ask = (
  headers: Record<string, string>,
  eventReference: string,
  route = 'people',
  villages = [VILLAGE, OTHER_VILLAGE],
) => read(`${events()}/${eventReference}/${route}?villages=${villages.join(',')}`, headers);

/** How many Persons the reader finds in these villages, within the event. */
async function found(headers: Record<string, string>, eventReference: string, villages?: string[]) {
  const response = await ask(headers, eventReference, 'people', villages);
  expect(response.status).toBe(200);
  return ((await response.json()) as { people: string[] }).people.length;
}

/** What the Audit Log holds of an action, as an Audit Viewer reads it, the latest first. */
async function audited(filters: Record<string, string>) {
  const response = await send(`${BASE}/api/audit/search`, ADMIN, { filters });
  expect(response.status).toBe(200);
  const { entries } = (await response.json()) as { entries: Record<string, unknown>[] };
  return entries;
}

beforeAll(async () => {
  for (const account of [
    {
      userId: ADMIN_ID,
      subject: 'grant-admin',
      roles: [{ role: 'system_administrator' }],
      permissionSets: ['audit_viewer'],
    },
    {
      userId: HOLDER_ID,
      subject: 'grant-holder',
      roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-T115-A' }],
    },
    {
      userId: UNIT_B_ID,
      subject: 'grant-unit-b',
      roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-T115-B' }],
    },
    {
      userId: GIVER_ID,
      subject: 'grant-giver',
      roles: [{ role: 'district_health_office_staff' }],
      permissionSets: ['event_coordinator'],
    },
  ]) {
    await seedAccount(env.DB, {
      ...account,
      displayName: `เจ้าหน้าที่ ${account.subject}`,
      status: 'approved',
      issuer: 'test',
    });
  }
  await createClosingTable(env.DB, 'granting');
  for (const { moduleId, processingDeclaration } of [
    registryModule,
    floodModule,
    granting,
    neighbour,
  ]) {
    await activateModule(env.DB, moduleId, processingDeclaration.version, ADMIN_ID);
  }
  for (const [path, body] of [
    ['/subdistricts', { code: '990115', name: 'ตำบลสมมติสิทธิ์' }],
    ['/villages', { subdistrictCode: '990115', villageNumber: 1, name: 'บ้านสมมติหนึ่ง' }],
    ['/villages', { subdistrictCode: '990115', villageNumber: 2, name: 'บ้านสมมติสอง' }],
    ['/villages', { subdistrictCode: '990115', villageNumber: 3, name: 'บ้านสมมติสาม' }],
    [
      '/service-units',
      { serviceUnitId: 'SU-T115-A', name: 'รพ.สต.สมมติเอ', kind: 'health_promoting_hospital' },
    ],
    [
      '/service-units',
      { serviceUnitId: 'SU-T115-B', name: 'รพ.สต.สมมติบี', kind: 'health_promoting_hospital' },
    ],
  ] as const) {
    expect((await send(`${REGISTRY}/master-data${path}`, ADMIN, body)).status).toBe(201);
  }
  // One Person in each village: two are unit B's, and one the holder's own.
  for (const [fullName, villageCode, unit] of [
    ['นางสมมติ สิทธิ์หนึ่ง', VILLAGE, UNIT_B],
    ['นายสมมุติ อีกหมู่บ้าน', OTHER_VILLAGE, UNIT_B],
    ['นางตัวอย่าง ของหน่วยเอง', OWN_VILLAGE, HOLDER],
  ] as const) {
    const registered = await registeringAnyway((body) => send(`${REGISTRY}/people`, unit, body), {
      ...named(fullName),
      sex: 'female',
      dateOfBirth: { precision: 'year', year: 1950 },
      dwelling: { houseNumber: '115/1', villageCode },
      nationalId: { answer: 'reason', reason: 'no_card' },
      adl: { totalScore: 3, carriedOutOn: '2026-12-13' },
    });
    expect(registered.status).toBe(201);
  }
});

beforeEach(() => {
  now = START;
});

describe('a bounded grant adds only what it bounds (BEH-007)', () => {
  it("reaches another unit's Persons in the granted village, and in no other", async () => {
    expect(await found(HOLDER, 'EVENT-REACH')).toBe(0);

    await given('EVENT-REACH');

    expect(await found(HOLDER, 'EVENT-REACH', [VILLAGE])).toBe(1);
    expect(await found(HOLDER, 'EVENT-REACH', [OTHER_VILLAGE])).toBe(0);
    // The holder's own people are reached as before, granted village or not.
    expect(await found(HOLDER, 'EVENT-REACH', [VILLAGE, OTHER_VILLAGE, OWN_VILLAGE])).toBe(2);
  });

  it('adds nothing within another event, or where the Module names no event', async () => {
    await given('EVENT-ONE');

    expect(await found(HOLDER, 'EVENT-ONE')).toBe(1);
    expect(await found(HOLDER, 'EVENT-ANOTHER')).toBe(0);
    const outside = await read(`${BASE}/api/modules/granting/people?villages=${VILLAGE}`, HOLDER);
    expect(await outside.json()).toEqual({ people: [] });
  });

  it('adds only the actions it names, one no role holds included', async () => {
    await given('EVENT-ACTION', { actions: ['person.mark'] });

    const marked = await ask(HOLDER, 'EVENT-ACTION', 'marking');
    expect(marked.status).toBe(200);
    expect(((await marked.json()) as { people: string[] }).people).toHaveLength(1);
    // Assisting comes from the role alone, so it reaches the unit's own people and no more.
    expect(await found(HOLDER, 'EVENT-ACTION')).toBe(0);

    await given('EVENT-OTHER-ACTION', { actions: ['person.assist'] });
    expect((await ask(HOLDER, 'EVENT-OTHER-ACTION', 'marking')).status).toBe(403);
  });

  it('adds only the fields it names, never part of what an action needs', async () => {
    // Both routes read identity and residence.
    await given('EVENT-FIELD', {
      fields: ['residence'],
      actions: ['person.assist', 'person.mark'],
    });

    expect(await found(HOLDER, 'EVENT-FIELD')).toBe(0);
    expect((await ask(HOLDER, 'EVENT-FIELD', 'marking')).status).toBe(403);
  });

  it('adds nothing before its start or from its expiry on, by the clock', async () => {
    await given('EVENT-TIME', { startsAt: START + HOUR, expiresAt: START + 2 * HOUR });
    const foundAt = (at: number) => {
      now = at;
      return found(HOLDER, 'EVENT-TIME');
    };

    expect(await foundAt(START + HOUR - 1)).toBe(0);
    expect(await foundAt(START + HOUR)).toBe(1);
    expect(await foundAt(START + 2 * HOUR - 1)).toBe(1);
    expect(await foundAt(START + 2 * HOUR)).toBe(0);
  });

  it('reaches a Person by the handle it showed only while it is in force', async () => {
    await given('EVENT-HANDLE');
    const [handle] = ((await (await ask(HOLDER, 'EVENT-HANDLE')).json()) as { people: string[] })
      .people;
    const byHandle = () => read(`${events()}/EVENT-HANDLE/people/${handle}`, HOLDER);

    expect((await byHandle()).status).toBe(200);
    now = START + HOUR;
    expect((await byHandle()).status).toBe(404);
  });

  it('adds nothing for another user', async () => {
    await given('EVENT-USER', { userId: GIVER_ID, actions: ['person.mark'] });

    expect((await ask(GIVER, 'EVENT-USER', 'marking')).status).toBe(200);
    expect((await ask(HOLDER, 'EVENT-USER', 'marking')).status).toBe(403);
  });

  it("adds nothing to another Module, nor to permissions that are not its Module's", async () => {
    await given('EVENT-MODULE', { actions: ['person.assist', 'person.mark'] });

    const elsewhere = await read(`${events('neighbour')}/EVENT-MODULE/marking`, HOLDER);
    expect(elsewhere.status).toBe(403);
    expect((await ask(HOLDER, 'EVENT-MODULE', 'borrowed')).status).toBe(403);
  });
});

describe('what a grant must name (#115)', () => {
  /** What the Module is answered, having asked for a grant with these bounds. */
  async function refusal(changed: Record<string, unknown>) {
    const response = await give(bounds('EVENT-REFUSED', changed));
    const { error } = (await response.json()) as { error?: { code: string } };
    return { status: response.status, code: error?.code };
  }

  it.each([
    ['no user', { userId: undefined }],
    ['no event', { eventReference: ' ' }],
    ['no area', { villageCodes: [] }],
    ['an area that is not a village', { villageCodes: ['990115'] }],
    ['no data', { fields: [] }],
    ['data that is no field', { fields: ['identity', 'everything'] }],
    ['no action', { actions: [] }],
    ["an action that is not the Module's", { actions: ['person.assist', 'person.register'] }],
    ['no reason', { reason: ' ' }],
    ['no start', { startsAt: undefined }],
    ['no expiry', { expiresAt: undefined }],
    ['an expiry that is not after its start', { expiresAt: START }],
    ['an expiry no calendar holds', { expiresAt: 8.7e15 }],
    ['an expiry past the year 9999', { expiresAt: START * 1000 }],
    ['an expiry already past', { startsAt: START - 2 * HOUR, expiresAt: START - HOUR }],
  ])('refuses one with %s, and gives nothing', async (_missing, changed) => {
    expect(await refusal(changed)).toEqual({ status: 400, code: 'INVALID_GRANT' });
    expect(await found(HOLDER, 'EVENT-REFUSED')).toBe(0);
  });

  it('adds no action its Module does not open to grants, so never everything', async () => {
    expect(await refusal({ actions: ['person.assist', 'grant.give'] })).toEqual({
      status: 403,
      code: 'ACTION_NOT_GRANTABLE',
    });
  });

  it('never includes an export, whatever else it names (Spec #1 story 25)', async () => {
    expect(await refusal({ actions: ['person.assist', 'person.export'] })).toEqual({
      status: 403,
      code: 'EXPORT_NEVER_GRANTED',
    });
    expect(await found(HOLDER, 'EVENT-REFUSED')).toBe(0);
  });

  it('opens no export even when one was stored with it', async () => {
    // As no call of the service leaves it: arranged in the database.
    await env.DB.prepare(
      `INSERT INTO platform_bounded_grant (grant_id, user_id, module_id, event_reference,
         village_codes, fields, actions, reason, starts_at, expires_at, given_at, given_by)
       VALUES ('GRANT-SYN-EXPORT', ?, 'granting', 'EVENT-EXPORT', ?, '["identity","residence"]',
         '["person.assist","person.export"]', 'ข้อมูลสมมติ', ?, ?, ?, ?)`,
    )
      .bind(
        HOLDER_ID,
        JSON.stringify([VILLAGE]),
        new Date(START).toISOString(),
        new Date(START + HOUR).toISOString(),
        new Date(START).toISOString(),
        GIVER_ID,
      )
      .run();

    expect(await found(HOLDER, 'EVENT-EXPORT')).toBe(1);
    expect((await ask(HOLDER, 'EVENT-EXPORT', 'export')).status).toBe(403);
  });

  it('refuses one for a User Account that does not exist', async () => {
    expect(await refusal({ userId: '0b9f6a2e-0000-4000-8000-0000000115ff' })).toEqual({
      status: 404,
      code: 'ACCOUNT_NOT_FOUND',
    });
  });
});

describe('every grant and every use is in the Audit Log (#115)', () => {
  it('records a grant as it is given, and never why, which only the grant holds', async () => {
    const grantId = await given('EVENT-RECORDED');

    const entries = await audited({ action: 'bounded-grant.give', targetReference: grantId });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ outcome: 'granted', moduleId: 'granting', reason: null });
    expect(JSON.stringify(entries)).toContain(GIVER_ID);
  });

  it('records a grant it refused, with why', async () => {
    // Later than every other test's, so that the latest entries are this one's.
    now = START + HOUR / 2;

    await give(bounds('EVENT-NOT-GIVEN', { actions: ['person.export'] }));
    await give(bounds('EVENT-NOT-GIVEN', { reason: '' }));

    const entries = await audited({ action: 'bounded-grant.give', outcome: 'refused' });
    expect(
      entries
        .slice(0, 2)
        .map(({ reason }) => reason)
        .sort(),
    ).toEqual(['EXPORT_NEVER_GRANTED', 'INVALID_GRANT']);
  });

  it('records each request a grant widened, naming the grant, and no other request', async () => {
    const uses = { actorId: HOLDER_ID, action: 'person.assist', outcome: 'granted' };
    const before = (await audited(uses)).length;
    await found(HOLDER, 'EVENT-USED');
    expect(await audited(uses)).toHaveLength(before);

    const grantId = await given('EVENT-USED');
    await found(HOLDER, 'EVENT-USED');
    await found(HOLDER, 'EVENT-USED');
    await found(HOLDER, 'EVENT-NOT-USED');

    expect(await audited(uses)).toHaveLength(before + 2);
    const named = await audited({ ...uses, targetReference: grantId });
    expect(named.map(({ reason }) => reason)).toEqual(['BOUNDED_GRANT', 'BOUNDED_GRANT']);
  });

  it('gives nothing and opens nothing while the Audit Log is unavailable (BEH-047)', async () => {
    await given('EVENT-UNRECORDED');
    const auditSink = {
      statementFor: (db: D1Database) => db.prepare('INSERT INTO no_such_audit_table VALUES (1)'),
    };

    const used = await read(`${events()}/EVENT-UNRECORDED/people?villages=${VILLAGE}`, HOLDER, {
      auditSink,
    });
    expect(used.status).toBe(503);
    expect(await used.json()).toMatchObject({ error: { code: 'AUDIT_UNAVAILABLE' } });

    expect((await give(bounds('EVENT-UNGIVEN'), { auditSink })).status).toBe(503);
    expect(await found(HOLDER, 'EVENT-UNGIVEN')).toBe(0);
  });
});

describe('a grant ends early when its event closes (#115)', () => {
  const close = (eventReference: string, note: string | null = 'ข้อมูลสมมติ') =>
    send(`${events()}/${eventReference}/closing`, GIVER, { note });

  it('adds nothing once the Module closes the event, while its other events keep theirs', async () => {
    await given('EVENT-CLOSING');
    await given('EVENT-STILL-OPEN');
    expect(await found(HOLDER, 'EVENT-CLOSING')).toBe(1);

    expect((await close('EVENT-CLOSING')).status).toBe(200);

    expect(await found(HOLDER, 'EVENT-CLOSING')).toBe(0);
    expect(await found(HOLDER, 'EVENT-STILL-OPEN')).toBe(1);
  });

  it('is given no more for an event that closed, and the refusal is recorded', async () => {
    expect((await close('EVENT-CLOSED')).status).toBe(200);

    const refused = await give(bounds('EVENT-CLOSED'));
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: { code: 'EVENT_ENDED' } });
    expect(
      (await audited({ action: 'bounded-grant.give', outcome: 'refused' })).map((e) => e.reason),
    ).toContain('EVENT_ENDED');
  });

  it('is not ended for an event the Module does not name, and nothing is saved', async () => {
    const refused = await close('%20');
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ error: { code: 'INVALID_EVENT' } });
  });

  it('ends with the closing the Module saves, or not at all, and once', async () => {
    await given('EVENT-ONCE');

    // The Module's own change fails, so the event is not closed.
    expect((await close('EVENT-ONCE', null)).status).toBe(503);
    expect(await found(HOLDER, 'EVENT-ONCE')).toBe(1);

    expect((await close('EVENT-ONCE')).status).toBe(200);
    const again = await close('EVENT-ONCE');
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({ error: { code: 'EVENT_ENDED' } });

    const ends = await audited({
      action: 'bounded-grant.end',
      targetReference: 'EVENT-ONCE',
    });
    expect(ends.map(({ outcome }) => outcome).sort()).toEqual(['failed', 'granted', 'refused']);
  });
});

describe('declaring a Flood Event gives nobody a grant (BEH-041)', () => {
  it("leaves another unit's Persons out of reach until a grant is given for it", async () => {
    const FLOOD = `${BASE}/api/modules/flood/events`;
    const declared = await send(FLOOD, GIVER, {
      name: 'น้ำท่วมสมมติสิทธิ์',
      startedAt: new Date(START - HOUR).toISOString(),
      area: { subdistrictCodes: [], villageCodes: [VILLAGE] },
    });
    expect(declared.status).toBe(201);
    const { open } = (await (await read(FLOOD, GIVER)).json()) as {
      open: { eventId: string }[];
    };
    const eventId = open[0]?.eventId ?? '';
    const onFloodList = async (headers: Record<string, string>) => {
      const response = await read(`${FLOOD}/${eventId}/people`, headers);
      expect(response.status).toBe(200);
      return ((await response.json()) as { total: number }).total;
    };

    // The event holds one of unit B's Persons; the holder reaches them nowhere.
    expect(await onFloodList(UNIT_B)).toBe(1);
    expect(await onFloodList(HOLDER)).toBe(0);
    expect(await found(HOLDER, eventId)).toBe(0);
    expect(await audited({ action: 'bounded-grant.give', moduleId: 'flood' })).toEqual([]);

    await given(eventId);
    expect(await found(HOLDER, eventId)).toBe(1);
  });
});
