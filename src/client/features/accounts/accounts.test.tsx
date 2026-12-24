import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { DISTRICT_HEALTH_OFFICE } from '@/test/district-health-office';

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
  roles: [
    {
      role: 'service_unit_staff',
      serviceUnitId: 'SU-SYN-01',
      serviceUnit: { state: 'known', name: 'รพ.สต.สมมติหนึ่ง' },
    },
  ],
  permissionSets: ['identifier_reveal'],
  lastSignInAt: '2026-12-01T01:00:00.000Z',
};

/** The same account, its role naming a unit as master data is said to hold it, or not to (#97). */
const staffNaming = (serviceUnitId: string, state: 'unknown' | 'unchecked') => ({
  ...STAFF,
  roles: [{ role: 'service_unit_staff', serviceUnitId, serviceUnit: { state } }],
});

/** The Service Units the role editor is given. */
const UNITS = () =>
  Response.json({
    serviceUnits: [
      { serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.สมมติหนึ่ง' },
      { serviceUnitId: 'SU-SYN-02', name: 'รพ.สต.สมมติสอง' },
    ],
  });

type Route = (body: unknown) => Response | Promise<Response>;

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
    expect(within(row).getByText('เจ้าหน้าที่หน่วยบริการ (รพ.สต.สมมติหนึ่ง)')).toBeInTheDocument();
    expect(within(row).getByText('การเปิดดูเลขเต็ม')).toBeInTheDocument();
    expect(within(row).getByText('ใช้งานได้')).toBeInTheDocument();
    for (const link of within(screen.getByRole('main')).getAllByRole('link')) {
      expect(link.getAttribute('href')).toMatch(/^\/accounts(\/|$)/);
    }
  });

  it('names the account list in the browser tab', async () => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      'GET /api/accounts': () => Response.json({ accounts: [STAFF] }),
    });
    renderAt('/accounts');

    await screen.findByRole('heading', { name: 'บัญชีผู้ใช้' });
    expect(document.title).toBe('บัญชีผู้ใช้ · Care Map');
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
      'GET /api/accounts/service-units': UNITS,
      'POST /api/accounts': () => Response.json({ userId: STAFF_ID }, { status: 201 }),
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({ account: { ...STAFF, identities: [] } }),
    });
    renderAt('/accounts/new');

    await userEvent.type(await screen.findByLabelText('รหัสอ้างอิงการเข้าสู่ระบบ'), 'K7PQ-3MZA');
    await userEvent.type(screen.getByLabelText('อีเมล (ใช้ตรวจทานเท่านั้น)'), 'somsri@example.test');
    await userEvent.type(screen.getByLabelText('ชื่อที่แสดง'), 'สมศรี ทดสอบ');
    await userEvent.click(screen.getByRole('checkbox', { name: 'เจ้าหน้าที่หน่วยบริการ' }));
    const unit = await screen.findByRole('combobox', { name: 'หน่วยบริการ' });
    await screen.findByRole('option', { name: 'รพ.สต.สมมติสอง' });
    expect(
      within(unit)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['เลือกหน่วย', 'รพ.สต.สมมติหนึ่ง', 'รพ.สต.สมมติสอง']);
    expect(unit).toBeRequired();
    await userEvent.selectOptions(unit, 'รพ.สต.สมมติสอง');
    await userEvent.click(screen.getByRole('checkbox', { name: /การเปิดดูเลขเต็ม/ }));
    await userEvent.type(screen.getByLabelText('เหตุผล'), 'เริ่มงานตามคำสั่ง');
    await userEvent.click(screen.getByRole('button', { name: 'เพิ่มบัญชี' }));

    expect(await screen.findByRole('heading', { name: 'สมศรี ทดสอบ' })).toBeInTheDocument();
    expect(calls.find((call) => call.key === 'POST /api/accounts')?.body).toEqual({
      signInReference: 'K7PQ-3MZA',
      email: 'somsri@example.test',
      displayName: 'สมศรี ทดสอบ',
      roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-02' }],
      permissionSets: ['identifier_reveal'],
      reason: 'เริ่มงานตามคำสั่ง',
    });
  });

  it('names the page for adding an account in the browser tab', async () => {
    serve({ 'GET /api/me': () => Response.json(ADMIN_ME) });
    renderAt('/accounts/new');

    await screen.findByRole('heading', { name: 'เพิ่มบัญชีผู้ใช้' });
    expect(document.title).toBe('เพิ่มบัญชีผู้ใช้ · Care Map');
  });

  it('never names whose account is open in the browser tab', async () => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({ account: { ...STAFF, identities: [] } }),
    });
    renderAt(`/accounts/${STAFF_ID}`);

    await screen.findByRole('heading', { name: 'สมศรี ทดสอบ' });
    // The heading is the account's name; the browser keeps a title beyond the session.
    expect(document.title).toBe('หน้าบัญชีผู้ใช้ · Care Map');
  });

  it('marks the English name in what it says of the sign-in reference', async () => {
    serve({ 'GET /api/me': () => Response.json(ADMIN_ME) });
    renderAt('/accounts/new');

    const hint = await screen.findByText(/^ใช้รหัสอ้างอิงที่ผู้ใช้เห็นในหน้า/);
    expect(within(hint).getByText('Care Map')).toHaveAttribute('lang', 'en');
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

  it('offers the module activation approver set when adding an account', async () => {
    serve({ 'GET /api/me': () => Response.json(ADMIN_ME) });
    renderAt('/accounts/new');
    const approver = await screen.findByRole('checkbox', { name: 'อนุมัติการเปิดใช้โมดูล' });
    // Not "separate from the System Administrator": the same person may hold it (ADR-0041).
    const hint = 'ไม่ได้มาพร้อมบทบาทใด ผู้ดูแลระบบก็ต้องเลือกให้จึงจะมีสิทธิ์นี้';
    expect(approver).toHaveAccessibleDescription(hint);
    expect(screen.getByRole('checkbox', { name: 'ดูบันทึกการตรวจสอบ' })).toHaveAccessibleDescription(
      hint,
    );
  });

  it('saves an Audit Viewer and module activation approver grant like any other change', async () => {
    const calls = serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({ account: { ...STAFF, identities: [] } }),
      [`PUT /api/accounts/${STAFF_ID}/access`]: () => Response.json({ ok: true }),
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: 'บทบาทและชุดสิทธิ์' })).closest(
      'section',
    )!;
    await userEvent.click(within(section).getByRole('checkbox', { name: 'ดูบันทึกการตรวจสอบ' }));
    await userEvent.click(within(section).getByRole('checkbox', { name: 'อนุมัติการเปิดใช้โมดูล' }));
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'มอบหมายตามคำสั่ง');
    const viewerReads = () => calls.filter((call) => call.key === 'GET /api/me').length;
    const readsBefore = viewerReads();
    await userEvent.click(within(section).getByRole('button', { name: 'บันทึกบทบาทและชุดสิทธิ์' }));

    expect(await within(section).findByRole('status')).toHaveTextContent(
      'บันทึกแล้ว มีผลตั้งแต่คำขอถัดไปของผู้ใช้',
    );
    expect(calls.find((call) => call.key === `PUT /api/accounts/${STAFF_ID}/access`)?.body).toEqual(
      {
        roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
        permissionSets: ['identifier_reveal', 'audit_viewer', 'module_activation_approver'],
        reason: 'มอบหมายตามคำสั่ง',
      },
    );
    expect(screen.queryByRole('heading', { name: 'คำขอที่รออนุมัติ' })).not.toBeInTheDocument();
    expect(screen.queryByText(/นี่คือบัญชีของคุณ/)).not.toBeInTheDocument();
    // Another account's change is not the viewer's: who they are is not read again.
    expect(viewerReads()).toBe(readsBefore);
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

    await waitFor(() =>
      expect(
        calls.find((call) => call.key === `PUT /api/accounts/${STAFF_ID}/status`)?.body,
      ).toEqual({ status: 'suspended', reason: 'ลาออก' }),
    );
  });

  it('lets a System Administrator change their own account like any other', async () => {
    const calls = serve({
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
      [`PUT /api/accounts/${ADMIN_ID}/access`]: () => Response.json({ ok: true }),
    });
    renderAt(`/accounts/${ADMIN_ID}`);

    const section = (await screen.findByRole('heading', { name: 'บทบาทและชุดสิทธิ์' })).closest(
      'section',
    )!;
    expect(screen.getByRole('heading', { name: 'สถานะบัญชี' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'ผูกการเข้าสู่ระบบเพิ่ม' })).toBeInTheDocument();
    expect(screen.getByText(/นี่คือบัญชีของคุณ/)).toBeInTheDocument();

    await userEvent.click(within(section).getByRole('checkbox', { name: 'เจ้าหน้าที่ สสอ.' }));
    await userEvent.click(within(section).getByRole('checkbox', { name: 'อนุมัติการเปิดใช้โมดูล' }));
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'ทำทุกหน้าที่ของสำนักงาน');
    const viewerReads = () => calls.filter((call) => call.key === 'GET /api/me').length;
    const readsBefore = viewerReads();
    await userEvent.click(within(section).getByRole('button', { name: 'บันทึกบทบาทและชุดสิทธิ์' }));

    expect(await within(section).findByRole('status')).toHaveTextContent(
      'บันทึกแล้ว มีผลตั้งแต่คำขอถัดไปของผู้ใช้',
    );
    expect(calls.find((call) => call.key === `PUT /api/accounts/${ADMIN_ID}/access`)?.body).toEqual(
      {
        roles: [{ role: 'district_health_office_staff' }, { role: 'system_administrator' }],
        permissionSets: ['module_activation_approver'],
        reason: 'ทำทุกหน้าที่ของสำนักงาน',
      },
    );
    // The menu and the home follow the new roles at once: who the viewer is, is read again.
    await waitFor(() => expect(viewerReads()).toBe(readsBefore + 1));
  });

  it('says why the last System Administrator cannot be suspended, and what to do first', async () => {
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
      [`PUT /api/accounts/${ADMIN_ID}/status`]: () =>
        Response.json(
          { error: { code: 'LAST_SYSTEM_ADMINISTRATOR', message: 'x' } },
          { status: 409 },
        ),
    });
    renderAt(`/accounts/${ADMIN_ID}`);
    const section = (await screen.findByRole('heading', { name: 'สถานะบัญชี' })).closest('section')!;
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'ลาออก');
    await userEvent.click(within(section).getByRole('button', { name: 'ระงับบัญชี' }));

    const refusal = await within(section).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(refusal).toHaveTextContent(
      'ต้องมีผู้ดูแลระบบที่ใช้งานได้อย่างน้อยหนึ่งบัญชี ให้ตั้งผู้ดูแลระบบอีกคนก่อน แล้วจึงถอนบทบาทหรือระงับบัญชีนี้',
    );
    // Nothing on this form can be corrected: the remedy is another account.
    expect(refusal).not.toHaveTextContent('แก้ไขแล้วบันทึกอีกครั้งได้');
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
              details: {
                signInReference: 'K7PQ-3MZA',
                syntheticDataLabel: true,
                districtHealthOffice: DISTRICT_HEALTH_OFFICE,
              },
            },
          },
          { status: 403 },
        ),
    });
    renderAt('/accounts');

    expect(await screen.findByText('K7PQ-3MZA')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'บัญชีนี้ยังใช้ Care Map ไม่ได้' })).toBeInTheDocument();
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

  it.each([
    ['unknown', 'ไม่พบหน่วยนี้ในทะเบียน'],
    ['unchecked', 'ยังตรวจหน่วยนี้กับทะเบียนไม่ได้'],
  ] as const)(
    'shows a role whose unit is %s in the data-quality language, in the list and on its page',
    async (state, said) => {
      const account = staffNaming('SU-SYN-LOST', state);
      serve({
        'GET /api/me': () => Response.json(ADMIN_ME),
        'GET /api/accounts': () => Response.json({ accounts: [account] }),
        [`GET /api/accounts/${STAFF_ID}`]: () =>
          Response.json({ account: { ...account, identities: [] } }),
      });
      renderAt('/accounts');

      const row = within(await screen.findByRole('table')).getByRole('row', { name: /สมศรี/ });
      expect(within(row).getByText('เจ้าหน้าที่หน่วยบริการ (SU-SYN-LOST)')).toBeInTheDocument();
      expect(within(row).getByText(said)).toHaveClass('text-dq', 'border-dq');

      await userEvent.click(within(row).getByRole('link', { name: 'สมศรี ทดสอบ' }));
      const held = (await screen.findByText('บทบาท', { selector: 'dt' })).nextElementSibling;
      expect(held).toHaveTextContent('เจ้าหน้าที่หน่วยบริการ (SU-SYN-LOST)');
      expect(within(held as HTMLElement).getByText(said)).toHaveClass('text-dq', 'border-dq');
    },
  );

  it('asks for a new unit when the one recorded is not in master data, choosing none by itself', async () => {
    const calls = serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      'GET /api/accounts/service-units': UNITS,
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({ account: { ...staffNaming('SU-SYN-LOST', 'unknown'), identities: [] } }),
      [`PUT /api/accounts/${STAFF_ID}/access`]: () => Response.json({ ok: true }),
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: 'บทบาทและชุดสิทธิ์' })).closest(
      'section',
    )!;
    const unit = within(section).getByRole('combobox', { name: 'หน่วยบริการ' });
    await within(section).findByRole('option', { name: 'รพ.สต.สมมติหนึ่ง' });

    expect(unit).toHaveValue('');
    expect(unit).toHaveAccessibleDescription(
      'หน่วยที่บันทึกไว้ (SU-SYN-LOST) ไม่พบในทะเบียน เลือกหน่วยใหม่ก่อนบันทึก',
    );
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'แก้หน่วยที่พิมพ์ผิด');
    const save = within(section).getByRole('button', { name: 'บันทึกบทบาทและชุดสิทธิ์' });
    await userEvent.click(save);
    expect(calls.filter(({ key }) => key.startsWith('PUT'))).toEqual([]);

    await userEvent.selectOptions(unit, 'รพ.สต.สมมติหนึ่ง');
    expect(unit).not.toHaveAccessibleDescription();
    await userEvent.click(save);
    expect(await within(section).findByRole('status')).toHaveTextContent('บันทึกแล้ว');
    expect(calls.find(({ key }) => key.startsWith('PUT'))?.body).toMatchObject({
      roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
    });
  });

  it.each([
    [
      'the registry is not Activated',
      null,
      'ทะเบียนไม่ได้เปิดใช้อยู่ จึงบันทึกบทบาทเจ้าหน้าที่หน่วยบริการไม่ได้ ต้องเปิดใช้ทะเบียนที่หน้าการเปิดใช้โมดูลก่อน',
    ],
    ['master data has no unit yet', [], 'ยังไม่มีหน่วยบริการในทะเบียน เพิ่มที่หน้าข้อมูลหลักก่อน'],
  ])('says why there is no unit to choose when %s', async (_label, serviceUnits, said) => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      'GET /api/accounts/service-units': () => Response.json({ serviceUnits }),
    });
    renderAt('/accounts/new');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'เจ้าหน้าที่หน่วยบริการ' }));

    const unit = await screen.findByRole('combobox', { name: 'หน่วยบริการ' });
    await waitFor(() => expect(unit).toHaveAccessibleDescription(said));
  });

  it('says that the units could not be read, and reads them again when asked', async () => {
    let answer = () =>
      Response.json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'x' } }, { status: 500 });
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      'GET /api/accounts/service-units': () => answer(),
    });
    renderAt('/accounts/new');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'เจ้าหน้าที่หน่วยบริการ' }));

    const failure = await screen.findByRole('alert');
    expect(failure).toHaveTextContent('โหลดรายชื่อหน่วยบริการไม่สำเร็จ');
    expect(failure).toHaveTextContent('จึงยังเลือกหน่วยไม่ได้');
    answer = UNITS;
    await userEvent.click(within(failure).getByRole('button', { name: 'ลองใหม่' }));
    expect(await screen.findByRole('option', { name: 'รพ.สต.สมมติหนึ่ง' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    ['UNKNOWN_SERVICE_UNIT', 400, 'ไม่พบหน่วยบริการที่เลือกในทะเบียน เลือกหน่วยจากรายการอีกครั้ง'],
    [
      'REGISTRY_NOT_ACTIVATED',
      409,
      'ทะเบียนไม่ได้เปิดใช้อยู่ จึงบันทึกบทบาทเจ้าหน้าที่หน่วยบริการไม่ได้ ต้องเปิดใช้ทะเบียนที่หน้าการเปิดใช้โมดูลก่อน',
    ],
  ])('says in words why a role was refused as %s', async (code, status, said) => {
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      'GET /api/accounts/service-units': UNITS,
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({ account: { ...STAFF, identities: [] } }),
      [`PUT /api/accounts/${STAFF_ID}/access`]: () =>
        Response.json({ error: { code, message: 'x' } }, { status }),
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: 'บทบาทและชุดสิทธิ์' })).closest(
      'section',
    )!;
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'ย้ายหน่วย');
    await userEvent.click(within(section).getByRole('button', { name: 'บันทึกบทบาทและชุดสิทธิ์' }));

    const refusal = await within(section).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(refusal).toHaveTextContent(said);
    // Correcting the form answers the first; nothing entered here answers the second.
    if (code === 'REGISTRY_NOT_ACTIVATED') expect(refusal).not.toHaveTextContent('แก้ไขแล้ว');
    else expect(refusal).toHaveTextContent('แก้ไขแล้วบันทึกอีกครั้งได้');
  });

  it('says that the units are on their way until they are read', async () => {
    let arrive = () => {};
    const arrived = new Promise<void>((resolve) => (arrive = resolve));
    serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      'GET /api/accounts/service-units': async () => {
        await arrived;
        return UNITS();
      },
    });
    renderAt('/accounts/new');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'เจ้าหน้าที่หน่วยบริการ' }));

    const unit = screen.getByRole('combobox', { name: 'หน่วยบริการ' });
    expect(unit).toHaveDisplayValue('กำลังโหลด…');
    expect(unit).toHaveAttribute('aria-busy', 'true');
    arrive();
    await waitFor(() => expect(unit).toHaveDisplayValue('เลือกหน่วย'));
    expect(unit).toHaveAttribute('aria-busy', 'false');
  });

  it('keeps no unit chosen that the list just read does not hold, whatever the account said', async () => {
    const calls = serve({
      'GET /api/me': () => Response.json(ADMIN_ME),
      'GET /api/accounts/service-units': UNITS,
      [`GET /api/accounts/${STAFF_ID}`]: () =>
        Response.json({ account: { ...staffNaming('SU-SYN-LOST', 'unchecked'), identities: [] } }),
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: 'บทบาทและชุดสิทธิ์' })).closest(
      'section',
    )!;
    await within(section).findByRole('option', { name: 'รพ.สต.สมมติหนึ่ง' });

    const unit = within(section).getByRole('combobox', { name: 'หน่วยบริการ' });
    expect(unit).toHaveValue('');
    expect(unit).toHaveAccessibleDescription(
      'หน่วยที่บันทึกไว้ (SU-SYN-LOST) ไม่พบในทะเบียน เลือกหน่วยใหม่ก่อนบันทึก',
    );
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'แก้ชุดสิทธิ์');
    await userEvent.click(within(section).getByRole('button', { name: 'บันทึกบทบาทและชุดสิทธิ์' }));
    expect(calls.filter(({ key }) => key.startsWith('PUT'))).toEqual([]);
  });

  it('reads the accounts again after a change to master data, which names their units', async () => {
    let account: object = staffNaming('SU-SYN-03', 'unknown');
    serve({
      'GET /api/me': () => Response.json({ ...ADMIN_ME, activatedModules: ['registry'] }),
      'GET /api/accounts': () => Response.json({ accounts: [account] }),
      'GET /api/modules/registry/master-data': () =>
        Response.json({
          geographicScope: { province: '99', district: '9901' },
          subdistricts: [],
          serviceUnits: [],
        }),
      'POST /api/modules/registry/master-data/service-units': () => {
        account = {
          ...STAFF,
          roles: [
            {
              role: 'service_unit_staff',
              serviceUnitId: 'SU-SYN-03',
              serviceUnit: { state: 'known', name: 'รพ.สมมติสาม' },
            },
          ],
        };
        return Response.json({ serviceUnitId: 'SU-SYN-03' }, { status: 201 });
      },
    });
    renderAt('/accounts');
    await screen.findByText('ไม่พบหน่วยนี้ในทะเบียน');

    await userEvent.click(screen.getByRole('link', { name: 'ข้อมูลหลัก' }));
    await userEvent.click(await screen.findByRole('tab', { name: 'หน่วยบริการ' }));
    const form = screen.getByRole('form', { name: 'เพิ่มหน่วยบริการ' });
    await userEvent.type(within(form).getByLabelText('รหัสหน่วยบริการ'), 'SU-SYN-03');
    await userEvent.type(within(form).getByLabelText('ชื่อหน่วยบริการ'), 'รพ.สมมติสาม');
    await userEvent.selectOptions(within(form).getByLabelText('ประเภท'), 'รพ.');
    await userEvent.click(within(form).getByRole('button', { name: 'เพิ่มหน่วยบริการ' }));
    await waitFor(() => expect(within(form).getByLabelText('รหัสหน่วยบริการ')).toHaveValue(''));

    await userEvent.click(screen.getByRole('link', { name: 'บัญชีผู้ใช้' }));
    expect(await screen.findByText('เจ้าหน้าที่หน่วยบริการ (รพ.สมมติสาม)')).toBeInTheDocument();
  });

  it('reads the accounts again after a Module changes status, which decides what can be checked', async () => {
    let status = 'activated';
    const registry = () => ({
      moduleId: 'registry',
      displayName: 'ทะเบียนกลุ่มเปราะบาง',
      status,
      processingDeclaration: {
        version: 'registry-syn-1',
        purpose: 'ทดสอบ',
        legalBasis: 'ใช้ข้อมูลสมมติเท่านั้น',
        requiredData: [],
        recipients: [],
        retention: 'ไม่เก็บข้อมูล',
      },
      history: [],
    });
    serve({
      'GET /api/me': () =>
        Response.json({ ...ADMIN_ME, permissionSets: ['module_activation_approver'] }),
      'GET /api/accounts': () =>
        Response.json({
          accounts: [status === 'activated' ? STAFF : staffNaming('SU-SYN-01', 'unchecked')],
        }),
      'GET /api/module-activation': () => Response.json({ modules: [registry()] }),
      'POST /api/module-activation/registry': () => {
        status = 'suspended';
        return Response.json({ modules: [registry()] });
      },
    });
    renderAt('/accounts');
    await screen.findByText('เจ้าหน้าที่หน่วยบริการ (รพ.สต.สมมติหนึ่ง)');

    await userEvent.click(screen.getByRole('link', { name: 'การเปิดใช้โมดูล' }));
    const region = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    await userEvent.type(within(region).getByLabelText('เหตุผล'), 'ทดสอบการระงับ');
    await userEvent.click(within(region).getByRole('button', { name: 'ระงับชั่วคราว' }));
    await within(region).findByRole('button', { name: 'เปิดใช้อีกครั้ง' });

    await userEvent.click(screen.getByRole('link', { name: 'บัญชีผู้ใช้' }));
    expect(await screen.findByText('ยังตรวจหน่วยนี้กับทะเบียนไม่ได้')).toBeInTheDocument();
  });
});
