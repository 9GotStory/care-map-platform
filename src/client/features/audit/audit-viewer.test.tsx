import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';

const VIEWER_ME = {
  user: { userId: 'u-auditor', displayName: 'ผู้ตรวจสอบ สมมุติ' },
  roles: [{ role: 'district_health_office_staff' }],
  permissionSets: ['audit_viewer'],
  syntheticDataLabel: true,
  activatedModules: [],
};

const ENTRY = {
  auditEventId: 'e1',
  occurredAt: '2026-12-09T02:15:00.000Z',
  actorType: 'user',
  actorId: '0b9f6a2e-0000-4000-8000-0000000000b1',
  action: 'audit.search',
  moduleId: 'platform',
  targetReference: null,
  outcome: 'refused',
  reason: null,
  details: null,
  authorizationContext: { roles: [{ role: 'district_health_office_staff' }], permissionSets: [] },
  correlationId: 'c1',
};

type Handler = (body: unknown) => Response;

function serve(me: unknown, onSearch: Handler) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, 'https://caremap.test');
    if (url.pathname === '/api/me') return Response.json(me);
    if (url.pathname === '/api/audit/search') {
      const body = input instanceof Request ? await input.clone().text() : String(init?.body);
      return onSearch(JSON.parse(body));
    }
    return Response.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 });
  });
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

