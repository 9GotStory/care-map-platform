import { apiErrorSchema } from '@shared/schemas/api-error';
import { serviceUnitsSchema } from '@shared/schemas/service-unit';
import { userSchema } from '@shared/schemas/session';
import { userAccountsSchema } from '@shared/schemas/user-account';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import localWorker from './index.local';
import {
  auditLog,
  enterAccount,
  makeAuditLogUnwritable,
  makeAuditLogWritable,
} from './test/accounts';
import { chooseTestIdentity, cookieAfter } from './test/sign-in';
import { thaiPhcOf, updateFrom } from './test/thaiphc';

/** Calls the API as whoever holds this cookie. */
async function call(cookie: string, method: string, path: string, body?: unknown) {
  return localWorker.request(
    path,
    {
      method,
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env,
  );
}

async function signInAs(email: string): Promise<string> {
  return cookieAfter(await chooseTestIdentity(email));
}

async function errorCode(response: Response): Promise<string> {
  return apiErrorSchema.parse(await response.json()).error.code;
}

/** An open System Administrator, signed in. */
async function signedInAdministrator(email: string): Promise<{ id: number; cookie: string }> {
  const id = await enterAccount({ email, role: null, isSystemAdministrator: true });
  return { id, cookie: await signInAs(email) };
}

async function accountNow(cookie: string, email: string) {
  const list = await call(cookie, 'GET', '/api/user-accounts');
  return userAccountsSchema.parse(await list.json()).find((account) => account.email === email);
}

async function addAccount(cookie: string, email: string): Promise<number> {
  const response = await call(cookie, 'POST', '/api/user-accounts', {
    email,
    name: 'สมมติ คนใหม่',
    role: 'district_health_office_staff',
    isSystemAdministrator: false,
  });
  expect(response.status).toBe(204);
  return (await accountNow(cookie, email))?.id ?? 0;
}

describe('Adding a User Account', () => {
  it.each([
    ['District Health Office Staff', 'district_health_office_staff', false],
    ['a System Administrator only', null, true],
    ['both', 'district_health_office_staff', true],
  ])('enters %s, who gets in with that address at once', async (kind, role, mark) => {
    const slug = kind.replaceAll(' ', '-').toLowerCase();
    const { cookie } = await signedInAdministrator(`admin-adds-${slug}@example.com`);
    const details = { name: `สมมติ ${kind}`, role, isSystemAdministrator: mark };

    const added = await call(cookie, 'POST', '/api/user-accounts', {
      email: `new-${slug}@example.com`,
      ...details,
    });
    expect(added.status).toBe(204);

    const session = await call(await signInAs(`new-${slug}@example.com`), 'GET', '/api/session');
    expect(await session.json()).toEqual({ ...details, serviceUnit: null });

    expect(await accountNow(cookie, `new-${slug}@example.com`)).toEqual({
      id: expect.any(Number),
      email: `new-${slug}@example.com`,
      status: 'open',
      serviceUnit: null,
      ...details,
    });
  });
});

describe('The accounts of Service Unit Staff', () => {
  const units = [
    { code: 'U1', name: 'รพ.สต.สมมติหนึ่ง' },
    { code: 'U2', name: 'รพ.สต.สมมติสอง' },
  ];
  const [one, two] = units;
  const district = {
    subdistricts: [{ code: '990101', name: 'สมมติ' }],
    villages: [{ code: '990101001', number: 1, name: 'บ้านเหนือ', subdistrict: '990101' }],
    units,
  };
  const staff = {
    name: 'สมมติ รพ.สต.',
    role: 'service_unit_staff',
    isSystemAdministrator: false,
    serviceUnitCode: 'U1',
  };

  beforeEach(async () => {
    await updateFrom(thaiPhcOf(district));
  });

  it.each([
    ['staff', false],
    ['staff-and-administrator', true],
  ])('enters %s of a unit, who gets in and sees which unit is theirs', async (slug, mark) => {
    const { id, cookie } = await signedInAdministrator(`admin-adds-unit-${slug}@example.com`);
    const email = `unit-${slug}@example.com`;

    const added = await call(cookie, 'POST', '/api/user-accounts', {
      ...staff,
      email,
      isSystemAdministrator: mark,
    });
    expect(added.status).toBe(204);

    const theirs = await signInAs(email);
    const session = await (await call(theirs, 'GET', '/api/session')).json();
    expect(session).toEqual({
      name: 'สมมติ รพ.สต.',
      role: 'service_unit_staff',
      isSystemAdministrator: mark,
      serviceUnit: one,
    });
    expect(userSchema.safeParse(session).success).toBe(true);
    expect((await call(theirs, 'GET', '/api/user-accounts')).status).toBe(mark ? 200 : 403);

    const account = await accountNow(cookie, email);
    expect(account).toMatchObject({ role: 'service_unit_staff', serviceUnit: one });
    expect(
      (await auditLog()).filter((entry) => entry.target_user_account_id === account?.id),
    ).toMatchObject([{ user_account_id: id, action: 'add_account', outcome: 'allowed' }]);
  });

  it.each([
    ['staff of no unit', { serviceUnitCode: null }, 400, 'BAD_REQUEST'],
    ['staff who name no unit at all', { serviceUnitCode: undefined }, 400, 'BAD_REQUEST'],
    ['a unit that is not held', { serviceUnitCode: 'U9' }, 409, 'UNKNOWN_SERVICE_UNIT'],
    [
      'a unit on the staff of the office',
      { role: 'district_health_office_staff' },
      400,
      'BAD_REQUEST',
    ],
    [
      'a unit on a System Administrator only',
      { role: null, isSystemAdministrator: true },
      400,
      'BAD_REQUEST',
    ],
  ])('refuses %s, on a new account and on one that is there', async (what, wrong, status, code) => {
    const slug = what.replaceAll(' ', '-');
    const { cookie } = await signedInAdministrator(`admin-${slug}@example.com`);
    const target = await addAccount(cookie, `there-${slug}@example.com`);
    const before = [await accountNow(cookie, `there-${slug}@example.com`), await auditLog()];
    const details = { ...staff, ...wrong };

    const added = await call(cookie, 'POST', '/api/user-accounts', {
      ...details,
      email: `new-${slug}@example.com`,
    });
    const changed = await call(cookie, 'PUT', `/api/user-accounts/${target}`, details);

    expect([added.status, changed.status]).toEqual([status, status]);
    expect([await errorCode(added), await errorCode(changed)]).toEqual([code, code]);
    expect(await accountNow(cookie, `new-${slug}@example.com`)).toBeUndefined();
    expect([await accountNow(cookie, `there-${slug}@example.com`), await auditLog()]).toEqual(
      before,
    );
  });

  it('changes the role and the unit, each of which is recorded, and nothing when they are the same', async () => {
    const { cookie } = await signedInAdministrator('admin-moves-unit@example.com');
    const target = await addAccount(cookie, 'moves-unit@example.com');
    const theirs = await signInAs('moves-unit@example.com');
    const change = async (details: object) => {
      const response = await call(cookie, 'PUT', `/api/user-accounts/${target}`, details);
      expect(response.status).toBe(204);
      return (await call(theirs, 'GET', '/api/session')).json();
    };
    const office = { ...staff, role: 'district_health_office_staff', serviceUnitCode: null };

    expect(await change(staff)).toMatchObject({ role: 'service_unit_staff', serviceUnit: one });
    expect(await change({ ...staff, serviceUnitCode: 'U2' })).toMatchObject({ serviceUnit: two });
    await change({ ...staff, serviceUnitCode: 'U2' });
    expect(await change(office)).toMatchObject({ role: office.role, serviceUnit: null });

    expect(
      (await auditLog())
        .filter((entry) => entry.target_user_account_id === target)
        .map(({ action }) => action),
    ).toEqual(['add_account', 'change_account', 'change_account', 'change_account']);
  });

  it('keeps the unit an account names when ThaiPHC stops listing it, and no other', async () => {
    const { cookie } = await signedInAdministrator('admin-keeps-unit@example.com');
    await enterAccount({
      email: 'kept-unit@example.com',
      role: 'service_unit_staff',
      serviceUnitCode: 'U2',
    });
    await env.DB.prepare(
      `UPDATE user_account SET role = NULL, is_system_administrator = 1, service_unit_code = NULL
       WHERE service_unit_code = 'U1'`,
    ).run();
    const three = { code: 'U3', name: 'รพ.สต.สมมติสาม' };

    expect((await updateFrom(thaiPhcOf({ ...district, units: [three] }))).status).toBe(200);

    expect(await accountNow(cookie, 'kept-unit@example.com')).toMatchObject({ serviceUnit: two });
    const held = await call(cookie, 'GET', '/api/service-units');
    expect(serviceUnitsSchema.parse(await held.json())).toEqual([two, three]);
  });

  it('are chosen from the units, which only someone signed in is given', async () => {
    const { cookie } = await signedInAdministrator('admin-lists-units@example.com');
    const office = { code: 'U0', name: 'สสอ.สมมติ', type: 'สำนักงานสาธารณสุขอำเภอ' };
    const hospital = { code: 'U4', name: 'รพ.สมมติ' };
    await updateFrom(thaiPhcOf({ ...district, units: [...units, hospital, office] }));

    const response = await call(cookie, 'GET', '/api/service-units');

    expect(response.status).toBe(200);
    expect(serviceUnitsSchema.parse(await response.json())).toEqual([...units, hospital]);
    expect((await call('', 'GET', '/api/service-units')).status).toBe(401);
  });
});

describe('Adding a User Account that cannot be', () => {
  it('refuses an address that has an account already, whatever its case, and changes nothing', async () => {
    const { cookie } = await signedInAdministrator('admin-adds-twice@example.com');
    await addAccount(cookie, 'taken@example.com');
    const before = [await accountNow(cookie, 'taken@example.com'), await auditLog()];

    const response = await call(cookie, 'POST', '/api/user-accounts', {
      email: 'Taken@Example.com',
      name: 'สมมติ คนละคน',
      role: null,
      isSystemAdministrator: true,
    });

    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe('EMAIL_TAKEN');
    expect([await accountNow(cookie, 'taken@example.com'), await auditLog()]).toEqual(before);
  });

  it('gives one account to two who add the same address at once', async () => {
    const { cookie } = await signedInAdministrator('admin-adds-at-once@example.com');
    const add = () =>
      call(cookie, 'POST', '/api/user-accounts', {
        email: 'at-once@example.com',
        name: 'สมมติ',
        role: null,
        isSystemAdministrator: true,
      });

    const statuses = (await Promise.all([add(), add()])).map(({ status }) => status);

    expect(statuses.toSorted()).toEqual([204, 409]);
  });

  it('takes away the spaces around an address and a name', async () => {
    const { cookie } = await signedInAdministrator('admin-adds-spaces@example.com');

    const response = await call(cookie, 'POST', '/api/user-accounts', {
      email: ' spaces@example.com ',
      name: ' สมมติ เว้นวรรค ',
      role: null,
      isSystemAdministrator: true,
    });

    expect(response.status).toBe(204);
    expect(await accountNow(cookie, 'spaces@example.com')).toMatchObject({ name: 'สมมติ เว้นวรรค' });
  });

  it.each([
    ['no address', { email: '' }],
    ['no name', { name: '  ' }],
    ['neither a role nor the mark', { role: null, isSystemAdministrator: false }],
    ['a role that is not known', { role: 'supervisor' }],
  ])('refuses %s', async (what, wrong) => {
    const { cookie } = await signedInAdministrator(
      `admin-${what.replaceAll(' ', '-')}@example.com`,
    );

    const response = await call(cookie, 'POST', '/api/user-accounts', {
      email: 'incomplete@example.com',
      name: 'สมมติ',
      role: 'district_health_office_staff',
      isSystemAdministrator: true,
      ...wrong,
    });

    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe('BAD_REQUEST');
    expect(await accountNow(cookie, 'incomplete@example.com')).toBeUndefined();
  });
});

describe('Changing a User Account', () => {
  it('changes its name, role and mark, which hold from the next request, and records it', async () => {
    const { id, cookie } = await signedInAdministrator('admin-changes@example.com');
    const target = await addAccount(cookie, 'changed@example.com');
    const theirs = await signInAs('changed@example.com');
    const details = { name: 'สมมติ ชื่อใหม่', role: null, isSystemAdministrator: true };

    const response = await call(cookie, 'PUT', `/api/user-accounts/${target}`, details);
    expect(response.status).toBe(204);

    expect(await (await call(theirs, 'GET', '/api/session')).json()).toEqual({
      ...details,
      serviceUnit: null,
    });
    expect(
      (await auditLog()).filter((entry) => entry.target_user_account_id === target),
    ).toMatchObject([
      { action: 'add_account' },
      { user_account_id: id, action: 'change_account', outcome: 'allowed' },
    ]);
  });

  it('takes the management of accounts from someone who loses the mark, on their next request', async () => {
    const { cookie } = await signedInAdministrator('admin-takes-mark@example.com');
    const other = await signedInAdministrator('admin-loses-mark@example.com');

    const response = await call(cookie, 'PUT', `/api/user-accounts/${other.id}`, {
      name: 'สมมติ',
      role: 'district_health_office_staff',
      isSystemAdministrator: false,
    });
    expect(response.status).toBe(204);

    expect((await call(other.cookie, 'GET', '/api/user-accounts')).status).toBe(403);
  });

  it('records nothing when what is saved is what the account holds already', async () => {
    const { cookie } = await signedInAdministrator('admin-saves-same@example.com');
    const target = await addAccount(cookie, 'saved-same@example.com');
    const before = await auditLog();

    const response = await call(cookie, 'PUT', `/api/user-accounts/${target}`, {
      name: 'สมมติ คนใหม่',
      role: 'district_health_office_staff',
      isSystemAdministrator: false,
    });

    expect(response.status).toBe(204);
    expect(await auditLog()).toEqual(before);
  });

  it('refuses to leave an account with neither a role nor the mark', async () => {
    const { cookie } = await signedInAdministrator('admin-empties@example.com');
    const target = await addAccount(cookie, 'emptied@example.com');

    const response = await call(cookie, 'PUT', `/api/user-accounts/${target}`, {
      name: 'สมมติ',
      role: null,
      isSystemAdministrator: false,
    });

    expect(response.status).toBe(400);
    expect(await accountNow(cookie, 'emptied@example.com')).toMatchObject({
      role: 'district_health_office_staff',
    });
  });

  it.each(['999999', 'not-a-number'])(
    'answers 404 for an account that is not there: %s',
    async (id) => {
      const { cookie } = await signedInAdministrator(`admin-misses-${id}@example.com`);

      const response = await call(cookie, 'PUT', `/api/user-accounts/${id}`, {
        name: 'สมมติ',
        role: null,
        isSystemAdministrator: true,
      });

      expect(response.status).toBe(404);
      expect(await errorCode(response)).toBe('NOT_FOUND');
    },
  );
});

describe('Closing a User Account and opening it again', () => {
  const setStatus = (cookie: string, id: number, status: string) =>
    call(cookie, 'PUT', `/api/user-accounts/${id}/status`, { status });

  it('refuses a closed account on its next request, and lets it in once it is open again', async () => {
    const { id, cookie } = await signedInAdministrator('admin-closes@example.com');
    const target = await addAccount(cookie, 'closed-then-opened@example.com');
    const theirs = await signInAs('closed-then-opened@example.com');

    expect((await setStatus(cookie, target, 'closed')).status).toBe(204);

    const refused = await call(theirs, 'GET', '/api/session');
    expect(refused.status).toBe(403);
    expect(await errorCode(refused)).toBe('NO_USABLE_ACCOUNT');
    expect((await chooseTestIdentity('closed-then-opened@example.com')).status).toBe(403);

    expect((await setStatus(cookie, target, 'open')).status).toBe(204);
    expect((await chooseTestIdentity('closed-then-opened@example.com')).status).toBe(204);

    expect(
      (await auditLog()).filter((entry) => entry.target_user_account_id === target),
    ).toMatchObject([
      { action: 'add_account' },
      { user_account_id: id, action: 'close_account', outcome: 'allowed' },
      { user_account_id: id, action: 'reopen_account', outcome: 'allowed' },
    ]);
  });

  it('records nothing when the account is so already', async () => {
    const { cookie } = await signedInAdministrator('admin-closes-twice@example.com');
    const target = await addAccount(cookie, 'closed-twice@example.com');
    await setStatus(cookie, target, 'closed');
    const before = await auditLog();

    expect((await setStatus(cookie, target, 'closed')).status).toBe(204);

    expect(await auditLog()).toEqual(before);
  });

  it('answers 404 for an account that is not there, and 400 for a status that is not known', async () => {
    const { id, cookie } = await signedInAdministrator('admin-status-wrong@example.com');

    expect((await setStatus(cookie, 999999, 'closed')).status).toBe(404);
    expect((await setStatus(cookie, id, 'removed')).status).toBe(400);
  });
});

describe('The last open System Administrator', () => {
  const unmarked = {
    name: 'สมมติ',
    role: 'district_health_office_staff',
    isSystemAdministrator: false,
  };

  /** A signed-in System Administrator, with every other one closed. */
  async function lastAdministrator(email: string) {
    const administrator = await signedInAdministrator(email);
    await env.DB.prepare(
      `UPDATE user_account SET status = 'closed' WHERE is_system_administrator = 1 AND id <> ?`,
    )
      .bind(administrator.id)
      .run();
    return administrator;
  }

  it.each([
    ['be closed', 'closed', '/status', { status: 'closed' }],
    ['lose the mark', 'unmarked', '', unmarked],
  ])('cannot %s, and nothing is recorded', async (_, slug, path, body) => {
    const email = `last-${slug}@example.com`;
    const { id, cookie } = await lastAdministrator(email);
    const before = [await accountNow(cookie, email), await auditLog()];

    const response = await call(cookie, 'PUT', `/api/user-accounts/${id}${path}`, body);

    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe('LAST_SYSTEM_ADMINISTRATOR');
    expect([await accountNow(cookie, email), await auditLog()]).toEqual(before);
  });

  it('can still change their own name and role', async () => {
    const { id, cookie } = await lastAdministrator('last-renamed@example.com');

    const response = await call(cookie, 'PUT', `/api/user-accounts/${id}`, {
      ...unmarked,
      name: 'สมมติ ชื่อใหม่',
      isSystemAdministrator: true,
    });

    expect(response.status).toBe(204);
  });

  it('can close or change an account that is not an open System Administrator', async () => {
    const { cookie } = await lastAdministrator('last-with-others@example.com');
    const staff = await addAccount(cookie, 'staff-beside-last@example.com');
    const closed = await enterAccount({
      email: 'closed-beside-last@example.com',
      isSystemAdministrator: true,
      status: 'closed',
    });

    const close = await call(cookie, 'PUT', `/api/user-accounts/${staff}/status`, {
      status: 'closed',
    });
    const unmark = await call(cookie, 'PUT', `/api/user-accounts/${closed}`, unmarked);

    expect([close.status, unmark.status]).toEqual([204, 204]);
  });

  it.each([
    ['close themselves', 'closes-self', '/status', { status: 'closed' }],
    ['give up the mark', 'unmarks-self', '', unmarked],
  ])('is not the last once there is another, and can %s', async (_, slug, path, body) => {
    const { id, cookie } = await lastAdministrator(`${slug}@example.com`);
    await enterAccount({ email: `${slug}-other@example.com`, isSystemAdministrator: true });

    const response = await call(cookie, 'PUT', `/api/user-accounts/${id}${path}`, body);

    expect(response.status).toBe(204);
  });

  it('is left when two close each other at once', async () => {
    const one = await lastAdministrator('one-of-two@example.com');
    const two = await signedInAdministrator('two-of-two@example.com');

    await Promise.all([
      call(one.cookie, 'PUT', `/api/user-accounts/${two.id}/status`, { status: 'closed' }),
      call(two.cookie, 'PUT', `/api/user-accounts/${one.id}/status`, { status: 'closed' }),
    ]);

    const { results } = await env.DB.prepare(
      `SELECT id FROM user_account WHERE is_system_administrator = 1 AND status = 'open'`,
    ).all();
    expect(results).toHaveLength(1);
  });
});

describe('Reaching the User Accounts without being a System Administrator', () => {
  const requests: [string, string, unknown?][] = [
    ['GET', '/api/user-accounts'],
    [
      'POST',
      '/api/user-accounts',
      { email: 'sneaked@example.com', name: 'สมมติ', role: null, isSystemAdministrator: true },
    ],
    ['PUT', '/api/user-accounts/1', { name: 'สมมติ', role: null, isSystemAdministrator: true }],
    ['PUT', '/api/user-accounts/1/status', { status: 'closed' }],
  ];

  it.each(requests)(
    'refuses the staff of the office on %s %s, and records it',
    async (method, path, body) => {
      const email = `staff-${method.toLowerCase()}-${path.length}@example.com`;
      const id = await enterAccount({ email });

      const response = await call(await signInAs(email), method, path, body);

      expect(response.status).toBe(403);
      expect(await errorCode(response)).toBe('NOT_SYSTEM_ADMINISTRATOR');
      expect((await auditLog()).filter((entry) => entry.user_account_id === id)).toMatchObject([
        { action: 'sign_in', outcome: 'allowed' },
        { action: 'manage_accounts', outcome: 'refused' },
      ]);
    },
  );

  it.each(requests)(
    'refuses a caller who is not signed in on %s %s',
    async (method, path, body) => {
      const response = await call('', method, path, body);

      expect(response.status).toBe(401);
      expect(await errorCode(response)).toBe('NOT_SIGNED_IN');
    },
  );
});

describe('The Audit Log of managing accounts', () => {
  afterEach(makeAuditLogWritable);

  it('holds who added an account, which one and when', async () => {
    const { id, cookie } = await signedInAdministrator('admin-recorded-adding@example.com');
    const target = await addAccount(cookie, 'recorded-adding@example.com');

    const entries = (await auditLog()).filter((entry) => entry.target_user_account_id === target);
    expect(entries).toEqual([
      {
        id: expect.any(Number),
        occurred_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
        user_account_id: id,
        action: 'add_account',
        outcome: 'allowed',
        target_user_account_id: target,
      },
    ]);
  });

  it('adds nobody when the entry cannot be written', async () => {
    const { cookie } = await signedInAdministrator('admin-unwritable-adding@example.com');
    await makeAuditLogUnwritable();

    const response = await call(cookie, 'POST', '/api/user-accounts', {
      email: 'never-added@example.com',
      name: 'สมมติ',
      role: null,
      isSystemAdministrator: true,
    });

    expect(response.status).toBe(500);
    expect(await accountNow(cookie, 'never-added@example.com')).toBeUndefined();
  });

  it.each([
    ['changes', '', { name: 'สมมติ ไม่ถูกบันทึก', role: null, isSystemAdministrator: true }],
    ['closes', '/status', { status: 'closed' }],
  ])('%s nobody when the entry cannot be written', async (what, path, body) => {
    const { cookie } = await signedInAdministrator(`admin-unwritable-${what}@example.com`);
    const email = `unwritable-${what}@example.com`;
    const target = await addAccount(cookie, email);
    const before = await accountNow(cookie, email);
    await makeAuditLogUnwritable();

    const response = await call(cookie, 'PUT', `/api/user-accounts/${target}${path}`, body);

    expect(response.status).toBe(500);
    expect(await accountNow(cookie, email)).toEqual(before);
  });
});
