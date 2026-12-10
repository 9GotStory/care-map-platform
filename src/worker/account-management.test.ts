import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp, type AppDependencies } from './app';
import { seedAccount } from './test/accounts';

const BASE = 'https://caremap.test';
const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000000e1';
const ADMIN = 'test|sys-admin';
const SECOND_ADMIN = 'test|sys-admin-2';

function call(
  identity: string,
  method: string,
  path: string,
  body?: unknown,
  dependencies: AppDependencies = {},
) {
  return createApp(dependencies).request(
    `${BASE}${path}`,
    {
      method,
      headers: {
        'X-Test-Identity': identity,
        Origin: BASE,
        'X-Care-Map-Request': '1',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    },
    env,
  );
}

/** Someone not yet approved signs in, and reads their sign-in reference off the page. */
async function referenceOf(identity: string): Promise<string> {
  const response = await call(identity, 'GET', '/api/me');
  expect(response.status).toBe(403);
  return ((await response.json()) as { error: { details: { signInReference: string } } }).error
    .details.signInReference;
}

async function errorCode(response: Response): Promise<string> {
  return ((await response.json()) as { error: { code: string } }).error.code;
}

beforeAll(async () => {
  await seedAccount(env.DB, {
    userId: ADMIN_ID,
    displayName: 'ผู้ดูแลระบบ ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: 'sys-admin',
    roles: [{ role: 'system_administrator' }],
  });
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000000e3',
    displayName: 'ผู้ดูแลระบบคนที่สอง ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: 'sys-admin-2',
    roles: [{ role: 'system_administrator' }],
  });
});

