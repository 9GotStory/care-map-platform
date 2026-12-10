import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

function renderApp() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function respondToMe(response: Response) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async () => response.clone());
}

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
            details: { signInReference: 'K7PQ-3MZA', syntheticDataLabel: true },
          },
        },
        { status: 403 },
      ),
    );
    renderApp();

    expect(await screen.findByText('K7PQ-3MZA')).toBeInTheDocument();
    expect(screen.getByText(/ติดต่อสำนักงานสาธารณสุขอำเภอสอง/)).toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.getByText('ข้อมูลสมมติ')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ออกจากระบบ' })).toBeInTheDocument();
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

  it('keeps the Synthetic Data label in view when the account cannot be loaded', async () => {
    respondToMe(
      Response.json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'x' } }, { status: 500 }),
    );
    renderApp();

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('ข้อมูลสมมติ')).toBeInTheDocument();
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
