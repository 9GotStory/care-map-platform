import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

function renderApp(initialEntries: string[] = ['/']) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('App', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens on Care Map in Thai and asks the server for nothing', () => {
    const fetch = vi.spyOn(globalThis, 'fetch');

    renderApp(['/']);

    expect(screen.getByRole('heading', { name: 'แผนที่เมื่อเกิดเหตุ' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'เมนูหลัก' })).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('shows the state of the system on the health route', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      Response.json({ status: 'ok', environment: 'local', database: 'connected' }),
    );

    renderApp(['/health']);

    expect(await screen.findByText('เชื่อมต่อแล้ว')).toBeInTheDocument();
    expect(screen.getByText('ปกติ')).toBeInTheDocument();
    expect(screen.getByText('local')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'สถานะระบบ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ตรวจอีกครั้ง' })).toBeInTheDocument();
  });

  it('reports a malformed health response on the page', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ status: 'ok' }));

    renderApp(['/health']);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'ตรวจสถานะไม่สำเร็จ: เซิร์ฟเวอร์ส่งข้อมูลที่อ่านไม่ได้',
    );
  });

  it('reports a failure that carries no message of its own by its status', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () => new Response('<html></html>', { status: 502, statusText: 'Bad Gateway' }),
    );

    renderApp(['/health']);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'ตรวจสถานะไม่สำเร็จ: คำขอไม่สำเร็จ (รหัส 502)',
    );
  });

  it('shows a not-found page with the navigation and a way back to the home page', async () => {
    const user = userEvent.setup();
    renderApp(['/does-not-exist']);

    expect(screen.getByRole('heading', { name: 'ไม่พบหน้านี้' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'เมนูหลัก' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'กลับหน้าหลัก' }));

    expect(screen.getByRole('heading', { name: 'แผนที่เมื่อเกิดเหตุ' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'ไม่พบหน้านี้' })).not.toBeInTheDocument();
  });
});
