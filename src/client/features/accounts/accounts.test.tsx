import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000000e1';
const STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000000f1';

const ADMIN_ME = {
  user: { userId: ADMIN_ID, displayName: 'ผู้ดูแลระบบ ทดสอบ' },
  roles: [{ role: 'system_administrator' }],
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: [],
};

const STAFF = {
  userId: STAFF_ID,
  displayName: 'สมศรี ทดสอบ',
  status: 'approved',
  roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
  permissionSets: ['identifier_reveal'],
  lastSignInAt: '2026-12-01T01:00:00.000Z',
};

/** A request, made by another System Administrator, that waits for a decision. */
const GRANT_REQUEST = {
  requestId: 'r-0001',
  kind: 'access',
  proposedAccess: {
    roles: [{ role: 'district_health_office_staff' }],
    permissionSets: ['audit_viewer'],
  },
  reason: 'มอบหมายตามคำสั่งที่ 2/2569',
  requestedBy: {
    userId: '0b9f6a2e-0000-4000-8000-0000000000e3',
    displayName: 'ผู้ดูแลระบบคนที่สอง ทดสอบ',
  },
  requestedAt: '2026-12-10T03:00:00.000Z',
};

type Route = (body: unknown) => Response;

/** Serves the API by "METHOD /path"; records each request's body. */
function serve(routes: Record<string, Route>) {
  const calls: { key: string; body: unknown }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = input instanceof Request ? input : undefined;
    const href = request ? request.url : String(input);
    const method = (request?.method ?? init?.method ?? 'GET').toUpperCase();
    const text = request ? await request.clone().text() : init?.body ? String(init.body) : '';
    const body: unknown = text ? JSON.parse(text) : undefined;
    const key = `${method} ${new URL(href, 'https://caremap.test').pathname}`;
    calls.push({ key, body });
    const route = routes[key];
    return route
      ? route(body)
      : Response.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 });
  });
  return calls;
}

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('account management screens', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("makes account management a System Administrator's home, linking only to accounts", async () => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      'GET /api/accounts': () => Response.json({ accounts: [STAFF] }),
    });
    renderAt('/');

    const table = await screen.findByRole('table');
    const row = within(table).getByRole('row', { name: /สมศรี ทดสอบ/ });
    expect(within(row).getByText('เจ้าหน้าที่หน่วยบริการ (SU-SYN-01)')).toBeInTheDocument();
    expect(within(row).getByText('การเปิดดูเลขเต็ม')).toBeInTheDocument();
    expect(within(row).getByText('ใช้งานได้')).toBeInTheDocument();
    for (const link of within(screen.getByRole('main')).getAllByRole('link')) {
      expect(link.getAttribute('href')).toMatch(/^\/accounts(\/|$)/);
    }
  });

  it('marks an account whose grant request waits for a decision', async () => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      'GET /api/accounts': () =>
        Response.json({ accounts: [{ ...STAFF, grantRequestPending: true }] }),
    });
    renderAt('/accounts');

    const row = within(await screen.findByRole('table')).getByRole('row', { name: /สมศรี ทดสอบ/ });
    expect(within(row).getByText('มีคำขอรออนุมัติ')).toBeInTheDocument();
  });

  it('keeps the office home for someone who is also District Health Office Staff', async () => {
    serve({
      'GET /api/me': () =>
        Response.json({
          ...ADMIN_ME,
          roles: [{ role: 'district_health_office_staff' }, { role: 'system_administrator' }],
        }),
    });
    renderAt('/');
    expect(await screen.findByRole('link', { name: 'บัญชีผู้ใช้' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('adds an account bound by the sign-in reference and opens it', async () => {
    const calls = serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      'POST /api/accounts': () => Response.json({ userId: STAFF_ID }, { status: 201 }),
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({ account: { ...STAFF, identities: [] } }),
    });
    renderAt('/accounts/new');

    await userEvent.type(await screen.findByLabelText('รหัสอ้างอิงการเข้าสู่ระบบ'), 'K7PQ-3MZA');
    await userEvent.type(screen.getByLabelText('อีเมล (ใช้ตรวจทานเท่านั้น)'), 'somsri@example.test');
    await userEvent.type(screen.getByLabelText('ชื่อที่แสดง'), 'สมศรี ทดสอบ');
    await userEvent.click(screen.getByRole('checkbox', { name: 'เจ้าหน้าที่หน่วยบริการ' }));
    await userEvent.type(screen.getByLabelText('รหัสหน่วยบริการ'), 'SU-SYN-01');
    await userEvent.click(screen.getByRole('checkbox', { name: /การเปิดดูเลขเต็ม/ }));
    await userEvent.type(screen.getByLabelText('เหตุผล'), 'เริ่มงานตามคำสั่ง');
    await userEvent.click(screen.getByRole('button', { name: 'เพิ่มบัญชี' }));

    expect(await screen.findByRole('heading', { name: 'สมศรี ทดสอบ' })).toBeInTheDocument();
    expect(calls.find((call) => call.key === 'POST /api/accounts')?.body).toEqual({
      signInReference: 'K7PQ-3MZA',
      email: 'somsri@example.test',
      displayName: 'สมศรี ทดสอบ',
      roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
      permissionSets: ['identifier_reveal'],
      reason: 'เริ่มงานตามคำสั่ง',
    });
  });

  it('names each permission set by its label alone, with what it needs as its description', async () => {
    serve({ 'GET /api/me': () => Response.json(ADMIN_ME) });
    renderAt('/accounts/new');
    const steward = await screen.findByRole('checkbox', {
      name: 'ผู้ดูแลความถูกต้องของทะเบียน',
    });
    expect(steward).toHaveAccessibleDescription('ใช้ได้กับเจ้าหน้าที่ สสอ. เท่านั้น');
    expect(screen.getAllByRole('checkbox', { name: 'เจ้าหน้าที่ สสอ.' })).toHaveLength(1);
  });

  // Names the set without "เหตุการณ์", which in Care Map means a hazard event (critique F3).
  it('names the delivery reviewer an account holds, but offers it nowhere to grant', async () => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      'GET /api/accounts': () =>
        Response.json({ accounts: [{ ...STAFF, permissionSets: ['delivery_reviewer'] }] }),
    });
    renderAt('/');

    const row = within(await screen.findByRole('table')).getByRole('row', { name: /สมศรี ทดสอบ/ });
    expect(within(row).getByText('ทบทวนการส่งต่อระหว่างโมดูลที่ค้าง')).toBeInTheDocument();

    renderAt('/accounts/new');
    await screen.findByRole('checkbox', { name: 'ผู้ดูแลความถูกต้องของทะเบียน' });
    expect(
      screen.queryByRole('checkbox', { name: 'ทบทวนการส่งต่อระหว่างโมดูลที่ค้าง' }),
    ).not.toBeInTheDocument();
  });

  it('asks for a role before sending anything', async () => {
    const calls = serve({ 'GET /api/me': () => Response.json(ADMIN_ME) });
    renderAt('/accounts/new');
    await userEvent.type(await screen.findByLabelText('รหัสอ้างอิงการเข้าสู่ระบบ'), 'K7PQ-3MZA');
    await userEvent.type(screen.getByLabelText('อีเมล (ใช้ตรวจทานเท่านั้น)'), 'x@example.test');
    await userEvent.type(screen.getByLabelText('ชื่อที่แสดง'), 'ใครสักคน');
    await userEvent.type(screen.getByLabelText('เหตุผล'), 'ทดสอบ');
    await userEvent.click(screen.getByRole('button', { name: 'เพิ่มบัญชี' }));

    expect(await screen.findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(
      'เลือกบทบาทอย่างน้อยหนึ่งบทบาท',
    );
    expect(calls.some((call) => call.key === 'POST /api/accounts')).toBe(false);
  });

  it('says in words why a binding was refused', async () => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      'POST /api/accounts': () =>
        Response.json({ error: { code: 'EMAIL_MISMATCH', message: 'x' } }, { status: 409 }),
    });
    renderAt('/accounts/new');
    await userEvent.type(await screen.findByLabelText('รหัสอ้างอิงการเข้าสู่ระบบ'), 'K7PQ-3MZA');
    await userEvent.type(screen.getByLabelText('อีเมล (ใช้ตรวจทานเท่านั้น)'), 'x@example.test');
    await userEvent.type(screen.getByLabelText('ชื่อที่แสดง'), 'ใครสักคน');
    await userEvent.click(screen.getByRole('checkbox', { name: 'เจ้าหน้าที่ สสอ.' }));
    await userEvent.type(screen.getByLabelText('เหตุผล'), 'ทดสอบ');
    await userEvent.click(screen.getByRole('button', { name: 'เพิ่มบัญชี' }));

    expect(await screen.findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(
      'อีเมลไม่ตรงกับการเข้าสู่ระบบของรหัสอ้างอิงนี้',
    );
  });

  it('tells the System Administrator that a sign-in reference lasts seven days', async () => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      'POST /api/accounts': () =>
        Response.json({ error: { code: 'REFERENCE_NOT_FOUND', message: 'x' } }, { status: 422 }),
    });
    renderAt('/accounts/new');
    await userEvent.type(await screen.findByLabelText('รหัสอ้างอิงการเข้าสู่ระบบ'), 'K7PQ-3MZA');
    await userEvent.type(screen.getByLabelText('อีเมล (ใช้ตรวจทานเท่านั้น)'), 'x@example.test');
    await userEvent.type(screen.getByLabelText('ชื่อที่แสดง'), 'ใครสักคน');
    await userEvent.click(screen.getByRole('checkbox', { name: 'เจ้าหน้าที่ สสอ.' }));
    await userEvent.type(screen.getByLabelText('เหตุผล'), 'ทดสอบ');
    await userEvent.click(screen.getByRole('button', { name: 'เพิ่มบัญชี' }));

    expect(await screen.findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(
      'ไม่พบการเข้าสู่ระบบที่มีรหัสอ้างอิงนี้ในช่วง 7 วัน',
    );
  });

  it('explains that a System Administrator or Audit Viewer is granted after the account exists', async () => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      'POST /api/accounts': () =>
        Response.json({ error: { code: 'GRANT_NEEDS_APPROVAL', message: 'x' } }, { status: 422 }),
    });
    renderAt('/accounts/new');
    await userEvent.type(await screen.findByLabelText('รหัสอ้างอิงการเข้าสู่ระบบ'), 'K7PQ-3MZA');
    await userEvent.type(screen.getByLabelText('อีเมล (ใช้ตรวจทานเท่านั้น)'), 'x@example.test');
    await userEvent.type(screen.getByLabelText('ชื่อที่แสดง'), 'ใครสักคน');
    await userEvent.click(screen.getByRole('checkbox', { name: 'ผู้ดูแลระบบ' }));
    await userEvent.type(screen.getByLabelText('เหตุผล'), 'ทดสอบ');
    await userEvent.click(screen.getByRole('button', { name: 'เพิ่มบัญชี' }));

    expect(await screen.findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(
      'ให้สร้างบัญชีก่อน แล้วจึงขอบทบาทผู้ดูแลระบบหรือสิทธิ์ดูบันทึกการตรวจสอบ ซึ่งต้องให้ผู้ดูแลระบบอีกคนอนุมัติ',
    );
  });

  it('says a change waits while a grant request for the account is undecided', async () => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({ account: { ...STAFF, identities: [], grantRequest: null } }),
      [`PUT /api/accounts/${STAFF_ID}/access`]: () =>
        Response.json({ error: { code: 'REQUEST_PENDING', message: 'x' } }, { status: 409 }),
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: 'บทบาทและชุดสิทธิ์' })).closest(
      'section',
    )!;
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'ปรับสิทธิ์');
    await userEvent.click(within(section).getByRole('button', { name: 'บันทึกบทบาทและชุดสิทธิ์' }));

    expect(await within(section).findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(
      'บัญชีนี้มีคำขอที่รออนุมัติอยู่ ให้ตัดสินคำขอนั้นก่อน',
    );
  });

  it('suspends another account with a reason', async () => {
    const calls = serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({ account: { ...STAFF, identities: [] } }),
      [`PUT /api/accounts/${STAFF_ID}/status`]: () => Response.json({ ok: true }),
    });
    renderAt(`/accounts/${STAFF_ID}`);

    const section = (await screen.findByRole('heading', { name: 'สถานะบัญชี' })).closest('section')!;
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'ลาออก');
    await userEvent.click(within(section).getByRole('button', { name: 'ระงับบัญชี' }));

    await vi.waitFor(() =>
      expect(
        calls.find((call) => call.key === `PUT /api/accounts/${STAFF_ID}/status`)?.body,
      ).toEqual({ status: 'suspended', reason: 'ลาออก' }),
    );
  });

  it('says a System Administrator or Audit Viewer grant now waits for another System Administrator', async () => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({ account: { ...STAFF, identities: [], grantRequest: null } }),
      [`PUT /api/accounts/${STAFF_ID}/access`]: () =>
        Response.json({ pending: true }, { status: 202 }),
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: 'บทบาทและชุดสิทธิ์' })).closest(
      'section',
    )!;
    await userEvent.click(within(section).getByRole('checkbox', { name: 'ดูบันทึกการตรวจสอบ' }));
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'มอบหมายตามคำสั่ง');
    await userEvent.click(within(section).getByRole('button', { name: 'บันทึกบทบาทและชุดสิทธิ์' }));

    expect(await within(section).findByRole('status')).toHaveTextContent(
      'ส่งคำขอแล้ว ยังไม่มีผลจนกว่าผู้ดูแลระบบอีกคนจะอนุมัติ',
    );
  });

  it('lets another System Administrator approve a waiting request, with a reason', async () => {
    const calls = serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({ account: { ...STAFF, identities: [], grantRequest: GRANT_REQUEST } }),
      [`POST /api/accounts/${STAFF_ID}/grant-request/approve`]: () => Response.json({ ok: true }),
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: 'คำขอที่รออนุมัติ' })).closest(
      'section',
    )!;
    expect(within(section).getByText('ดูบันทึกการตรวจสอบ')).toBeInTheDocument();
    expect(within(section).getByText(/ผู้ดูแลระบบคนที่สอง ทดสอบ/)).toBeInTheDocument();
    expect(within(section).getByText('มอบหมายตามคำสั่งที่ 2/2569')).toBeInTheDocument();

    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'ตรวจคำสั่งแล้ว');
    await userEvent.click(within(section).getByRole('button', { name: 'อนุมัติ' }));

    await vi.waitFor(() =>
      expect(
        calls.find((call) => call.key === `POST /api/accounts/${STAFF_ID}/grant-request/approve`)
          ?.body,
      ).toEqual({ requestId: 'r-0001', reason: 'ตรวจคำสั่งแล้ว' }),
    );
  });

  it('lets a System Administrator reject a waiting request, with a reason', async () => {
    const calls = serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({ account: { ...STAFF, identities: [], grantRequest: GRANT_REQUEST } }),
      [`POST /api/accounts/${STAFF_ID}/grant-request/reject`]: () => Response.json({ ok: true }),
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: 'คำขอที่รออนุมัติ' })).closest(
      'section',
    )!;
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'ไม่พบคำสั่ง');
    await userEvent.click(within(section).getByRole('button', { name: 'ไม่อนุมัติ' }));

    await vi.waitFor(() =>
      expect(
        calls.find((call) => call.key === `POST /api/accounts/${STAFF_ID}/grant-request/reject`)
          ?.body,
      ).toEqual({ requestId: 'r-0001', reason: 'ไม่พบคำสั่ง' }),
    );
    expect(calls.some((call) => call.key.endsWith('/grant-request/approve'))).toBe(false);
  });

  it('offers the System Administrator who asked no way to approve their own request', async () => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({
          account: {
            ...STAFF,
            identities: [],
            grantRequest: {
              ...GRANT_REQUEST,
              requestedBy: { userId: ADMIN_ID, displayName: 'ผู้ดูแลระบบ ทดสอบ' },
            },
          },
        }),
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: 'คำขอที่รออนุมัติ' })).closest(
      'section',
    )!;
    expect(within(section).queryByRole('button', { name: 'อนุมัติ' })).not.toBeInTheDocument();
    expect(within(section).getByText('คุณเป็นผู้ขอ จึงต้องให้ผู้ดูแลระบบคนอื่นอนุมัติ')).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: 'ไม่อนุมัติ' })).toBeInTheDocument();
  });

  it('says linking a sign-in to a System Administrator now waits for another one', async () => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({ account: { ...STAFF, identities: [], grantRequest: null } }),
      [`POST /api/accounts/${STAFF_ID}/identities`]: () =>
        Response.json({ pending: true }, { status: 202 }),
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: 'ผูกการเข้าสู่ระบบเพิ่ม' })).closest(
      'section',
    )!;
    await userEvent.type(within(section).getByLabelText('รหัสอ้างอิงการเข้าสู่ระบบ'), 'K7PQ-3MZA');
    await userEvent.type(within(section).getByLabelText('อีเมล (ใช้ตรวจทานเท่านั้น)'), 'x@example.test');
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'เปลี่ยนโทรศัพท์');
    await userEvent.click(within(section).getByRole('button', { name: 'ผูกการเข้าสู่ระบบ' }));

    expect(await within(section).findByRole('status')).toHaveTextContent(
      'ส่งคำขอแล้ว ยังไม่มีผลจนกว่าผู้ดูแลระบบอีกคนจะอนุมัติ',
    );
  });

  it('says reactivating a suspended System Administrator now waits for another one', async () => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({
          account: {
            ...STAFF,
            status: 'suspended',
            roles: [{ role: 'system_administrator' }],
            permissionSets: [],
            identities: [],
            grantRequest: null,
          },
        }),
      [`PUT /api/accounts/${STAFF_ID}/status`]: () =>
        Response.json({ pending: true }, { status: 202 }),
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: 'สถานะบัญชี' })).closest('section')!;
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'กลับมาปฏิบัติงาน');
    await userEvent.click(within(section).getByRole('button', { name: 'เปิดใช้บัญชีอีกครั้ง' }));

    expect(await within(section).findByRole('status')).toHaveTextContent(
      'ส่งคำขอแล้ว ยังไม่มีผลจนกว่าผู้ดูแลระบบอีกคนจะอนุมัติ',
    );
  });

  it('still says the request was approved once the account reloads without it', async () => {
    let decided = false;
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({
          account: { ...STAFF, identities: [], grantRequest: decided ? null : GRANT_REQUEST },
        }),
      [`POST /api/accounts/${STAFF_ID}/grant-request/approve`]: () => {
        decided = true;
        return Response.json({ ok: true });
      },
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: 'คำขอที่รออนุมัติ' })).closest(
      'section',
    )!;
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'ตรวจคำสั่งแล้ว');
    await userEvent.click(within(section).getByRole('button', { name: 'อนุมัติ' }));

    await vi.waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'คำขอที่รออนุมัติ' })).not.toBeInTheDocument(),
    );
    expect(screen.getByText('อนุมัติแล้ว มีผลตั้งแต่คำขอถัดไปของผู้ใช้')).toBeInTheDocument();
  });

  it('names a request to link a further sign-in for what it is', async () => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({
          account: {
            ...STAFF,
            identities: [],
            grantRequest: {
              ...GRANT_REQUEST,
              kind: 'identity',
              identity: { issuer: 'test', signInReference: 'K7PQ-3MZA', email: 'x@example.test' },
            },
          },
        }),
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: 'คำขอที่รออนุมัติ' })).closest(
      'section',
    )!;
    expect(within(section).getByText('ผูกการเข้าสู่ระบบเพิ่มกับบัญชีนี้')).toBeInTheDocument();
    expect(within(section).getByText('K7PQ-3MZA')).toBeInTheDocument();
    expect(within(section).getByText('x@example.test')).toBeInTheDocument();
    expect(within(section).queryByText('ดูบันทึกการตรวจสอบ')).not.toBeInTheDocument();
  });

  it('explains that a request is out of date once the account or its requester changed', async () => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({ account: { ...STAFF, identities: [], grantRequest: GRANT_REQUEST } }),
      [`POST /api/accounts/${STAFF_ID}/grant-request/approve`]: () =>
        Response.json({ error: { code: 'REQUEST_STALE', message: 'x' } }, { status: 409 }),
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: 'คำขอที่รออนุมัติ' })).closest(
      'section',
    )!;
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'อนุมัติ');
    await userEvent.click(within(section).getByRole('button', { name: 'อนุมัติ' }));

    expect(await within(section).findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(
      'บัญชีหรือผู้ขอเปลี่ยนไปหลังจากยื่นคำขอนี้ ให้ไม่อนุมัติแล้วยื่นคำขอใหม่',
    );
  });

  it('offers no change to your own account', async () => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${ADMIN_ID}`]: () =>
        Response.json({
          account: {
            ...STAFF,
            userId: ADMIN_ID,
            displayName: 'ผู้ดูแลระบบ ทดสอบ',
            roles: [{ role: 'system_administrator' }],
            permissionSets: [],
            identities: [],
          },
        }),
    });
    renderAt(`/accounts/${ADMIN_ID}`);

    expect(
      await screen.findByText('บัญชีของตนเองแก้ไขไม่ได้ ต้องให้ผู้ดูแลระบบคนอื่นแก้ไข'),
    ).toBeInTheDocument();
    // The page itself; the shell's open-event strip is not part of the account.
    expect(within(screen.getByRole('main')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('states plainly that nothing was saved when the change could not be recorded', async () => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({ account: { ...STAFF, identities: [] } }),
      [`PUT /api/accounts/${STAFF_ID}/status`]: () =>
        Response.json({ error: { code: 'SAVE_FAILED', message: 'x' } }, { status: 503 }),
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: 'สถานะบัญชี' })).closest('section')!;
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'ลาออก');
    await userEvent.click(within(section).getByRole('button', { name: 'ระงับบัญชี' }));

    expect(await within(section).findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(
      'ยังไม่ได้บันทึก',
    );
  });

  it('turns into the not-approved page, with the sign-in reference, when the account stops being approved', async () => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      'GET /api/accounts': () =>
        Response.json(
          {
            error: {
              code: 'NOT_APPROVED',
              message: 'x',
              details: { signInReference: 'K7PQ-3MZA', syntheticDataLabel: true },
            },
          },
          { status: 403 },
        ),
    });
    renderAt('/accounts');

    expect(await screen.findByText('K7PQ-3MZA')).toBeInTheDocument();
    expect(screen.getByText('บัญชีนี้ยังใช้ Care Map ไม่ได้')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'บัญชีผู้ใช้' })).not.toBeInTheDocument();
    expect(screen.queryByText('ผู้ดูแลระบบ ทดสอบ')).not.toBeInTheDocument();
  });

  it('turns into the expired-sign-in page when the sign-in expires during a save', async () => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({ account: { ...STAFF, identities: [] } }),
      [`PUT /api/accounts/${STAFF_ID}/status`]: () =>
        Response.json({ error: { code: 'SESSION_EXPIRED', message: 'x' } }, { status: 401 }),
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: 'สถานะบัญชี' })).closest('section')!;
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'ลาออก');
    await userEvent.click(within(section).getByRole('button', { name: 'ระงับบัญชี' }));

    expect(await screen.findByText('การเข้าสู่ระบบหมดอายุแล้ว')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'สถานะบัญชี' })).not.toBeInTheDocument();
  });

  it('keeps nothing read before the sign-in expired: signed in again, the screen reads afresh', async () => {
    const calls = serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({ account: { ...STAFF, identities: [] } }),
      [`PUT /api/accounts/${STAFF_ID}/status`]: () =>
        Response.json({ error: { code: 'SESSION_EXPIRED', message: 'x' } }, { status: 401 }),
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/accounts/${STAFF_ID}`]}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const section = (await screen.findByRole('heading', { name: 'สถานะบัญชี' })).closest('section')!;
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'ลาออก');
    await userEvent.click(within(section).getByRole('button', { name: 'ระงับบัญชี' }));
    await screen.findByText('การเข้าสู่ระบบหมดอายุแล้ว');

    await act(() => queryClient.refetchQueries({ queryKey: ['session'] }));
    await screen.findByRole('heading', { name: 'สถานะบัญชี' });
    const reads = calls.filter((call) => call.key === `GET /api/accounts/${STAFF_ID}`);
    expect(reads).toHaveLength(2);
  });

  it('never repeats an audited account read on its own', async () => {
    let reads = 0;
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      'GET /api/accounts': () => {
        reads += 1;
        return Response.json(
          { error: { code: 'AUDIT_UNAVAILABLE', message: 'x' } },
          { status: 503 },
        );
      },
    });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: 1, retryDelay: 0 } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/accounts']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    // The error is shown only once every allowed retry has run, so the count is final here.
    await screen.findByRole('alert');
    expect(reads).toBe(1);
  });
});