describe('account management by the System Administrator', () => {
  it('binds a new User Account by the sign-in reference, after which the person can sign in', async () => {
    const newcomer = 'test|newcomer-1|somchai@example.test';
    const reference = await referenceOf(newcomer);

    const created = await call(ADMIN, 'POST', '/api/accounts', {
      displayName: 'สมชาย ทดสอบ',
      signInReference: reference,
      email: 'Somchai@example.test',
      roles: [{ role: 'district_health_office_staff' }],
      permissionSets: ['registry_steward'],
      reason: 'เริ่มงานที่ สสอ. ตามคำสั่งที่ 1/2569',
    });
    expect(created.status).toBe(201);
    const { userId } = (await created.json()) as { userId: string };
    expect(userId).toMatch(/^[0-9a-f-]{36}$/);

    const me = await call(newcomer, 'GET', '/api/me');
    expect(me.status).toBe(200);
    expect(await me.json()).toEqual(
      expect.objectContaining({
        user: { userId, displayName: 'สมชาย ทดสอบ' },
        roles: [{ role: 'district_health_office_staff' }],
        permissionSets: ['registry_steward'],
      }),
    );
  });

  it('never binds by email alone: a wrong reference with the right email is refused', async () => {
    const person = 'test|newcomer-2|malee@example.test';
    await referenceOf(person);
    const response = await call(ADMIN, 'POST', '/api/accounts', {
      ...newAccount('ZZZZ-ZZZZ'),
      email: 'malee@example.test',
    });
    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe('REFERENCE_NOT_FOUND');
    expect((await call(person, 'GET', '/api/me')).status).toBe(403);
  });

  it('refuses a binding whose email does not match the sign-in', async () => {
    const reference = await referenceOf('test|newcomer-3|wichai@example.test');
    const response = await call(ADMIN, 'POST', '/api/accounts', {
      ...newAccount(reference),
      email: 'someone-else@example.test',
    });
    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe('EMAIL_MISMATCH');
  });

  it('refuses to bind a sign-in that has no email to cross-check', async () => {
    const reference = await referenceOf('test|newcomer-no-email');
    const response = await call(ADMIN, 'POST', '/api/accounts', newAccount(reference));
    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe('EMAIL_NOT_AVAILABLE');
  });

  it('uses up a sign-in reference once it has bound an account', async () => {
    const reference = await referenceOf('test|newcomer-4|new@example.test');
    expect((await call(ADMIN, 'POST', '/api/accounts', newAccount(reference))).status).toBe(201);
    const again = await call(ADMIN, 'POST', '/api/accounts', newAccount(reference));
    expect(again.status).toBe(409);
    expect(await errorCode(again)).toBe('REFERENCE_NOT_FOUND');
  });

  it('allows only roles and permission sets from the fixed list, in allowed combinations', async () => {
    const reference = await referenceOf('test|newcomer-5');
    const unknownRole = await call(ADMIN, 'POST', '/api/accounts', {
      ...newAccount(reference),
      roles: [{ role: 'superuser' }],
    });
    expect(unknownRole.status).toBe(400);

    const stewardWithoutOffice = await call(ADMIN, 'POST', '/api/accounts', {
      ...newAccount(reference),
      roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
      permissionSets: ['registry_steward'],
    });
    expect(stewardWithoutOffice.status).toBe(422);
    expect(await errorCode(stewardWithoutOffice)).toBe('INVALID_ACCESS');

    const unitStaffWithoutUnit = await call(ADMIN, 'POST', '/api/accounts', {
      ...newAccount(reference),
      roles: [{ role: 'service_unit_staff' }],
    });
    expect(unitStaffWithoutUnit.status).toBe(400);
  });

  it('refuses account management to anyone who is not a System Administrator, and records it', async () => {
    const person = 'test|newcomer-6';
    const userId = await createAccount(person, {
      roles: [{ role: 'district_health_office_staff' }],
    });
    for (const [method, path] of [
      ['GET', '/api/accounts'],
      ['GET', `/api/accounts/${ADMIN_ID}`],
      ['PUT', `/api/accounts/${ADMIN_ID}/status`],
    ] as const) {
      const response = await call(person, method, path, method === 'PUT' ? suspend : undefined);
      expect(response.status).toBe(403);
      expect(await errorCode(response)).toBe('FORBIDDEN');
    }
    expect(await auditActions({ actorId: userId, outcome: 'refused' })).toEqual(
      expect.arrayContaining(['account.list', 'account.read', 'account.status.change']),
    );
  });

  it('refuses every change to your own account, even by a System Administrator', async () => {
    const own = [
      [
        'PUT',
        `/api/accounts/${ADMIN_ID}/access`,
        {
          roles: [{ role: 'system_administrator' }],
          permissionSets: ['audit_viewer'],
          reason: 'x',
        },
      ],
      ['PUT', `/api/accounts/${ADMIN_ID}/status`, suspend],
      [
        'POST',
        `/api/accounts/${ADMIN_ID}/identities`,
        { signInReference: 'ABCD-EFGH', email: 'a@example.test', reason: 'x' },
      ],
    ] as const;
    for (const [method, path, body] of own) {
      const response = await call(ADMIN, method, path, body);
      expect(response.status).toBe(403);
      expect(await errorCode(response)).toBe('SELF_CHANGE_REFUSED');
    }
    const me = (await (await call(ADMIN, 'GET', '/api/me')).json()) as { permissionSets: string[] };
    expect(me.permissionSets).toEqual([]);
  });

  it('suspends on the very next request, reactivates, and records who, when and why', async () => {
    const person = 'test|newcomer-7';
    const userId = await createAccount(person);
    expect((await call(person, 'GET', '/api/me')).status).toBe(200);

    expect((await call(ADMIN, 'PUT', `/api/accounts/${userId}/status`, suspend)).status).toBe(200);
    expect(await errorCode(await call(person, 'GET', '/api/me'))).toBe('NOT_APPROVED');

    const reactivate = { status: 'approved', reason: 'กลับมาปฏิบัติงาน' };
    expect((await call(ADMIN, 'PUT', `/api/accounts/${userId}/status`, reactivate)).status).toBe(
      200,
    );
    expect((await call(person, 'GET', '/api/me')).status).toBe(200);

    const entries = await auditEntries({ targetReference: userId, actorId: ADMIN_ID });
    expect(entries.map((entry) => [entry.action, entry.reason])).toEqual([
      ['account.reactivate', 'กลับมาปฏิบัติงาน'],
      ['account.suspend', 'ย้ายไปปฏิบัติงานที่อื่น'],
      ['account.create', 'เริ่มงานตามคำสั่งที่ 1/2569'],
    ]);
  });

  it('takes a revoked permission set away on the next request', async () => {
    const person = 'test|newcomer-8';
    const userId = '0b9f6a2e-0000-4000-8000-0000000000a8';
    await seedAccount(env.DB, {
      userId,
      displayName: 'ผู้ตรวจสอบ ทดสอบ',
      status: 'approved',
      issuer: 'test',
      subject: 'newcomer-8',
      roles: [{ role: 'district_health_office_staff' }],
      permissionSets: ['audit_viewer'],
    });
    expect((await call(person, 'POST', '/api/audit/search', {})).status).toBe(200);

    const revoke = {
      roles: [{ role: 'district_health_office_staff' }],
      permissionSets: [],
      reason: 'ถอนสิทธิ์',
    };
    expect((await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, revoke)).status).toBe(200);
    expect((await call(person, 'POST', '/api/audit/search', {})).status).toBe(403);
  });

  it('keeps a permission set it cannot grant when it changes the rest of an account', async () => {
    const person = 'test|approver-1';
    const userId = '0b9f6a2e-0000-4000-8000-0000000000f9';
    await seedAccount(env.DB, {
      userId,
      displayName: 'ผู้อนุมัติโมดูล ทดสอบ',
      status: 'approved',
      issuer: 'test',
      subject: 'approver-1',
      roles: [{ role: 'district_health_office_staff' }],
      permissionSets: ['module_activation_approver'],
    });

    const change = {
      roles: [{ role: 'district_health_office_staff' }],
      permissionSets: ['registry_steward'],
      reason: 'มอบหมายงานทะเบียน',
    };
    expect((await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, change)).status).toBe(200);
    const me = (await (await call(person, 'GET', '/api/me')).json()) as {
      permissionSets: string[];
    };
    expect(me.permissionSets).toEqual(['module_activation_approver', 'registry_steward']);
  });

  it('lists accounts with roles, status and last sign-in, and nothing about any Person', async () => {
    const person = 'test|newcomer-9';
    const userId = await createAccount(person, {
      roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
      permissionSets: ['identifier_reveal'],
    });
    await call(person, 'GET', '/api/me', undefined, {
      now: () => Date.parse('2026-12-01T01:00:00.000Z'),
    });

    const list = (await (await call(ADMIN, 'GET', '/api/accounts')).json()) as {
      accounts: Record<string, unknown>[];
    };
    const entry = list.accounts.find((account) => account.userId === userId);
    expect(entry).toEqual({
      userId,
      displayName: 'ผู้ใช้ใหม่ ทดสอบ',
      status: 'approved',
      roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
      permissionSets: ['identifier_reveal'],
      lastSignInAt: '2026-12-01T01:00:00.000Z',
      grantRequestPending: false,
    });

    const detail = (await (await call(ADMIN, 'GET', `/api/accounts/${userId}`)).json()) as {
      account: { identities: { issuer: string; signInReference: string }[] };
    };
    expect(detail.account.identities).toEqual([
      { issuer: 'test', signInReference: expect.stringMatching(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/) },
    ]);
  });

  it('links a further sign-in to an existing account by its reference', async () => {
    const userId = await createAccount('test|newcomer-10');
    const second = 'test|newcomer-10-phone|any@example.test';
    const reference = await referenceOf(second);
    const linked = await call(ADMIN, 'POST', `/api/accounts/${userId}/identities`, {
      signInReference: reference.toLowerCase().replace('-', ''),
      email: 'any@example.test',
      reason: 'เพิ่มบัญชี Google สำรอง',
    });
    expect(linked.status).toBe(201);
    const me = (await (await call(second, 'GET', '/api/me')).json()) as {
      user: { userId: string };
    };
    expect(me.user.userId).toBe(userId);
  });

  it('records every refused account request with its reason, and only a valid User ID as target', async () => {
    const at = { now: () => Date.parse('2026-05-01T09:00:00.000Z') };
    const reference = await referenceOf('test|newcomer-11|wan@example.test');
    const bound = await referenceOf('test|newcomer-13|new@example.test');
    await createAccount('test|newcomer-13');
    const noEmail = await referenceOf('test|newcomer-14');
    const attempts: [string, string, unknown][] = [
      ['POST', '/api/accounts', newAccount('ZZZZ-ZZZZ')],
      ['POST', '/api/accounts', { ...newAccount(reference), email: 'not-wan@example.test' }],
      ['POST', '/api/accounts', newAccount(bound)],
      ['POST', '/api/accounts', newAccount(noEmail)],
      [
        'POST',
        '/api/accounts',
        {
          ...newAccount(reference),
          roles: [{ role: 'system_administrator' }],
          permissionSets: ['event_coordinator'],
        },
      ],
      ['POST', '/api/accounts', { displayName: '' }],
      ['POST', '/api/accounts', '{"displayName": '],
      ['PUT', '/api/accounts/0b9f6a2e-0000-4000-8000-00000000ffff/status', suspend],
      ['GET', '/api/accounts/1103700012345', undefined],
    ];
    for (const [method, path, body] of attempts) {
      const response = await call(ADMIN, method, path, body, at);
      expect(response.status).toBeGreaterThanOrEqual(400);
    }

    const entries = (await auditEntries({
      actorId: ADMIN_ID,
      outcome: 'refused',
      from: '2026-05-01',
      to: '2026-05-01',
    })) as (Entry & { targetReference: string | null })[];
    expect(entries.map((entry) => entry.reason).sort()).toEqual(
      [
        'EMAIL_MISMATCH',
        'EMAIL_NOT_AVAILABLE',
        'INVALID_ACCESS',
        'NOT_FOUND',
        'REFERENCE_NOT_FOUND',
        'REFERENCE_NOT_FOUND',
        'VALIDATION_ERROR',
        'VALIDATION_ERROR',
        'VALIDATION_ERROR',
      ].sort(),
    );
    expect(entries.map((entry) => entry.targetReference)).not.toContain('1103700012345');
  });

  it('never records a malformed User ID as the target of a refusal by role', async () => {
    const userId = await createAccount('test|newcomer-15', {
      roles: [{ role: 'district_health_office_staff' }],
    });
    const response = await call(
      'test|newcomer-15',
      'GET',
      '/api/accounts/1103700012345',
      undefined,
      {
        now: () => Date.parse('2026-05-02T09:00:00.000Z'),
      },
    );
    expect(response.status).toBe(403);
    const entries = (await auditEntries({
      actorId: userId,
      from: '2026-05-02',
      to: '2026-05-02',
    })) as (Entry & { targetReference: string | null })[];
    expect(entries).toEqual([
      expect.objectContaining({ reason: 'FORBIDDEN', targetReference: null }),
    ]);
  });

  it('keeps a pending sign-in for seven days: it binds on the seventh day and not after', async () => {
    const DAY = 24 * 60 * 60 * 1000;
    const signedInAt = Date.parse('2026-06-01T09:00:00.000Z');
    const at = (time: number) => ({ now: () => time });
    const signIn = async (identity: string) => {
      const response = await call(identity, 'GET', '/api/me', undefined, at(signedInAt));
      return ((await response.json()) as { error: { details: { signInReference: string } } }).error
        .details.signInReference;
    };
    const late = await signIn('test|newcomer-20|new@example.test');
    const inTime = await signIn('test|newcomer-21|new@example.test');

    const tooLate = await call(
      ADMIN,
      'POST',
      '/api/accounts',
      newAccount(late),
      at(signedInAt + 7 * DAY + 1),
    );
    expect(await errorCode(tooLate)).toBe('REFERENCE_NOT_FOUND');
    const bound = await call(
      ADMIN,
      'POST',
      '/api/accounts',
      newAccount(inTime),
      at(signedInAt + 7 * DAY),
    );
    expect(bound.status).toBe(201);
  });

  it('does not make a System Administrator an Audit Viewer', async () => {
    const response = await call(ADMIN, 'POST', '/api/audit/search', {});
    expect(response.status).toBe(403);
  });
});

