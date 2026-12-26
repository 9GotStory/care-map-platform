import { apiErrorSchema } from '@shared/schemas/api-error';
import { userSchema } from '@shared/schemas/session';
import { testAccountsSchema } from '@shared/schemas/test-identity';
import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it } from 'vitest';
import deployedWorker from './index';
import localWorker from './index.local';
import {
  auditLog,
  closeAccount,
  enterAccount,
  makeAuditLogUnwritable,
  makeAuditLogWritable,
} from './test/accounts';
import { chooseTestIdentity, cookieAfter } from './test/sign-in';

function openSession(cookie = '', worker = localWorker): Promise<Response> {
  return Promise.resolve(worker.request('/api/session', { headers: { Cookie: cookie } }, env));
}

async function errorCode(response: Response): Promise<string> {
  return apiErrorSchema.parse(await response.json()).error.code;
}

describe('Signing in with a Test Identity', () => {
  it.each([
    ['District Health Office Staff', 'district_health_office_staff' as const, false],
    ['a System Administrator', null, true],
    ['both', 'district_health_office_staff' as const, true],
  ])('lets in %s with an open User Account and says who they are', async (kind, role, mark) => {
    const email = `${kind.replaceAll(' ', '-')}@example.com`;
    await enterAccount({ email, name: `สมมติ ${kind}`, role, isSystemAdministrator: mark });

    const signIn = await chooseTestIdentity(email);
    expect(signIn.status).toBe(204);

    const session = await openSession(cookieAfter(signIn));
    expect(session.status).toBe(200);
    const body = await session.json();
    expect(body).toEqual({
      name: `สมมติ ${kind}`,
      role,
      isSystemAdministrator: mark,
      serviceUnit: null,
    });
    expect(userSchema.safeParse(body).success).toBe(true);
  });

  it('knows someone signed in by their account, whatever becomes of its address', async () => {
    const id = await enterAccount({ email: 'before@example.com', name: 'สมมติ คนเดิม' });
    const cookie = cookieAfter(await chooseTestIdentity('before@example.com'));

    await env.DB.prepare('UPDATE user_account SET email = ? WHERE id = ?')
      .bind('after@example.com', id)
      .run();
    await enterAccount({ email: 'before@example.com', name: 'สมมติ คนใหม่' });

    expect(await (await openSession(cookie)).json()).toMatchObject({ name: 'สมมติ คนเดิม' });
  });

  it('ends an earlier sign-in when the next one is refused', async () => {
    const refused = await chooseTestIdentity('stranger@example.com');

    expect(refused.headers.getSetCookie().join()).toContain('Max-Age=0');
  });

  it('offers a made-up account of each kind with nothing set up, and keeps what became of them', async () => {
    const accounts = async () =>
      testAccountsSchema.parse(
        await (await localWorker.request('/api/test-identity/accounts', {}, env)).json(),
      );

    const kinds = (await accounts()).map(({ role, isSystemAdministrator, status }) => [
      role,
      isSystemAdministrator,
      status,
    ]);
    expect(kinds).toEqual(
      expect.arrayContaining([
        ['district_health_office_staff', false, 'open'],
        [null, true, 'open'],
        ['district_health_office_staff', true, 'open'],
        ['district_health_office_staff', false, 'closed'],
      ]),
    );

    await env.DB.prepare(`UPDATE user_account SET status = 'closed'`).run();
    expect((await accounts()).map(({ status }) => status)).not.toContain('open');
  });

  it('offers staff of at least two Service Units once a Source Update has brought the units', async () => {
    const update = await localWorker.request(
      '/api/synthetic-source/update',
      { method: 'POST' },
      env,
    );
    expect(update.status).toBe(200);

    const response = await localWorker.request('/api/test-identity/accounts', {}, env);

    const staff = testAccountsSchema
      .parse(await response.json())
      .filter(({ role }) => role === 'service_unit_staff');
    expect(new Set(staff.map(({ serviceUnit }) => serviceUnit?.name)).size).toBeGreaterThan(1);
    expect((await chooseTestIdentity(staff[0]?.email ?? '')).status).toBe(204);
  });

  it('offers every User Account to choose from, the closed ones too', async () => {
    await enterAccount({
      email: 'offered@example.com',
      name: 'สมมติ ผู้ดูแล',
      role: null,
      isSystemAdministrator: true,
      status: 'closed',
    });

    const response = await localWorker.request('/api/test-identity/accounts', {}, env);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toContainEqual({
      email: 'offered@example.com',
      name: 'สมมติ ผู้ดูแล',
      role: null,
      isSystemAdministrator: true,
      serviceUnit: null,
      status: 'closed',
    });
    expect(testAccountsSchema.safeParse(body).success).toBe(true);
  });

  it('refuses an address that was not entered, signs nobody in and keeps nothing', async () => {
    const before = await auditLog();

    const signIn = await chooseTestIdentity('stranger@example.com');

    expect(signIn.status).toBe(403);
    expect(await errorCode(signIn)).toBe('NO_USABLE_ACCOUNT');
    expect(signIn.headers.getSetCookie().join()).not.toContain('stranger');
    expect(cookieAfter(signIn)).toBe('');
    expect(await auditLog()).toEqual(before);
  });

  it('refuses a closed account with the same answer as no account', async () => {
    await enterAccount({ email: 'closed@example.com', status: 'closed' });

    const closed = await chooseTestIdentity('closed@example.com');
    const stranger = await chooseTestIdentity('stranger@example.com');

    expect(closed.status).toBe(403);
    expect(cookieAfter(closed)).toBe('');
    expect(await closed.json()).toEqual(await stranger.json());
  });

  it('finds the account whatever the case of the address', async () => {
    await enterAccount({ email: 'Mixed.Case@example.com' });

    expect((await chooseTestIdentity('mixed.case@EXAMPLE.com')).status).toBe(204);
  });

  it('answers a request without an address in the error envelope', async () => {
    const response = await chooseTestIdentity('');

    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe('BAD_REQUEST');
  });

  it('signs out, after which the caller is refused as anyone not signed in', async () => {
    await enterAccount({ email: 'leaver@example.com' });
    const cookie = cookieAfter(await chooseTestIdentity('leaver@example.com'));

    const signOut = await localWorker.request(
      '/api/session',
      { method: 'DELETE', headers: { Cookie: cookie } },
      env,
    );
    expect(signOut.status).toBe(204);
    expect(signOut.headers.getSetCookie()).toHaveLength(1);

    expect((await openSession(cookieAfter(signOut))).status).toBe(401);
  });
});

