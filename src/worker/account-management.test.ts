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
    const person = 'test|reviewer-1';
    const userId = '0b9f6a2e-0000-4000-8000-0000000000f9';
    await seedAccount(env.DB, {
      userId,
      displayName: 'ผู้ทบทวนการส่งต่อ ทดสอบ',
      status: 'approved',
      issuer: 'test',
      subject: 'reviewer-1',
      roles: [{ role: 'district_health_office_staff' }],
      permissionSets: ['delivery_reviewer'],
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
    expect(me.permissionSets).toEqual(['delivery_reviewer', 'registry_steward']);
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

describe('one System Administrator grants alone (ADR-0041, BEH-073)', () => {
  it('gives another account the System Administrator role and the Audit Viewer set at once, on the record', async () => {
    const person = 'test|at-once-1';
    const userId = await createAccount(person);
    const grant = {
      roles: [{ role: 'district_health_office_staff' }, { role: 'system_administrator' }],
      permissionSets: ['audit_viewer'],
      reason: 'มอบหมายตามคำสั่งที่ 2/2569',
    };

    const changed = await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, grant);
    expect(changed.status).toBe(200);
    expect(await changed.json()).toEqual({ ok: true });
    expect((await call(person, 'POST', '/api/audit/search', {})).status).toBe(200);
    expect((await call(person, 'GET', '/api/accounts')).status).toBe(200);

    const entries = await auditEntries({
      targetReference: userId,
      action: 'account.access.change',
    });
    expect(entries).toEqual([
      expect.objectContaining({ actorId: ADMIN_ID, outcome: 'granted', reason: grant.reason }),
    ]);
  });

  it('reactivates a suspended System Administrator at once', async () => {
    const userId = '0b9f6a2e-0000-4000-8000-0000000000a9';
    await seedAccount(env.DB, {
      userId,
      displayName: 'ผู้ดูแลระบบที่ถูกระงับ ทดสอบ',
      status: 'suspended',
      issuer: 'test',
      subject: 'at-once-2',
      roles: [{ role: 'system_administrator' }],
    });
    const reactivate = { status: 'approved', reason: 'กลับมาปฏิบัติงาน' };

    const changed = await call(ADMIN, 'PUT', `/api/accounts/${userId}/status`, reactivate);
    expect(changed.status).toBe(200);
    expect((await call('test|at-once-2', 'GET', '/api/accounts')).status).toBe(200);
    expect(await auditEntries({ targetReference: userId, action: 'account.reactivate' })).toEqual([
      expect.objectContaining({ actorId: ADMIN_ID, outcome: 'granted', reason: reactivate.reason }),
    ]);
  });

  it('links a further sign-in to a System Administrator at once', async () => {
    const userId = '0b9f6a2e-0000-4000-8000-0000000000ac';
    await seedAccount(env.DB, {
      userId,
      displayName: 'ผู้ดูแลระบบคนที่สี่ ทดสอบ',
      status: 'approved',
      issuer: 'test',
      subject: 'at-once-3',
      roles: [{ role: 'system_administrator' }],
    });
    const phone = 'test|at-once-3-phone|new@example.test';
    const link = {
      signInReference: await referenceOf(phone),
      email: 'new@example.test',
      reason: 'เปลี่ยนโทรศัพท์',
    };

    const linked = await call(ADMIN, 'POST', `/api/accounts/${userId}/identities`, link);
    expect(linked.status).toBe(201);
    const me = (await (await call(phone, 'GET', '/api/me')).json()) as { user: { userId: string } };
    expect(me.user.userId).toBe(userId);
    expect(
      await auditEntries({ targetReference: userId, action: 'account.identity.link' }),
    ).toEqual([
      expect.objectContaining({ actorId: ADMIN_ID, outcome: 'granted', reason: link.reason }),
    ]);
  });

  it('creates an account that is a System Administrator and an Audit Viewer from the start', async () => {
    const person = 'test|at-once-4|new@example.test';
    const created = await call(ADMIN, 'POST', '/api/accounts', {
      ...newAccount(await referenceOf(person)),
      roles: [{ role: 'system_administrator' }],
      permissionSets: ['audit_viewer'],
    });
    expect(created.status).toBe(201);
    const { userId } = (await created.json()) as { userId: string };

    expect((await call(person, 'GET', '/api/accounts')).status).toBe(200);
    expect((await call(person, 'POST', '/api/audit/search', {})).status).toBe(200);
    expect(await auditEntries({ targetReference: userId, action: 'account.create' })).toEqual([
      expect.objectContaining({
        actorId: ADMIN_ID,
        outcome: 'granted',
        reason: 'เริ่มงานตามคำสั่งที่ 1/2569',
      }),
    ]);
  });

  it('lets a System Administrator change their own account, a health-data role included, on the record', async () => {
    const ownId = '0b9f6a2e-0000-4000-8000-0000000000b1';
    const own = 'test|own-admin-1';
    await seedAccount(env.DB, {
      userId: ownId,
      displayName: 'ผู้ดูแลระบบที่แก้บัญชีตนเอง ทดสอบ',
      status: 'approved',
      issuer: 'test',
      subject: 'own-admin-1',
      roles: [{ role: 'system_administrator' }],
    });
    const access = {
      roles: [{ role: 'district_health_office_staff' }, { role: 'system_administrator' }],
      permissionSets: ['audit_viewer'],
      reason: 'ผู้ดูแลระบบคนเดียวของสำนักงานทำทุกหน้าที่',
    };

    expect((await call(own, 'PUT', `/api/accounts/${ownId}/access`, access)).status).toBe(200);
    expect(await (await call(own, 'GET', '/api/me')).json()).toEqual(
      expect.objectContaining({ roles: access.roles, permissionSets: ['audit_viewer'] }),
    );

    const phone = 'test|own-admin-1-phone|new@example.test';
    const link = {
      signInReference: await referenceOf(phone),
      email: 'new@example.test',
      reason: 'เพิ่มโทรศัพท์ของตนเอง',
    };
    expect((await call(own, 'POST', `/api/accounts/${ownId}/identities`, link)).status).toBe(201);
    expect((await call(phone, 'GET', '/api/me')).status).toBe(200);

    // Other System Administrators stay, so suspending one's own account is allowed.
    expect((await call(own, 'PUT', `/api/accounts/${ownId}/status`, suspend)).status).toBe(200);
    expect(await errorCode(await call(own, 'GET', '/api/me'))).toBe('NOT_APPROVED');

    const entries = (await auditEntries({ targetReference: ownId, actorId: ownId })) as (Entry & {
      outcome: string;
    })[];
    expect(entries.map((entry) => [entry.action, entry.outcome, entry.reason])).toEqual([
      ['account.suspend', 'granted', suspend.reason],
      ['account.identity.link', 'granted', link.reason],
      ['account.access.change', 'granted', access.reason],
    ]);
  });

  it('grants the module activation approver set on creation and by a change of access, and takes it away when a change leaves it out', async () => {
    const person = 'test|approver-2|new@example.test';
    const created = await call(ADMIN, 'POST', '/api/accounts', {
      ...newAccount(await referenceOf(person)),
      permissionSets: ['module_activation_approver'],
    });
    expect(created.status).toBe(201);
    const { userId } = (await created.json()) as { userId: string };
    expect((await call(person, 'GET', '/api/module-activation')).status).toBe(200);

    const without = {
      roles: [{ role: 'district_health_office_staff' }],
      permissionSets: ['registry_steward'],
      reason: 'มอบหมายงานทะเบียนแทน',
    };
    expect((await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, without)).status).toBe(200);
    expect((await call(person, 'GET', '/api/module-activation')).status).toBe(403);

    const withIt = {
      ...without,
      permissionSets: ['registry_steward', 'module_activation_approver'],
      reason: 'มอบหมายให้อนุมัติการเปิดใช้โมดูล',
    };
    expect((await call(ADMIN, 'PUT', `/api/accounts/${userId}/access`, withIt)).status).toBe(200);
    expect((await call(person, 'GET', '/api/module-activation')).status).toBe(200);
  });

  it('lets a System Administrator give their own account the module activation approver set, on the record', async () => {
    const ownId = '0b9f6a2e-0000-4000-8000-0000000000b2';
    const own = 'test|own-admin-2';
    await seedAccount(env.DB, {
      userId: ownId,
      displayName: 'ผู้ดูแลระบบที่อนุมัติโมดูลเอง ทดสอบ',
      status: 'approved',
      issuer: 'test',
      subject: 'own-admin-2',
      roles: [{ role: 'system_administrator' }],
    });
    expect((await call(own, 'GET', '/api/module-activation')).status).toBe(403);
    const access = {
      roles: [{ role: 'system_administrator' }],
      permissionSets: ['module_activation_approver'],
      reason: 'ผู้ดูแลระบบคนเดียวของสำนักงานเป็นผู้อนุมัติการเปิดใช้โมดูล',
    };

    expect((await call(own, 'PUT', `/api/accounts/${ownId}/access`, access)).status).toBe(200);
    expect((await call(own, 'GET', '/api/module-activation')).status).toBe(200);
    expect(await auditEntries({ targetReference: ownId, action: 'account.access.change' })).toEqual(
      [expect.objectContaining({ actorId: ownId, outcome: 'granted', reason: access.reason })],
    );
  });

  it('has no Grant Request: one left in the table cannot be decided, and no account shows one', async () => {
    const person = 'test|no-grant-request';
    const userId = await createAccount(person);
    // A request left waiting from before ADR-0041; the table is kept until a later migration.
    await env.DB.prepare(
      `INSERT INTO platform_grant_request
         (request_id, user_id, kind, proposed_access, base_version, reason, requested_by, requested_at)
       VALUES ('r-left-over', ?, 'access', ?,
               (SELECT access_version FROM platform_user_account WHERE user_id = ?), ?, ?, ?)`,
    )
      .bind(
        userId,
        JSON.stringify({
          roles: [{ role: 'district_health_office_staff' }],
          permissionSets: ['audit_viewer'],
        }),
        userId,
        'มอบหมายให้ตรวจสอบบันทึก',
        ADMIN_ID,
        '2026-12-09T03:00:00.000Z',
      )
      .run();

    for (const decision of ['approve', 'reject']) {
      const response = await call(
        SECOND_ADMIN,
        'POST',
        `/api/accounts/${userId}/grant-request/${decision}`,
        { requestId: 'r-left-over', reason: 'ตัดสินคำขอที่ค้าง' },
      );
      expect(response.status).toBe(404);
    }
    expect((await call(person, 'POST', '/api/audit/search', {})).status).toBe(403);

    const detail = (await (await call(ADMIN, 'GET', `/api/accounts/${userId}`)).json()) as {
      account: Record<string, unknown>;
    };
    expect(detail.account).not.toHaveProperty('grantRequest');
    const list = (await (await call(ADMIN, 'GET', '/api/accounts')).json()) as {
      accounts: Record<string, unknown>[];
    };
    expect(list.accounts.find((account) => account.userId === userId)).not.toHaveProperty(
      'grantRequestPending',
    );
  });
});

const suspend = { status: 'suspended', reason: 'ย้ายไปปฏิบัติงานที่อื่น' };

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
