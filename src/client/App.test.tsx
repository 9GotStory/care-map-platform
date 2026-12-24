import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DISTRICT_HEALTH_OFFICE } from '@/test/district-health-office';
import indexHtml from '../../index.html?raw';
import { App } from './App';

const SIGNED_IN = {
  user: { userId: 'u1', displayName: 'นางสาวทดสอบ ตัวอย่าง' },
  roles: [],
  permissionSets: [],
  syntheticDataLabel: true,
  districtHealthOffice: DISTRICT_HEALTH_OFFICE,
  activatedModules: [],
};

function renderApp() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...view, queryClient };
}

function respondToMe(response: Response) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async () => response.clone());
}

describe('the document', () => {
  // Characterization: the page was in Thai already; mutation-checked against `lang="en"`.
  it('is in Thai, so a screen reader reads it with a Thai voice (WCAG 3.1.1)', () => {
    const page = new DOMParser().parseFromString(indexHtml, 'text/html');
    expect(page.documentElement.lang).toBe('th');
  });
});

describe('the Care Map shell', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows a signed-in user the empty shell with the Synthetic Data label and sign out', async () => {
    respondToMe(
      Response.json({
        user: { userId: 'u1', displayName: 'นางสาวทดสอบ ตัวอย่าง' },
        roles: [],
        permissionSets: [],
        syntheticDataLabel: true,
        activatedModules: [],
      }),
    );
    renderApp();

    expect(await screen.findByText('นางสาวทดสอบ ตัวอย่าง')).toBeInTheDocument();
    const banner = screen.getByRole('banner');
    expect(within(banner).getByText('ข้อมูลสมมติ')).toBeInTheDocument();
    expect(within(banner).getByRole('link', { name: 'ออกจากระบบ' })).toHaveAttribute(
      'href',
      '/cdn-cgi/access/logout',
    );
  });

  it("names the deployment's own office in the header, and Song's nowhere (DEC-020)", async () => {
    respondToMe(Response.json(SIGNED_IN));
    const { container } = renderApp();

    expect(await within(screen.getByRole('banner')).findByText('สสอ.สมมติ')).toBeInTheDocument();
    expect(container).not.toHaveTextContent('สอง');
  });

  it('sends the Care Map request header with its API requests', async () => {
    const fetchSpy = respondToMe(
      Response.json({
        user: { userId: 'u1', displayName: 'นางสาวทดสอบ ตัวอย่าง' },
        roles: [],
        permissionSets: [],
        syntheticDataLabel: true,
        activatedModules: [],
      }),
    );
    renderApp();
    await screen.findByText('นางสาวทดสอบ ตัวอย่าง');

    const [input, init] = fetchSpy.mock.calls[0]!;
    const headers = new Headers(input instanceof Request ? input.headers : init?.headers);
    expect(headers.get('X-Care-Map-Request')).toBe('1');
  });

  it('stops someone without an approved account at a page with the sign-in reference and no request button', async () => {
    respondToMe(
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
    );
    const { container } = renderApp();

    expect(await screen.findByText('K7PQ-3MZA')).toBeInTheDocument();
    expect(
      screen.getByText(/^กรุณาติดต่อสำนักงานสาธารณสุขอำเภอสมมติ และแจ้งรหัสอ้างอิงนี้/),
    ).toBeInTheDocument();
    expect(within(screen.getByRole('banner')).getByText('สสอ.สมมติ')).toBeInTheDocument();
    expect(container).not.toHaveTextContent('สอง');
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.getByText('ข้อมูลสมมติ')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ออกจากระบบ' })).toBeInTheDocument();
  });

  it.each([
    [
      'waits for its account to be approved',
      'บัญชีนี้ยังใช้ Care Map ไม่ได้ · Care Map',
      403,
      {
        code: 'NOT_APPROVED',
        message: 'x',
        details: {
          signInReference: 'K7PQ-3MZA',
          syntheticDataLabel: true,
          districtHealthOffice: DISTRICT_HEALTH_OFFICE,
        },
      },
    ],
    [
      'has expired',
      'การเข้าสู่ระบบหมดอายุแล้ว · Care Map',
      401,
      { code: 'SESSION_EXPIRED', message: 'x' },
    ],
    [
      'cannot be read',
      'เปิด Care Map ไม่สำเร็จ · Care Map',
      500,
      { code: 'INTERNAL_SERVER_ERROR', message: 'x' },
    ],
  ])('names the page in the browser tab when the sign-in %s', async (_, title, status, error) => {
    respondToMe(Response.json({ error }, { status }));
    renderApp();

    await screen.findByRole('heading', { level: 1 });
    expect(document.title).toBe(title);
  });

  it('marks its own name as English, for a screen reader to say it so (WCAG 3.1.2)', async () => {
    respondToMe(
      Response.json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'x' } }, { status: 500 }),
    );
    renderApp();

    const heading = await screen.findByRole('heading', { name: 'เปิด Care Map ไม่สำเร็จ' });
    expect(within(heading).getByText('Care Map')).toHaveAttribute('lang', 'en');
    expect(within(screen.getByRole('banner')).getByText('Care Map')).toHaveAttribute('lang', 'en');
  });

  it('tells a user whose sign-in expired, and signs in again on the same page', async () => {
    respondToMe(
      Response.json({ error: { code: 'SESSION_EXPIRED', message: 'x' } }, { status: 401 }),
    );
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, href: 'https://caremap.test/', assign });
    renderApp();

    await userEvent.click(await screen.findByRole('button', { name: 'เข้าสู่ระบบอีกครั้ง' }));
    expect(screen.getByText('การเข้าสู่ระบบหมดอายุแล้ว')).toBeInTheDocument();
    expect(assign).toHaveBeenCalledWith('https://caremap.test/');
    vi.unstubAllGlobals();
  });

  it('still names the office when the sign-in expires on an open screen', async () => {
    let expired = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      expired
        ? Response.json({ error: { code: 'SESSION_EXPIRED', message: 'x' } }, { status: 401 })
        : Response.json(SIGNED_IN),
    );
    const { queryClient } = renderApp();
    await screen.findByText('สสอ.สมมติ');

    expired = true;
    await act(() => queryClient.invalidateQueries({ queryKey: ['session'] }));

    expect(await screen.findByText('การเข้าสู่ระบบหมดอายุแล้ว')).toBeInTheDocument();
    expect(within(screen.getByRole('banner')).getByText('สสอ.สมมติ')).toBeInTheDocument();
  });

  it('keeps the Synthetic Data label in view when the account cannot be loaded', async () => {
    respondToMe(
      Response.json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'x' } }, { status: 500 }),
    );
    renderApp();

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('ข้อมูลสมมติ')).toBeInTheDocument();
  });

  it('tells a user whose account cannot be loaded to contact the deployment’s own office', async () => {
    respondToMe(
      Response.json(
        {
          error: {
            code: 'INTERNAL_SERVER_ERROR',
            message: 'x',
            details: { districtHealthOffice: DISTRICT_HEALTH_OFFICE },
          },
        },
        { status: 500 },
      ),
    );
    const { container } = renderApp();

    expect(await screen.findByRole('alert')).toHaveTextContent(/ให้ติดต่อสำนักงานสาธารณสุขอำเภอสมมติ$/);
    expect(within(screen.getByRole('banner')).getByText('สสอ.สมมติ')).toBeInTheDocument();
    expect(container).not.toHaveTextContent('สอง');
  });

  it.each([
    ['no answer comes', () => Promise.reject(new TypeError('synthetic network failure'))],
    [
      'the deployment is not configured',
      async () =>
        Response.json({ error: { code: 'CONFIGURATION_ERROR', message: 'x' } }, { status: 503 }),
    ],
  ])('names no office when %s', async (_, answer) => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(answer);
    renderApp();

    expect(await screen.findByRole('alert')).toHaveTextContent(/ให้ติดต่อสำนักงานสาธารณสุขอำเภอ$/);
  });

  it('hides the label only when the deployment turns it off', async () => {
    respondToMe(
      Response.json({
        user: { userId: 'u1', displayName: 'นางสาวทดสอบ ตัวอย่าง' },
        roles: [],
        permissionSets: [],
        syntheticDataLabel: false,
        activatedModules: [],
      }),
    );
    renderApp();

    await screen.findByText('นางสาวทดสอบ ตัวอย่าง');
    expect(screen.queryByText('ข้อมูลสมมติ')).not.toBeInTheDocument();
  });
});
