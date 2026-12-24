import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';

const ADMIN_ME = {
  user: { userId: 'u-admin', displayName: 'ผู้ดูแล สมมุติ' },
  roles: [{ role: 'system_administrator' }],
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['registry'],
};

const MASTER_DATA = {
  geographicScope: { province: '99', district: '9901' },
  subdistricts: [
    {
      code: '990101',
      name: 'ตำบลสมมติหนึ่ง',
      villages: [
        { code: '99010101', villageNumber: 1, name: 'บ้านทดสอบเหนือ' },
        { code: '99010102', villageNumber: 2, name: 'บ้านทดสอบใต้' },
      ],
    },
  ],
  serviceUnits: [
    {
      serviceUnitId: 'SU-SYN-01',
      name: 'รพ.สต.ทดสอบหนึ่ง',
      kind: 'health_promoting_hospital',
      serviceArea: ['99010101', '99010102'],
    },
    {
      serviceUnitId: 'SU-SYN-02',
      name: 'สสช.ทดสอบสอง',
      kind: 'community_health_station',
      serviceArea: [],
    },
  ],
};

interface Call {
  method: string;
  path: string;
  body: unknown;
}

type Handler = (call: Call) => Response | Promise<Response>;

/** The API faked at the fetch boundary; every master data call is kept for the test to read. */
function serve(me: unknown, onMasterData: Handler = () => Response.json(MASTER_DATA)) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, 'https://caremap.test');
    if (url.pathname === '/api/me') return Response.json(me);
    if (url.pathname.startsWith('/api/modules/registry/master-data')) {
      const method = input instanceof Request ? input.method : (init?.method ?? 'GET');
      const text = input instanceof Request ? await input.clone().text() : init?.body;
      const body: unknown = text ? JSON.parse(String(text)) : undefined;
      const call = { method, path: url.pathname, body };
      calls.push(call);
      return onMasterData(call);
    }
    return Response.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 });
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