describe('The Audit Log of signing in', () => {
  afterEach(makeAuditLogWritable);

  it('holds who signed in and when, and nothing else about them', async () => {
    const id = await enterAccount({ email: 'recorded@example.com' });
    const before = Date.now();

    await chooseTestIdentity('recorded@example.com');

    const entries = (await auditLog()).filter((entry) => entry.user_account_id === id);
    expect(entries).toEqual([
      {
        id: expect.any(Number),
        occurred_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
        user_account_id: id,
        action: 'sign_in',
        outcome: 'allowed',
        target_user_account_id: null,
      },
    ]);
    const occurredAt = Date.parse(String(entries[0]?.occurred_at));
    expect(occurredAt).toBeGreaterThanOrEqual(before);
    expect(occurredAt).toBeLessThanOrEqual(Date.now());
  });

  it('holds the refusal of a closed account', async () => {
    const id = await enterAccount({ email: 'shut@example.com', status: 'closed' });

    await chooseTestIdentity('shut@example.com');

    const entries = (await auditLog()).filter((entry) => entry.user_account_id === id);
    expect(entries).toMatchObject([{ action: 'sign_in', outcome: 'refused' }]);
  });

  it('holds one entry when an account is closed while its owner is signed in', async () => {
    const id = await enterAccount({ email: 'moved@example.com' });
    const cookie = cookieAfter(await chooseTestIdentity('moved@example.com'));
    expect((await openSession(cookie)).status).toBe(200);

    await closeAccount(id);

    const refused = await openSession(cookie);
    expect(refused.status).toBe(403);
    expect(await errorCode(refused)).toBe('NO_USABLE_ACCOUNT');
    // The sign-in ends with the refusal, so a page that asks again adds no entry.
    expect((await openSession(cookieAfter(refused))).status).toBe(401);

    const entries = (await auditLog()).filter((entry) => entry.user_account_id === id);
    expect(entries).toMatchObject([
      { action: 'sign_in', outcome: 'allowed' },
      { action: 'signed_in_request', outcome: 'refused' },
    ]);
  });

  it('lets nobody in when the entry cannot be written', async () => {
    await enterAccount({ email: 'unrecorded@example.com' });
    await makeAuditLogUnwritable();

    const signIn = await chooseTestIdentity('unrecorded@example.com');

    expect(signIn.status).toBe(500);
    expect(await errorCode(signIn)).toBe('INTERNAL_SERVER_ERROR');
    expect(cookieAfter(signIn)).toBe('');
  });

  it.each([
    ['changed', `UPDATE audit_log SET outcome = 'refused' WHERE user_account_id = ?`],
    ['removed', 'DELETE FROM audit_log WHERE user_account_id = ?'],
    [
      'replaced',
      `INSERT OR REPLACE INTO audit_log (id, user_account_id, action, outcome)
       SELECT id, user_account_id, 'sign_in', 'refused' FROM audit_log WHERE user_account_id = ?`,
    ],
  ])('refuses to let an entry be %s', async (how, sql) => {
    const id = await enterAccount({ email: `${how}@example.com` });
    await chooseTestIdentity(`${how}@example.com`);
    const before = await auditLog();
    expect(before.filter((entry) => entry.user_account_id === id)).toHaveLength(1);

    await expect(env.DB.prepare(sql).bind(id).run()).rejects.toThrow(
      'an Audit Log entry is never changed or removed',
    );

    expect(await auditLog()).toEqual(before);
  });
});

describe('Reaching the API without an open User Account', () => {
  it.each(['/api/session', '/api/does-not-exist'])(
    'refuses a caller who is not signed in on %s',
    async (path) => {
      const response = await localWorker.request(path, {}, env);

      expect(response.status).toBe(401);
      expect(await errorCode(response)).toBe('NOT_SIGNED_IN');
    },
  );

  it('refuses a caller whose User Account is not there, as after a reset of the local database', async () => {
    const response = await openSession('care-map-test-identity=999999');

    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe('NO_USABLE_ACCOUNT');
  });

  it('lets nobody in on a deployed Worker, which has no Test Identity', async () => {
    await enterAccount({ email: 'deployed@example.com' });
    const signIn = await chooseTestIdentity('deployed@example.com');
    const cookie = cookieAfter(signIn);
    expect((await openSession(cookie)).status).toBe(200);

    const session = await openSession(cookie, deployedWorker);
    expect(session.status).toBe(401);

    const route = await deployedWorker.request(
      '/api/test-identity/sign-in',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'deployed@example.com' }),
      },
      env,
    );
    expect(route.status).toBe(401);
    expect(cookieAfter(route)).toBe('');

    const accounts = await deployedWorker.request('/api/test-identity/accounts', {}, env);
    expect(accounts.status).toBe(401);
  });
});