describe('the Audit Viewer screen', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is offered in the shell only to holders of the Audit Viewer permission', async () => {
    serve({ ...VIEWER_ME, permissionSets: [] }, () => Response.json({}));
    renderAt('/');
    await screen.findByText('ผู้ตรวจสอบ สมมุติ');
    expect(screen.queryByRole('link', { name: 'บันทึกการตรวจสอบ' })).not.toBeInTheDocument();
  });

  it('is named in the browser tab as in its heading', async () => {
    serve(VIEWER_ME, () => Response.json({ entries: [ENTRY], total: 1, page: 1, pageSize: 50 }));
    renderAt('/audit');

    await screen.findByRole('heading', { name: 'บันทึกการตรวจสอบ' });
    expect(document.title).toBe('บันทึกการตรวจสอบ · Care Map');
  });

  it('lists entries with their outcome in words', async () => {
    serve(VIEWER_ME, () => Response.json({ entries: [ENTRY], total: 1, page: 1, pageSize: 50 }));
    renderAt('/');
    await userEvent.click(await screen.findByRole('link', { name: 'บันทึกการตรวจสอบ' }));

    const table = await screen.findByRole('table');
    const row = within(table).getAllByRole('row')[1]!;
    expect(within(row).getByText('audit.search')).toBeInTheDocument();
    expect(within(row).getByText('ปฏิเสธ')).toBeInTheDocument();
  });

  it("shows each entry's reason", async () => {
    serve(VIEWER_ME, () =>
      Response.json({
        entries: [{ ...ENTRY, reason: 'VALIDATION_ERROR' }],
        total: 1,
        page: 1,
        pageSize: 50,
      }),
    );
    renderAt('/audit');

    const table = await screen.findByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'เหตุผล' })).toBeInTheDocument();
    const row = within(table).getAllByRole('row')[1]!;
    expect(within(row).getByText('VALIDATION_ERROR')).toBeInTheDocument();
  });

  it('shows the roles, with their Service Unit, and permission sets each entry was made under', async () => {
    serve(VIEWER_ME, () =>
      Response.json({
        entries: [
          {
            ...ENTRY,
            authorizationContext: {
              roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
              permissionSets: ['identifier_reveal'],
            },
          },
        ],
        total: 1,
        page: 1,
        pageSize: 50,
      }),
    );
    renderAt('/audit');

    const table = await screen.findByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'สิทธิ์ที่ใช้' })).toBeInTheDocument();
    const row = within(table).getAllByRole('row')[1]!;
    expect(within(row).getByText('เจ้าหน้าที่หน่วยบริการ (SU-SYN-01)')).toBeInTheDocument();
    expect(within(row).getByText('การเปิดดูเลขเต็ม')).toBeInTheDocument();
  });

  it('says when the authority an entry was made under cannot be read, rather than leaving it blank', async () => {
    serve(VIEWER_ME, () =>
      Response.json({
        entries: [{ ...ENTRY, authorizationContext: null }],
        total: 1,
        page: 1,
        pageSize: 50,
      }),
    );
    renderAt('/audit');

    const row = within(await screen.findByRole('table')).getAllByRole('row')[1]!;
    expect(within(row).getByText('อ่านไม่ได้')).toBeInTheDocument();
  });

  it('shows which list a list read read, with its filters and how many results it gave', async () => {
    serve(VIEWER_ME, () =>
      Response.json({
        entries: [
          {
            ...ENTRY,
            outcome: 'granted',
            details: {
              list: 'audit-log',
              filters: { actorId: 'user-42', page: 2 },
              resultCount: 3,
            },
          },
        ],
        total: 1,
        page: 1,
        pageSize: 50,
      }),
    );
    renderAt('/audit');

    const table = await screen.findByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'รายละเอียด' })).toBeInTheDocument();
    const row = within(table).getAllByRole('row')[1]!;
    expect(within(row).getByText('รายการ audit-log พบ 3 รายการ')).toBeInTheDocument();
    expect(within(row).getByText('actorId: user-42, page: 2')).toBeInTheDocument();
  });

  it('says how many people the map beside a list placed', async () => {
    serve(VIEWER_ME, () =>
      Response.json({
        entries: [
          {
            ...ENTRY,
            outcome: 'granted',
            details: { list: 'flood-event', filters: {}, resultCount: 50, mappedCount: 87 },
          },
        ],
        total: 1,
        page: 1,
        pageSize: 50,
      }),
    );
    renderAt('/audit');

    expect(await screen.findByText('บนแผนที่ 87 คน')).toBeInTheDocument();
  });

  it('marks the English words of a filter, which keeps its name', async () => {
    serve(VIEWER_ME, () => Response.json({ entries: [], total: 0, page: 1, pageSize: 50 }));
    renderAt('/audit');

    expect(await screen.findByRole('textbox', { name: 'ผู้กระทำ (User ID)' })).toBeInTheDocument();
    expect(screen.getByText('User ID')).toHaveAttribute('lang', 'en');
  });

  it('sends the filters in the request body, never in the address', async () => {
    const bodies: unknown[] = [];
    const fetchSpy = serve(VIEWER_ME, (body) => {
      bodies.push(body);
      return Response.json({ entries: [], total: 0, page: 1, pageSize: 50 });
    });
    renderAt('/audit');
    await screen.findByText('ไม่พบรายการ');

    await userEvent.type(screen.getByLabelText('ผู้กระทำ (User ID)'), 'user-42');
    await userEvent.selectOptions(screen.getByLabelText('ผลลัพธ์'), 'refused');
    await userEvent.click(screen.getByRole('button', { name: 'ค้นหา' }));

    await waitFor(() =>
      expect(bodies.at(-1)).toEqual({
        filters: { actorId: 'user-42', outcome: 'refused' },
        page: 1,
      }),
    );
    for (const [input] of fetchSpy.mock.calls) {
      const url = input instanceof Request ? input.url : String(input);
      expect(url).not.toContain('user-42');
    }
  });

  it('moves to the next page', async () => {
    const pages: number[] = [];
    serve(VIEWER_ME, (body) => {
      const page = (body as { page: number }).page;
      pages.push(page);
      return Response.json({ entries: [ENTRY], total: 51, page, pageSize: 50 });
    });
    renderAt('/audit');

    expect(await screen.findByText('หน้า 1 จาก 2')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'หน้าถัดไป' }));
    expect(await screen.findByText('หน้า 2 จาก 2')).toBeInTheDocument();
    expect(pages.at(-1)).toBe(2);
  });

  it('offers no Audit Log at its address to someone without the permission', async () => {
    serve({ ...VIEWER_ME, permissionSets: [] }, () =>
      Response.json({ error: { code: 'FORBIDDEN', message: 'x' } }, { status: 403 }),
    );
    renderAt('/audit');
    await screen.findByText('ผู้ตรวจสอบ สมมุติ');
    expect(screen.queryByRole('heading', { name: 'บันทึกการตรวจสอบ' })).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('says plainly that nothing was shown when the read could not be audited', async () => {
    serve(VIEWER_ME, () =>
      Response.json({ error: { code: 'AUDIT_UNAVAILABLE', message: 'x' } }, { status: 503 }),
    );
    renderAt('/audit');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('ระบบบันทึกการตรวจสอบไม่พร้อม จึงไม่ได้แสดงข้อมูลใด ๆ');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('turns into the expired-sign-in page when the sign-in expires during a search', async () => {
    serve(VIEWER_ME, () =>
      Response.json({ error: { code: 'SESSION_EXPIRED', message: 'x' } }, { status: 401 }),
    );
    renderAt('/audit');

    expect(await screen.findByText('การเข้าสู่ระบบหมดอายุแล้ว')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'เข้าสู่ระบบอีกครั้ง' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'บันทึกการตรวจสอบ' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'เมนู' })).not.toBeInTheDocument();
  });

  it('never repeats an audited read on its own, even where queries retry by default', async () => {
    let searches = 0;
    serve(VIEWER_ME, () => {
      searches += 1;
      return Response.json({ error: { code: 'AUDIT_UNAVAILABLE', message: 'x' } }, { status: 503 });
    });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: 1, retryDelay: 0 } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/audit']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    // The error is shown only once every allowed retry has run, so the count is final here.
    await screen.findByRole('alert');
    expect(searches).toBe(1);
  });
});
