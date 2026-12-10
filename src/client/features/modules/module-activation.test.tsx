import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';

const APPROVER_ME = {
  user: { userId: 'u-approver', displayName: 'ผู้อนุมัติ สมมุติ' },
  roles: [{ role: 'district_health_office_staff' }],
  permissionSets: ['module_activation_approver'],
  syntheticDataLabel: true,
  activatedModules: [],
};

const REGISTRY = {
  moduleId: 'registry',
  displayName: 'ทะเบียนกลุ่มเปราะบาง',
  status: 'not_activated',
  processingDeclarationVersion: 'registry-draft-1',
  history: [],
};

const EXAMPLE = {
  moduleId: 'example',
  displayName: 'โมดูลตัวอย่าง',
  status: 'suspended',
  processingDeclarationVersion: 'example-1',
  history: [
    {
      fromStatus: 'not_activated',
      toStatus: 'activated',
      processingDeclarationVersion: 'example-1',
      reviewReferences: ['REVIEW-SYN-001'],
      reason: 'ผ่านการทบทวนแล้ว',
      approvedBy: 'u-approver',
      changedAt: '2026-12-09T02:15:00.000Z',
    },
    {
      fromStatus: 'activated',
      toStatus: 'suspended',
      processingDeclarationVersion: 'example-1',
      reviewReferences: ['INCIDENT-SYN-002'],
      reason: 'ระงับระหว่างตรวจสอบ',
      approvedBy: 'u-approver',
      changedAt: '2026-12-10T03:00:00.000Z',
    },
  ],
};

type Handler = (request: { method: string; path: string; body: unknown }) => Response;

function serve(me: unknown, onModules: Handler) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, 'https://caremap.test');
    if (url.pathname === '/api/me') return Response.json(me);
    if (url.pathname.startsWith('/api/module-activation')) {
      const method = input instanceof Request ? input.method : (init?.method ?? 'GET');
      const text = input instanceof Request ? await input.clone().text() : init?.body;
      const body: unknown = text ? JSON.parse(String(text)) : undefined;
      return onModules({ method, path: url.pathname, body });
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

describe('the Modules administration screen', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is offered only to the module activation approver', async () => {
    serve({ ...APPROVER_ME, permissionSets: [] }, () => Response.json({ modules: [] }));
    const { unmount } = renderAt('/');
    await screen.findByText('ผู้อนุมัติ สมมุติ');
    expect(screen.queryByRole('link', { name: 'โมดูล' })).not.toBeInTheDocument();
    unmount();
    vi.restoreAllMocks();

    serve(APPROVER_ME, () => Response.json({ modules: [] }));
    renderAt('/');
    expect(await screen.findByRole('link', { name: 'โมดูล' })).toHaveAttribute('href', '/modules');
  });

  it('shows each Module with its status in words, its declaration version and its history', async () => {
    serve(APPROVER_ME, () => Response.json({ modules: [REGISTRY, EXAMPLE] }));
    renderAt('/modules');

    const registry = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    expect(within(registry).getByText('ยังไม่เปิดใช้')).toBeInTheDocument();
    expect(within(registry).getByText('registry-draft-1')).toBeInTheDocument();
    expect(within(registry).getByText('ยังไม่มีการเปลี่ยนสถานะ')).toBeInTheDocument();

    const example = screen.getByRole('region', { name: 'โมดูลตัวอย่าง' });
    expect(within(example).getAllByText('ระงับชั่วคราว')[0]).toBeInTheDocument();
    const history = within(example).getAllByRole('listitem');
    expect(history).toHaveLength(2);
    expect(within(history[1]!).getByText('INCIDENT-SYN-002')).toBeInTheDocument();
    expect(within(history[1]!).getByText('ระงับระหว่างตรวจสอบ')).toBeInTheDocument();
  });

  it('activates a Module with its approval evidence, tied to its declaration version', async () => {
    const posted: unknown[] = [];
    serve(APPROVER_ME, ({ method, path, body }) => {
      if (method === 'POST') {
        posted.push({ path, body });
        return Response.json({ moduleId: 'registry', status: 'activated' });
      }
      return Response.json({ modules: [REGISTRY, EXAMPLE] });
    });
    renderAt('/modules');

    const registry = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    await userEvent.type(
      within(registry).getByLabelText('หลักฐานการอนุมัติ (หนึ่งรายการต่อบรรทัด)'),
      'REVIEW-SYN-001{enter}SECURITY-SYN-001',
    );
    await userEvent.type(within(registry).getByLabelText('เหตุผล'), 'ผ่านการทบทวนครบแล้ว');
    await userEvent.click(within(registry).getByRole('button', { name: 'เปิดใช้โมดูลนี้' }));

    expect(await within(registry).findByRole('status')).toHaveTextContent('บันทึกแล้ว');
    expect(posted).toEqual([
      {
        path: '/api/module-activation/registry',
        body: {
          status: 'activated',
          processingDeclarationVersion: 'registry-draft-1',
          reviewReferences: ['REVIEW-SYN-001', 'SECURITY-SYN-001'],
          reason: 'ผ่านการทบทวนครบแล้ว',
        },
      },
    ]);
    const example = screen.getByRole('region', { name: 'โมดูลตัวอย่าง' });
    expect(within(example).getByRole('button', { name: 'เปิดใช้อีกครั้ง' })).toBeInTheDocument();
  });

  it.each([
    ['STATUS_CHANGED', 'สถานะของโมดูลนี้เปลี่ยนไประหว่างนี้ โหลดหน้าใหม่เพื่อดูสถานะล่าสุด'],
    [
      'DECLARATION_VERSION_MISMATCH',
      'คำประกาศการประมวลผลของโมดูลนี้เปลี่ยนฉบับแล้ว โหลดหน้าใหม่แล้วอนุมัติตามฉบับล่าสุด',
    ],
  ])('says why a %s refusal saved nothing', async (code, why) => {
    serve(APPROVER_ME, ({ method }) =>
      method === 'POST'
        ? Response.json({ error: { code, message: 'x' } }, { status: 409 })
        : Response.json({ modules: [REGISTRY] }),
    );
    renderAt('/modules');

    const registry = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    await userEvent.type(
      within(registry).getByLabelText('หลักฐานการอนุมัติ (หนึ่งรายการต่อบรรทัด)'),
      'REVIEW-SYN-001',
    );
    await userEvent.type(within(registry).getByLabelText('เหตุผล'), 'ผ่านการทบทวน');
    await userEvent.click(within(registry).getByRole('button', { name: 'เปิดใช้โมดูลนี้' }));

    expect(await within(registry).findByRole('alert')).toHaveTextContent(
      `${why} ไม่ได้บันทึกการเปลี่ยนแปลงนี้`,
    );
  });
});