describe('the master data screen', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is offered to a System Administrator while the registry is Activated', async () => {
    serve(ADMIN_ME);
    renderAt('/');

    expect(await screen.findByRole('link', { name: 'ข้อมูลหลัก' })).toHaveAttribute(
      'href',
      '/master-data',
    );
  });

  it.each([
    [
      'to Service Unit Staff',
      { roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }] },
    ],
    ['while the registry is not Activated', { activatedModules: [] }],
  ])('is not offered %s', async (_case, change) => {
    serve({ ...ADMIN_ME, ...change });
    renderAt('/master-data');

    await screen.findByText('ผู้ดูแล สมมุติ');
    expect(screen.queryByRole('link', { name: 'ข้อมูลหลัก' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'ข้อมูลหลัก' })).not.toBeInTheDocument();
  });

  it('is named in the browser tab as in its heading', async () => {
    serve(ADMIN_ME);
    renderAt('/master-data');

    await screen.findByRole('heading', { name: 'ข้อมูลหลัก' });
    expect(document.title).toBe('ข้อมูลหลัก · Care Map');
  });

  it('shows the subdistricts of the Geographic Scope with their villages', async () => {
    serve(ADMIN_ME);
    renderAt('/master-data');

    expect(await screen.findByText('ขอบเขตพื้นที่: จังหวัดรหัส 99 อำเภอรหัส 9901')).toBeVisible();
    const subdistrict = screen.getByRole('region', { name: 'ตำบลสมมติหนึ่ง (990101)' });
    expect(within(subdistrict).getByText('หมู่ 1 บ้านทดสอบเหนือ')).toBeVisible();
    expect(within(subdistrict).getByText('หมู่ 2 บ้านทดสอบใต้')).toBeVisible();
  });

  it('shows each Service Unit with its kind and Service Area, an empty one as not yet set', async () => {
    serve(ADMIN_ME);
    renderAt('/master-data');

    await userEvent.click(await screen.findByRole('tab', { name: 'หน่วยบริการ' }));
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(within(rows[1]!).getByText('รพ.สต.ทดสอบหนึ่ง')).toBeVisible();
    expect(within(rows[1]!).getByText('รพ.สต.')).toBeVisible();
    expect(within(rows[1]!).getByText('2 หมู่บ้าน')).toBeVisible();
    expect(within(rows[2]!).getByText('สสช.')).toBeVisible();
    expect(within(rows[2]!).getByText('ยังไม่กำหนด')).toBeVisible();
  });

  it('adds a subdistrict and shows it once saved', async () => {
    let data = MASTER_DATA;
    const calls = serve(ADMIN_ME, (call) => {
      if (call.method === 'POST') {
        data = {
          ...data,
          subdistricts: [
            ...data.subdistricts,
            { code: '990102', name: 'ตำบลสมมติสอง', villages: [] },
          ],
        };
        return Response.json({ code: '990102' }, { status: 201 });
      }
      return Response.json(data);
    });
    renderAt('/master-data');

    const form = await screen.findByRole('form', { name: 'เพิ่มตำบล' });
    await userEvent.type(within(form).getByLabelText('รหัสตำบล'), '990102');
    await userEvent.type(within(form).getByLabelText('ชื่อตำบล'), 'ตำบลสมมติสอง');
    await userEvent.click(within(form).getByRole('button', { name: 'เพิ่มตำบล' }));

    expect(await screen.findByRole('region', { name: 'ตำบลสมมติสอง (990102)' })).toBeVisible();
    expect(calls).toContainEqual({
      method: 'POST',
      path: '/api/modules/registry/master-data/subdistricts',
      body: { code: '990102', name: 'ตำบลสมมติสอง' },
    });
  });

  it.each([
    ['OUTSIDE_GEOGRAPHIC_SCOPE', 422, 'ตำบลนี้อยู่นอกขอบเขตพื้นที่ของระบบ'],
    ['SUBDISTRICT_EXISTS', 409, 'มีตำบลรหัสนี้ในข้อมูลหลักแล้ว'],
    ['AUDIT_UNAVAILABLE', 503, 'ระบบบันทึกการตรวจสอบไม่พร้อม'],
  ])('says plainly that nothing was saved when refused with %s', async (code, status, why) => {
    serve(ADMIN_ME, (call) =>
      call.method === 'POST'
        ? Response.json({ error: { code, message: 'x' } }, { status })
        : Response.json(MASTER_DATA),
    );
    renderAt('/master-data');

    const form = await screen.findByRole('form', { name: 'เพิ่มตำบล' });
    await userEvent.type(within(form).getByLabelText('รหัสตำบล'), '980101');
    await userEvent.type(within(form).getByLabelText('ชื่อตำบล'), 'ตำบลนอกขอบเขต');
    await userEvent.click(within(form).getByRole('button', { name: 'เพิ่มตำบล' }));

    // The one save-failure message (#26): nothing was saved, why, and the entries are kept.
    const message = await within(form).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(within(message).getByText('ยังไม่ได้บันทึก')).toBeInTheDocument();
    expect(within(message).getByText(why)).toBeInTheDocument();
    await waitFor(() => expect(message).toHaveFocus());
    expect(within(form).getByLabelText('ชื่อตำบล')).toHaveValue('ตำบลนอกขอบเขต');
  });

  // Characterization, written after the button (#26); mutation-checked against the plain label.
  it('reads "กำลังบันทึก…" on the button while the change is saved', async () => {
    serve(ADMIN_ME, (call) =>
      call.method === 'POST' ? new Promise<Response>(() => {}) : Response.json(MASTER_DATA),
    );
    renderAt('/master-data');

    const form = await screen.findByRole('form', { name: 'เพิ่มตำบล' });
    await userEvent.type(within(form).getByLabelText('รหัสตำบล'), '990103');
    await userEvent.type(within(form).getByLabelText('ชื่อตำบล'), 'ตำบลสมมติสาม');
    await userEvent.click(within(form).getByRole('button', { name: 'เพิ่มตำบล' }));

    expect(await within(form).findByRole('button', { name: 'กำลังบันทึก…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('adds a village to its subdistrict by its number there', async () => {
    const calls = serve(ADMIN_ME, (call) =>
      call.method === 'POST'
        ? Response.json({ code: '99010103' }, { status: 201 })
        : Response.json(MASTER_DATA),
    );
    renderAt('/master-data');

    const subdistrict = await screen.findByRole('region', { name: 'ตำบลสมมติหนึ่ง (990101)' });
    const form = within(subdistrict).getByRole('form', { name: 'เพิ่มหมู่บ้านในตำบลสมมติหนึ่ง' });
    await userEvent.type(within(form).getByLabelText('หมู่ที่'), '3');
    await userEvent.type(within(form).getByLabelText('ชื่อหมู่บ้าน'), 'บ้านทดสอบกลาง');
    await userEvent.click(within(form).getByRole('button', { name: 'เพิ่มหมู่บ้าน' }));

    await waitFor(() =>
      expect(calls).toContainEqual({
        method: 'POST',
        path: '/api/modules/registry/master-data/villages',
        body: { subdistrictCode: '990101', villageNumber: 3, name: 'บ้านทดสอบกลาง' },
      }),
    );
  });

  it('corrects the name of a village, keeping its code', async () => {
    const calls = serve(ADMIN_ME, (call) =>
      call.method === 'PUT' ? Response.json({ code: '99010102' }) : Response.json(MASTER_DATA),
    );
    renderAt('/master-data');

    await userEvent.click(await screen.findByRole('button', { name: 'แก้ชื่อ หมู่ 2 บ้านทดสอบใต้' }));
    const form = screen.getByRole('form', { name: 'แก้ชื่อ หมู่ 2 บ้านทดสอบใต้' });
    const name = within(form).getByLabelText('ชื่อใหม่');
    await userEvent.clear(name);
    await userEvent.type(name, 'บ้านทดสอบใต้ใหม่');
    await userEvent.click(within(form).getByRole('button', { name: 'บันทึกชื่อ' }));

    await waitFor(() =>
      expect(calls).toContainEqual({
        method: 'PUT',
        path: '/api/modules/registry/master-data/villages/99010102',
        body: { name: 'บ้านทดสอบใต้ใหม่' },
      }),
    );
  });

  it('corrects the name of a subdistrict, keeping its code', async () => {
    const calls = serve(ADMIN_ME, (call) =>
      call.method === 'PUT' ? Response.json({ code: '990101' }) : Response.json(MASTER_DATA),
    );
    renderAt('/master-data');

    await userEvent.click(await screen.findByRole('button', { name: 'แก้ชื่อ ตำบลสมมติหนึ่ง' }));
    const form = screen.getByRole('form', { name: 'แก้ชื่อ ตำบลสมมติหนึ่ง' });
    const name = within(form).getByLabelText('ชื่อใหม่');
    await userEvent.clear(name);
    await userEvent.type(name, 'ตำบลสมมติที่หนึ่ง');
    await userEvent.click(within(form).getByRole('button', { name: 'บันทึกชื่อ' }));

    await waitFor(() =>
      expect(calls).toContainEqual({
        method: 'PUT',
        path: '/api/modules/registry/master-data/subdistricts/990101',
        body: { name: 'ตำบลสมมติที่หนึ่ง' },
      }),
    );
  });

  it('adds a Service Unit with its kind', async () => {
    const calls = serve(ADMIN_ME, (call) =>
      call.method === 'POST'
        ? Response.json({ serviceUnitId: 'SU-SYN-03' }, { status: 201 })
        : Response.json(MASTER_DATA),
    );
    renderAt('/master-data');

    await userEvent.click(await screen.findByRole('tab', { name: 'หน่วยบริการ' }));
    const form = screen.getByRole('form', { name: 'เพิ่มหน่วยบริการ' });
    await userEvent.type(within(form).getByLabelText('รหัสหน่วยบริการ'), 'SU-SYN-03');
    await userEvent.type(within(form).getByLabelText('ชื่อหน่วยบริการ'), 'รพ.ทดสอบสาม');
    await userEvent.selectOptions(within(form).getByLabelText('ประเภท'), 'รพ.');
    await userEvent.click(within(form).getByRole('button', { name: 'เพิ่มหน่วยบริการ' }));

    await waitFor(() =>
      expect(calls).toContainEqual({
        method: 'POST',
        path: '/api/modules/registry/master-data/service-units',
        body: { serviceUnitId: 'SU-SYN-03', name: 'รพ.ทดสอบสาม', kind: 'hospital' },
      }),
    );
  });

  it('corrects the name and kind of a Service Unit, keeping its ID', async () => {
    const calls = serve(ADMIN_ME, (call) =>
      call.method === 'PUT'
        ? Response.json({ serviceUnitId: 'SU-SYN-02' })
        : Response.json(MASTER_DATA),
    );
    renderAt('/master-data');

    await userEvent.click(await screen.findByRole('tab', { name: 'หน่วยบริการ' }));
    await userEvent.click(screen.getByRole('button', { name: 'แก้ไข สสช.ทดสอบสอง' }));
    const form = screen.getByRole('form', { name: 'แก้ไข สสช.ทดสอบสอง' });
    expect(within(form).getByRole('heading', { name: 'แก้ไข สสช.ทดสอบสอง' })).toBeVisible();
    await userEvent.selectOptions(within(form).getByLabelText('ประเภท'), 'รพ.สต.');
    await userEvent.click(within(form).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() =>
      expect(calls).toContainEqual({
        method: 'PUT',
        path: '/api/modules/registry/master-data/service-units/SU-SYN-02',
        body: { name: 'สสช.ทดสอบสอง', kind: 'health_promoting_hospital' },
      }),
    );
  });

  it('sets the villages of a Service Area by ticking them', async () => {
    const calls = serve(ADMIN_ME, (call) =>
      call.method === 'PUT'
        ? Response.json({ serviceUnitId: 'SU-SYN-01', serviceArea: ['99010102'] })
        : Response.json(MASTER_DATA),
    );
    renderAt('/master-data');

    await userEvent.click(await screen.findByRole('tab', { name: 'หน่วยบริการ' }));
    await userEvent.click(screen.getByRole('button', { name: 'แก้เขตรับผิดชอบ รพ.สต.ทดสอบหนึ่ง' }));
    const form = screen.getByRole('form', { name: 'เขตรับผิดชอบของ รพ.สต.ทดสอบหนึ่ง' });
    expect(
      within(form).getByRole('heading', { name: 'เขตรับผิดชอบของ รพ.สต.ทดสอบหนึ่ง' }),
    ).toBeVisible();
    const north = within(form).getByRole('checkbox', { name: 'หมู่ 1 บ้านทดสอบเหนือ' });
    expect(north).toBeChecked();
    expect(within(form).getByRole('checkbox', { name: 'หมู่ 2 บ้านทดสอบใต้' })).toBeChecked();
    await userEvent.click(north);
    await userEvent.click(within(form).getByRole('button', { name: 'บันทึกเขตรับผิดชอบ' }));

    await waitFor(() =>
      expect(calls).toContainEqual({
        method: 'PUT',
        path: '/api/modules/registry/master-data/service-units/SU-SYN-01/service-area',
        body: { villageCodes: ['99010102'] },
      }),
    );
  });

  it('moves between its tabs with the arrow keys', async () => {
    serve(ADMIN_ME);
    renderAt('/master-data');

    const areas = await screen.findByRole('tab', { name: 'พื้นที่' });
    expect(screen.getByRole('tab', { name: 'หน่วยบริการ' })).toHaveAttribute('tabindex', '-1');
    areas.focus();
    await userEvent.keyboard('{ArrowRight}');

    const units = screen.getByRole('tab', { name: 'หน่วยบริการ' });
    expect(units).toHaveFocus();
    expect(units).toHaveAttribute('aria-selected', 'true');
  });

  it('puts the keyboard in a form as soon as it opens to edit something', async () => {
    serve(ADMIN_ME);
    renderAt('/master-data');

    await userEvent.click(await screen.findByRole('button', { name: 'แก้ชื่อ ตำบลสมมติหนึ่ง' }));
    expect(screen.getByLabelText('ชื่อใหม่')).toHaveFocus();

    await userEvent.click(screen.getByRole('tab', { name: 'หน่วยบริการ' }));
    await userEvent.click(screen.getByRole('button', { name: 'แก้เขตรับผิดชอบ สสช.ทดสอบสอง' }));
    expect(screen.getByRole('heading', { name: 'เขตรับผิดชอบของ สสช.ทดสอบสอง' })).toHaveFocus();
  });
});