describe('the two-person rule for System Administrator and Audit Viewer', () => {
  it('refuses to create an account that already holds either grant', async () => {
    const asAdministrator = await call(ADMIN, 'POST', '/api/accounts', {
      ...newAccount(await referenceOf('test|two-person-1|new@example.test')),
      roles: [{ role: 'system_administrator' }],
    });
    expect(asAdministrator.status).toBe(422);
    expect(await errorCode(asAdministrator)).toBe('GRANT_NEEDS_APPROVAL');

    const asAuditor = await call(ADMIN, 'POST', '/api/accounts', {
      ...newAccount(await referenceOf('test|two-person-2|new@example.test')),
      permissionSets: ['audit_viewer'],
    });
    expect(asAuditor.status).toBe(422);
    expect(await errorCode(asAuditor)).toBe('GRANT_NEEDS_APPROVAL');
  });

  it('turns a grant into a request that changes nothing until it is approved', async () => {
    const person = 'test|two-person-3';
    const userId = await createAccount(person);
    const requested = await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, asAuditor);
    expect(requested.status).toBe(202);
    expect(await requested.json()).toEqual({ pending: true });
    expect((await call(person, 'POST', '/api/audit/search', {})).status).toBe(403);
  });

  it('never lets the System Administrator who asked approve their own request', async () => {
    const person = 'test|two-person-5';
    const userId = await createAccount(person);
    await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, asAuditor);

    const own = await call(ADMIN, 'POST', `/api/accounts/${userId}/grant-request/approve`, {
      requestId: await waitingRequestId(ADMIN, userId),
      reason: 'อนุมัติเอง',
    });
    expect(own.status).toBe(403);
    expect(await errorCode(own)).toBe('SECOND_APPROVER_REQUIRED');
    expect((await call(person, 'POST', '/api/audit/search', {})).status).toBe(403);
  });

  it('grants nothing when the request is rejected, and lets a new request be made', async () => {
    const person = 'test|two-person-6';
    const userId = await createAccount(person);
    await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, asAuditor);

    const rejected = await call(
      SECOND_ADMIN,
      'POST',
      `/api/accounts/${userId}/grant-request/reject`,
      { requestId: await waitingRequestId(ADMIN, userId), reason: 'ไม่พบคำสั่งมอบหมาย' },
    );
    expect(rejected.status).toBe(200);
    expect((await call(person, 'POST', '/api/audit/search', {})).status).toBe(403);
    const again = await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, asAuditor);
    expect(again.status).toBe(202);
    expect(await auditActions({ targetReference: userId, action: 'account.grant.reject' })).toEqual(
      ['account.grant.reject'],
    );
  });

  it('lets an account have one waiting request at a time', async () => {
    const userId = await createAccount('test|two-person-7');
    await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, asAuditor);

    const second = await call(SECOND_ADMIN, 'PUT', `/api/accounts/${userId}/access`, asAuditor);
    expect(second.status).toBe(409);
    expect(await errorCode(second)).toBe('REQUEST_PENDING');
  });

  it('takes a guarded grant away at once, even while a request waits', async () => {
    const person = 'test|two-person-11';
    const userId = '0b9f6a2e-0000-4000-8000-0000000000aa';
    await seedAccount(env.DB, {
      userId,
      displayName: 'ผู้ตรวจสอบ ทดสอบ',
      status: 'approved',
      issuer: 'test',
      subject: 'two-person-11',
      roles: [{ role: 'district_health_office_staff' }],
      permissionSets: ['audit_viewer'],
    });
    await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, {
      ...asAuditor,
      roles: [{ role: 'district_health_office_staff' }, { role: 'system_administrator' }],
    });

    const revoked = await call(SECOND_ADMIN, 'PUT', `/api/accounts/${userId}/access`, {
      roles: [{ role: 'district_health_office_staff' }],
      permissionSets: [],
      reason: 'ถอนสิทธิ์ตรวจสอบ',
    });
    expect(revoked.status).toBe(200);
    expect((await call(person, 'POST', '/api/audit/search', {})).status).toBe(403);
  });

  it('makes reactivating a suspended System Administrator wait for another one', async () => {
    const userId = '0b9f6a2e-0000-4000-8000-0000000000a9';
    await seedAccount(env.DB, {
      userId,
      displayName: 'ผู้ดูแลระบบที่ถูกระงับ ทดสอบ',
      status: 'suspended',
      issuer: 'test',
      subject: 'two-person-8',
      roles: [{ role: 'system_administrator' }],
    });
    const reactivate = { status: 'approved', reason: 'กลับมาปฏิบัติงาน' };

    const requested = await call(ADMIN, 'PUT', `/api/accounts/${userId}/status`, reactivate);
    expect(requested.status).toBe(202);
    expect(await errorCode(await call('test|two-person-8', 'GET', '/api/me'))).toBe('NOT_APPROVED');

    await call(SECOND_ADMIN, 'POST', `/api/accounts/${userId}/grant-request/approve`, {
      requestId: await waitingRequestId(ADMIN, userId),
      reason: 'ยืนยันการกลับมาปฏิบัติงานแล้ว',
    });
    expect((await call('test|two-person-8', 'GET', '/api/me')).status).toBe(200);
  });

  it('shows the waiting request on the account, with who asked, when and why', async () => {
    const userId = await createAccount('test|two-person-9');
    await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, asAuditor, {
      now: () => Date.parse('2026-12-10T03:00:00.000Z'),
    });

    const detail = (await (await call(SECOND_ADMIN, 'GET', `/api/accounts/${userId}`)).json()) as {
      account: { grantRequest: unknown };
    };
    expect(detail.account.grantRequest).toEqual({
      requestId: expect.any(String),
      kind: 'access',
      proposedAccess: { roles: asAuditor.roles, permissionSets: asAuditor.permissionSets },
      reason: asAuditor.reason,
      requestedBy: { userId: ADMIN_ID, displayName: 'ผู้ดูแลระบบ ทดสอบ' },
      requestedAt: '2026-12-10T03:00:00.000Z',
    });
    const list = (await (await call(SECOND_ADMIN, 'GET', '/api/accounts')).json()) as {
      accounts: { userId: string; grantRequestPending: boolean }[];
    };
    expect(list.accounts.find((account) => account.userId === userId)?.grantRequestPending).toBe(
      true,
    );
  });

  it('lets only one decision stand when approval and rejection arrive together', async () => {
    const person = 'test|two-person-10';
    const userId = await createAccount(person);
    await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, asAuditor);

    const decide = (who: string, decision: 'approve' | 'reject') =>
      call(who, 'POST', `/api/accounts/${userId}/grant-request/${decision}`, {
        requestId,
        reason: 'ตัดสิน',
      });
    const requestId = await waitingRequestId(ADMIN, userId);
    const [approved, rejected] = await Promise.all([
      decide(SECOND_ADMIN, 'approve'),
      decide(ADMIN, 'reject'),
    ]);

    const granted = (await call(person, 'POST', '/api/audit/search', {})).status === 200;
    expect([approved.status === 200, rejected.status === 200]).toEqual([granted, !granted]);
    expect([approved.status, rejected.status].sort()).toEqual([200, 409]);
  });

  it('refuses to approve a request once the account has changed since it was made', async () => {
    const person = 'test|two-person-12';
    const userId = await createAccount(person);
    await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, asAuditor);
    await call(SECOND_ADMIN, 'PUT', `/api/accounts/${userId}/access`, {
      roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
      permissionSets: [],
      reason: 'ย้ายไปหน่วยบริการ',
    });

    const approved = await call(
      SECOND_ADMIN,
      'POST',
      `/api/accounts/${userId}/grant-request/approve`,
      { requestId: await waitingRequestId(ADMIN, userId), reason: 'อนุมัติ' },
    );
    expect(approved.status).toBe(409);
    expect(await errorCode(approved)).toBe('REQUEST_STALE');
    expect((await call(person, 'POST', '/api/audit/search', {})).status).toBe(403);
  });

  it('counts a change of permission sets alone as a change to the account', async () => {
    const person = 'test|two-person-sets-only';
    const userId = await createAccount(person);
    await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, asAuditor);
    // Only a permission set changes while the request waits, written as any
    // future path might, without touching the roles (ADR-0038).
    await env.DB.prepare(
      "INSERT INTO platform_permission_set_grant (user_id, permission_set) VALUES (?, 'registry_steward')",
    )
      .bind(userId)
      .run();

    const approved = await call(
      SECOND_ADMIN,
      'POST',
      `/api/accounts/${userId}/grant-request/approve`,
      { requestId: await waitingRequestId(ADMIN, userId), reason: 'อนุมัติ' },
    );
    expect(approved.status).toBe(409);
    expect(await errorCode(approved)).toBe('REQUEST_STALE');
  });

  it('refuses to approve a request whose requester is no longer a System Administrator', async () => {
    const requesterId = '0b9f6a2e-0000-4000-8000-0000000000ab';
    await seedAccount(env.DB, {
      userId: requesterId,
      displayName: 'ผู้ดูแลระบบคนที่สาม ทดสอบ',
      status: 'approved',
      issuer: 'test',
      subject: 'sys-admin-3',
      roles: [{ role: 'system_administrator' }],
    });
    const person = 'test|two-person-13';
    const userId = await createAccount(person);
    await call('test|sys-admin-3', 'PUT', `/api/accounts/${userId}/access`, asAuditor);
    await call(SECOND_ADMIN, 'PUT', `/api/accounts/${requesterId}/status`, suspend);

    const approved = await call(
      SECOND_ADMIN,
      'POST',
      `/api/accounts/${userId}/grant-request/approve`,
      { requestId: await waitingRequestId(ADMIN, userId), reason: 'อนุมัติ' },
    );
    expect(approved.status).toBe(409);
    expect(await errorCode(approved)).toBe('REQUEST_STALE');
    expect((await call(person, 'POST', '/api/audit/search', {})).status).toBe(403);
  });

  it('makes linking a sign-in to a System Administrator wait for another one', async () => {
    const userId = '0b9f6a2e-0000-4000-8000-0000000000ac';
    await seedAccount(env.DB, {
      userId,
      displayName: 'ผู้ดูแลระบบคนที่สี่ ทดสอบ',
      status: 'approved',
      issuer: 'test',
      subject: 'two-person-14',
      roles: [{ role: 'system_administrator' }],
    });
    const phone = 'test|two-person-14-phone|new@example.test';
    const link = {
      signInReference: await referenceOf(phone),
      email: 'new@example.test',
      reason: 'เปลี่ยนโทรศัพท์',
    };

    const requested = await call(ADMIN, 'POST', `/api/accounts/${userId}/identities`, link);
    expect(requested.status).toBe(202);
    const detail = (await (await call(SECOND_ADMIN, 'GET', `/api/accounts/${userId}`)).json()) as {
      account: { grantRequest: { identity: unknown } };
    };
    expect(detail.account.grantRequest.identity).toEqual({
      issuer: 'test',
      signInReference: link.signInReference,
      email: 'new@example.test',
    });
    expect(await errorCode(await call(phone, 'GET', '/api/me'))).toBe('NOT_APPROVED');

    await call(SECOND_ADMIN, 'POST', `/api/accounts/${userId}/grant-request/approve`, {
      requestId: await waitingRequestId(ADMIN, userId),
      reason: 'ยืนยันกับเจ้าของบัญชีแล้ว',
    });
    const me = (await (await call(phone, 'GET', '/api/me')).json()) as { user: { userId: string } };
    expect(me.user.userId).toBe(userId);
  });

  it('lets nobody decide a request about their own account', async () => {
    const requesterId = '0b9f6a2e-0000-4000-8000-0000000000ad';
    await seedAccount(env.DB, {
      userId: requesterId,
      displayName: 'ผู้ดูแลระบบคนที่ห้า ทดสอบ',
      status: 'approved',
      issuer: 'test',
      subject: 'sys-admin-5',
      roles: [{ role: 'system_administrator' }],
    });
    await call(ADMIN, 'PUT', `/api/accounts/${requesterId}/access`, {
      roles: [{ role: 'system_administrator' }],
      permissionSets: ['audit_viewer'],
      reason: 'มอบหมายให้ตรวจสอบบันทึก',
    });

    for (const decision of ['approve', 'reject']) {
      const own = await call(
        'test|sys-admin-5',
        'POST',
        `/api/accounts/${requesterId}/grant-request/${decision}`,
        { requestId: await waitingRequestId(ADMIN, requesterId), reason: 'ตัดสินเอง' },
      );
      expect(own.status).toBe(403);
      expect(await errorCode(own)).toBe('SELF_CHANGE_REFUSED');
    }
  });

  it('approves only the request the approver saw, never one put in its place', async () => {
    const person = 'test|two-person-15';
    const userId = await createAccount(person);
    await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, asAuditor);
    const seen = await waitingRequestId(SECOND_ADMIN, userId);
    await call(ADMIN, 'POST', `/api/accounts/${userId}/grant-request/reject`, {
      requestId: seen,
      reason: 'ถอนคำขอ',
    });
    await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, {
      ...asAuditor,
      roles: [{ role: 'system_administrator' }],
      permissionSets: [],
    });

    const approved = await call(
      SECOND_ADMIN,
      'POST',
      `/api/accounts/${userId}/grant-request/approve`,
      { requestId: seen, reason: 'อนุมัติคำขอดูบันทึก' },
    );
    expect(approved.status).toBe(409);
    expect(await errorCode(approved)).toBe('REQUEST_DECIDED');
    const me = (await (await call(person, 'GET', '/api/me')).json()) as { roles: unknown[] };
    expect(me.roles).not.toContainEqual({ role: 'system_administrator' });
  });

  it('treats a sign-in linked while a request waits as a change that makes it stale', async () => {
    const userId = await createAccount('test|two-person-16');
    await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, {
      ...asAuditor,
      roles: [{ role: 'system_administrator' }],
      permissionSets: [],
    });
    const requestId = await waitingRequestId(SECOND_ADMIN, userId);
    const spare = 'test|two-person-16-spare|new@example.test';
    const linked = await call(ADMIN, 'POST', `/api/accounts/${userId}/identities`, {
      signInReference: await referenceOf(spare),
      email: 'new@example.test',
      reason: 'เพิ่มบัญชีสำรอง',
    });
    expect(linked.status).toBe(201);

    const approved = await call(
      SECOND_ADMIN,
      'POST',
      `/api/accounts/${userId}/grant-request/approve`,
      { requestId, reason: 'อนุมัติ' },
    );
    expect(approved.status).toBe(409);
    expect(await errorCode(approved)).toBe('REQUEST_STALE');
    const me = (await (await call(spare, 'GET', '/api/me')).json()) as { roles: unknown[] };
    expect(me.roles).not.toContainEqual({ role: 'system_administrator' });
  });

  it('refuses as stale a request to link a sign-in that was linked elsewhere first', async () => {
    const userId = '0b9f6a2e-0000-4000-8000-0000000000ae';
    await seedAccount(env.DB, {
      userId,
      displayName: 'ผู้ดูแลระบบคนที่หก ทดสอบ',
      status: 'approved',
      issuer: 'test',
      subject: 'two-person-17',
      roles: [{ role: 'system_administrator' }],
    });
    const phone = 'test|two-person-17-phone|new@example.test';
    const link = {
      signInReference: await referenceOf(phone),
      email: 'new@example.test',
      reason: 'เปลี่ยนโทรศัพท์',
    };
    await call(ADMIN, 'POST', `/api/accounts/${userId}/identities`, link);
    const requestId = await waitingRequestId(SECOND_ADMIN, userId);
    const elsewhere = await createAccount('test|two-person-17-other');
    expect((await call(ADMIN, 'POST', `/api/accounts/${elsewhere}/identities`, link)).status).toBe(
      201,
    );

    const approved = await call(
      SECOND_ADMIN,
      'POST',
      `/api/accounts/${userId}/grant-request/approve`,
      { requestId, reason: 'อนุมัติ' },
    );
    expect(approved.status).toBe(409);
    expect(await errorCode(approved)).toBe('REQUEST_STALE');
  });

  it('never lets a sign-in linked during an approval ride along with the grant', async () => {
    const userId = await createAccount('test|two-person-18');
    await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, {
      ...asAuditor,
      roles: [{ role: 'system_administrator' }],
      permissionSets: [],
    });
    const requestId = await waitingRequestId(SECOND_ADMIN, userId);
    const spare = 'test|two-person-18-spare|new@example.test';
    const link = {
      signInReference: await referenceOf(spare),
      email: 'new@example.test',
      reason: 'เพิ่มบัญชีสำรอง',
    };

    const [approved, linked] = await Promise.all([
      call(SECOND_ADMIN, 'POST', `/api/accounts/${userId}/grant-request/approve`, {
        requestId,
        reason: 'อนุมัติ',
      }),
      call(ADMIN, 'POST', `/api/accounts/${userId}/identities`, link),
    ]);

    // A link made straight away (201) means the account held no guarded grant yet,
    // so the approval must then have found the account changed.
    expect([approved.status, linked.status]).not.toEqual([200, 201]);
    expect([200, 409]).toContain(approved.status);
  });

  it('keeps a request standing when a status change changes nothing', async () => {
    const userId = await createAccount('test|two-person-19');
    await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, asAuditor);
    await call(ADMIN, 'PUT', `/api/accounts/${userId}/status`, {
      status: 'approved',
      reason: 'ยืนยันสถานะเดิม',
    });

    const approved = await call(
      SECOND_ADMIN,
      'POST',
      `/api/accounts/${userId}/grant-request/approve`,
      { requestId: await waitingRequestId(ADMIN, userId), reason: 'อนุมัติ' },
    );
    expect(approved.status).toBe(200);
  });

  it('keeps no copy of a requested sign-in once the request is decided', async () => {
    const userId = '0b9f6a2e-0000-4000-8000-0000000000af';
    await seedAccount(env.DB, {
      userId,
      displayName: 'ผู้ดูแลระบบคนที่เจ็ด ทดสอบ',
      status: 'approved',
      issuer: 'test',
      subject: 'two-person-20',
      roles: [{ role: 'system_administrator' }],
    });
    const phone = 'test|two-person-20-phone|new@example.test';
    await call(ADMIN, 'POST', `/api/accounts/${userId}/identities`, {
      signInReference: await referenceOf(phone),
      email: 'new@example.test',
      reason: 'เปลี่ยนโทรศัพท์',
    });
    await call(SECOND_ADMIN, 'POST', `/api/accounts/${userId}/grant-request/reject`, {
      requestId: await waitingRequestId(ADMIN, userId),
      reason: 'ไม่ใช่โทรศัพท์ของผู้ใช้',
    });

    // Retention is the behaviour under test (ADR-0037), so it is read where it is kept.
    const kept = await env.DB.prepare(
      `SELECT identity_issuer, identity_subject, identity_email
         FROM platform_grant_request WHERE user_id = ?`,
    )
      .bind(userId)
      .first();
    expect(kept).toEqual({ identity_issuer: null, identity_subject: null, identity_email: null });
  });

  it('lets only one of two racing requests wait, and refuses the other as pending', async () => {
    const userId = await createAccount('test|two-person-21');
    const [first, second] = await Promise.all([
      call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, asAuditor),
      call(SECOND_ADMIN, 'PUT', `/api/accounts/${userId}/access`, asAuditor),
    ]);

    expect([first.status, second.status].sort()).toEqual([202, 409]);
    expect(await errorCode(first.status === 409 ? first : second)).toBe('REQUEST_PENDING');
  });

  it('gives the grant once another System Administrator approves the request', async () => {
    const person = 'test|two-person-4';
    const userId = await createAccount(person);
    await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, asAuditor);

    const approved = await call(
      SECOND_ADMIN,
      'POST',
      `/api/accounts/${userId}/grant-request/approve`,
      {
        requestId: await waitingRequestId(ADMIN, userId),
        reason: 'ตรวจคำสั่งที่ 2/2569 แล้ว',
      },
    );
    expect(approved.status).toBe(200);
    expect((await call(person, 'POST', '/api/audit/search', {})).status).toBe(200);

    const entries = (await auditEntries({ targetReference: userId })) as (Entry & {
      actorId: string;
    })[];
    expect(
      entries
        .filter((entry) => entry.action.startsWith('account.grant'))
        .map((entry) => [entry.action, entry.actorId, entry.reason]),
    ).toEqual([
      ['account.grant.approve', '0b9f6a2e-0000-4000-8000-0000000000e3', 'ตรวจคำสั่งที่ 2/2569 แล้ว'],
      ['account.grant.request', ADMIN_ID, asAuditor.reason],
    ]);
  });
});

const suspend = { status: 'suspended', reason: 'ย้ายไปปฏิบัติงานที่อื่น' };

/** District Health Office Staff who may also read the Audit Log: a guarded grant. */
const asAuditor = {
  roles: [{ role: 'district_health_office_staff' }],
  permissionSets: ['audit_viewer'],
  reason: 'มอบหมายให้ตรวจสอบบันทึกตามคำสั่งที่ 2/2569',
};

function newAccount(reference: string) {
  return {
    displayName: 'ผู้ใช้ใหม่ ทดสอบ',
    signInReference: reference,
    email: 'new@example.test',
    roles: [{ role: 'district_health_office_staff' }],
    permissionSets: [],
    reason: 'เริ่มงานตามคำสั่งที่ 1/2569',
  };
}

/** The test identity with the email the System Administrator is given, as the provider would send it. */
function withEmail(identity: string): string {
  return identity.split('|').length === 2 ? `${identity}|new@example.test` : identity;
}

async function createAccount(
  identity: string,
  access: Record<string, unknown> = {},
): Promise<string> {
  const reference = await referenceOf(withEmail(identity));
  const response = await call(ADMIN, 'POST', '/api/accounts', {
    ...newAccount(reference),
    ...access,
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { userId: string }).userId;
}

const AUDITOR = 'test|account-auditor';

interface Entry {
  action: string;
  reason: string | null;
}

async function auditEntries(filters: Record<string, string>): Promise<Entry[]> {
  const response = await call(AUDITOR, 'POST', '/api/audit/search', { filters });
  expect(response.status).toBe(200);
  return ((await response.json()) as { entries: Entry[] }).entries;
}

/** The waiting request's ID, as the account's page shows it to a System Administrator. */
async function waitingRequestId(who: string, userId: string): Promise<string> {
  const response = await call(who, 'GET', `/api/accounts/${userId}`);
  return ((await response.json()) as { account: { grantRequest: { requestId: string } } }).account
    .grantRequest.requestId;
}

async function auditActions(filters: Record<string, string>): Promise<string[]> {
  return (await auditEntries(filters)).map((entry) => entry.action);
}

beforeAll(async () => {
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000000e2',
    displayName: 'ผู้ตรวจสอบ ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: 'account-auditor',
    permissionSets: ['audit_viewer'],
  });
});
