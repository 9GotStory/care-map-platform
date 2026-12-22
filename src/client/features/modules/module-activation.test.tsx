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
  processingDeclaration: {
    version: 'registry-draft-4',
    purpose: 'ระบุและติดตามดูแลกลุ่มเปราะบางในอำเภอ',
    legalBasis: { pending: 'OI-08, OI-09' },
    // Two of the kinds of Person data it lists (#105).
    requiredData: ['สถานะการขึ้นทะเบียน', 'หน่วยบริการร่วมดูแล'],
    recipients: ['โมดูลน้ำท่วม', 'โมดูลฝุ่น PM2.5'],
    retention: { pending: 'OI-12' },
  },
  history: [],
};

/** A synthetic Module whose declaration names no data and no recipient yet. */
const NAMES_NO_DATA = {
  moduleId: 'example-no-data',
  displayName: 'โมดูลตัวอย่างที่ยังไม่ระบุข้อมูล',
  status: 'not_activated',
  processingDeclaration: {
    version: 'example-no-data-1',
    purpose: 'ทดสอบคำประกาศที่ยังไม่ครบ',
    legalBasis: 'ใช้ข้อมูลสมมติเท่านั้น',
    requiredData: [],
    recipients: [],
    retention: 'ไม่เก็บข้อมูล',
  },
  history: [],
};

const EXAMPLE = {
  moduleId: 'example',
  displayName: 'โมดูลตัวอย่าง',
  status: 'suspended',
  processingDeclaration: {
    version: 'example-1',
    purpose: 'ทดสอบการเพิ่มโมดูล',
    legalBasis: 'ใช้ข้อมูลสมมติเท่านั้น',
    requiredData: ['ชื่อสมมติ'],
    recipients: ['เจ้าหน้าที่ สสอ.'],
    retention: 'ไม่เก็บข้อมูล',
  },
  history: [
    {
      fromStatus: 'not_activated',
      toStatus: 'activated',
      processingDeclarationVersion: 'example-1',
      reviewReferences: ['REVIEW-SYN-001', 'SECURITY-SYN-001'],
      reason: 'ผ่านการทบทวนแล้ว',
      approvedBy: { userId: 'u-approver', displayName: 'ผู้อนุมัติ สมมุติ' },
      changedAt: '2026-12-09T02:15:00.000Z',
    },
    {
      fromStatus: 'activated',
      toStatus: 'suspended',
      processingDeclarationVersion: 'example-1',
      reviewReferences: ['INCIDENT-SYN-002'],
      reason: 'ระงับระหว่างตรวจสอบ',
      approvedBy: { userId: 'u-approver', displayName: 'ผู้อนุมัติ สมมุติ' },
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
    expect(screen.queryByRole('link', { name: 'การเปิดใช้โมดูล' })).not.toBeInTheDocument();
    unmount();
    vi.restoreAllMocks();

    serve(APPROVER_ME, () => Response.json({ modules: [] }));
    renderAt('/');
    expect(await screen.findByRole('link', { name: 'การเปิดใช้โมดูล' })).toHaveAttribute(
      'href',
      '/modules',
    );
  });

  it('shows each Module with its status in words and its history', async () => {
    serve(APPROVER_ME, () => Response.json({ modules: [REGISTRY, EXAMPLE] }));
    renderAt('/modules');

    const registry = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    expect(within(registry).getByText('ยังไม่เปิดใช้')).toBeInTheDocument();
    expect(within(registry).getByText('ยังไม่มีการเปลี่ยนสถานะ')).toBeInTheDocument();

    const example = screen.getByRole('region', { name: 'โมดูลตัวอย่าง' });
    expect(within(example).getAllByText('ระงับชั่วคราว')[0]).toBeInTheDocument();
    const history = within(example).getAllByRole('listitem');
    expect(history).toHaveLength(2);
  });

  it('dates the current status, and lists the newest change first with its evidence and reason', async () => {
    serve(APPROVER_ME, () => Response.json({ modules: [EXAMPLE] }));
    renderAt('/modules');

    const example = await screen.findByRole('region', { name: 'โมดูลตัวอย่าง' });
    expect(within(example).getByText(/^ตั้งแต่ .+ · ผู้อนุมัติ สมมุติ$/)).toBeInTheDocument();

    const [newest, oldest] = within(example).getAllByRole('listitem');
    expect(newest).toHaveTextContent('INCIDENT-SYN-002');
    expect(newest).toHaveTextContent('เหตุผล: ระงับระหว่างตรวจสอบ');
    expect(oldest).toHaveTextContent('REVIEW-SYN-001, SECURITY-SYN-001');
  });

  it('shows the Processing Declaration being approved, never passing a gap off as settled', async () => {
    serve(APPROVER_ME, () => Response.json({ modules: [REGISTRY, EXAMPLE, NAMES_NO_DATA] }));
    renderAt('/modules');

    const registry = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    const declaration = within(registry).getByRole('group', {
      name: 'คำประกาศการประมวลผล ฉบับ registry-draft-4',
    });
    expect(within(declaration).getByText('ระบุและติดตามดูแลกลุ่มเปราะบางในอำเภอ')).toBeInTheDocument();
    expect(within(declaration).getAllByText('รอการทบทวน')).toHaveLength(2);
    expect(within(declaration).getByText(/OI-08, OI-09/)).toBeInTheDocument();
    // Each kind of data on a line of its own, numbered and counted, so each can be checked (#105).
    const [requiredData, recipients] = within(declaration).getAllByRole('list');
    expect(within(declaration).getByText('ข้อมูลที่ใช้ (2 รายการ)')).toBeInTheDocument();
    expect(
      within(requiredData!)
        .getAllByRole('listitem')
        .map((entry) => entry.textContent),
    ).toEqual(['สถานะการขึ้นทะเบียน', 'หน่วยบริการร่วมดูแล']);
    expect(within(declaration).getByText('ผู้รับข้อมูล (2 รายการ)')).toBeInTheDocument();
    expect(
      within(recipients!)
        .getAllByRole('listitem')
        .map((entry) => entry.textContent),
    ).toEqual(['โมดูลน้ำท่วม', 'โมดูลฝุ่น PM2.5']);
    expect(within(declaration).queryByText('ยังไม่ได้ระบุ')).not.toBeInTheDocument();

    const namesNoData = screen.getByRole('region', { name: 'โมดูลตัวอย่างที่ยังไม่ระบุข้อมูล' });
    expect(within(namesNoData).getAllByText('ยังไม่ได้ระบุ')).toHaveLength(2);

    const example = screen.getByRole('region', { name: 'โมดูลตัวอย่าง' });
    expect(within(example).getByText('ชื่อสมมติ')).toBeInTheDocument();
    expect(within(example).queryByText('รอการทบทวน')).not.toBeInTheDocument();
  });

  it('says what a change will do before it is made, and what evidence to cite', async () => {
    serve(APPROVER_ME, () => Response.json({ modules: [REGISTRY, EXAMPLE] }));
    renderAt('/modules');

    const registry = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    const form = within(registry).getByRole('form', { name: 'เปลี่ยนสถานะ' });
    expect(form).toHaveTextContent('ยังไม่เปิดใช้ → เปิดใช้แล้ว ตามคำประกาศฉบับ registry-draft-4');
    expect(form).toHaveTextContent('โมดูลจะเริ่มทำงานและใช้ข้อมูลตามคำประกาศฉบับนี้');
    expect(
      within(form).getByLabelText('หลักฐานการอนุมัติ (หนึ่งรายการต่อบรรทัด)'),
    ).toHaveAccessibleDescription(/ห้ามใส่ชื่อหรือข้อมูลส่วนบุคคล/);

    const example = screen.getByRole('region', { name: 'โมดูลตัวอย่าง' });
    expect(within(example).getByRole('form', { name: 'เปลี่ยนสถานะ' })).toHaveTextContent(
      'ระงับชั่วคราว → เปิดใช้แล้ว',
    );
  });

  it.each([
    ['   ', 'ใส่หลักฐานอย่างน้อย 1 รายการ'],
    [Array.from({ length: 11 }, (_, i) => `REF-${i + 1}`).join('{enter}'), 'ใส่ได้ไม่เกิน 10 รายการ'],
    [`OK-1{enter}${'X'.repeat(101)}`, 'รายการที่ 2 ยาวเกิน 100 ตัวอักษร'],
  ])('points at evidence it would refuse before sending it (%#)', async (typed, problem) => {
    const posted: unknown[] = [];
    serve(APPROVER_ME, ({ method, body }) => {
      if (method === 'POST') posted.push(body);
      return Response.json({ modules: [REGISTRY] });
    });
    renderAt('/modules');

    const registry = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    const references = within(registry).getByLabelText('หลักฐานการอนุมัติ (หนึ่งรายการต่อบรรทัด)');
    await userEvent.type(references, typed);
    await userEvent.type(within(registry).getByLabelText('เหตุผล'), 'ผ่านการทบทวน');
    await userEvent.click(within(registry).getByRole('button', { name: 'เปิดใช้โมดูลนี้' }));

    expect(references).toHaveAttribute('aria-invalid', 'true');
    expect(references).toHaveAccessibleDescription(new RegExp(problem));
    expect(references).toHaveFocus();
    expect(posted).toEqual([]);
  });

  it('names who approved each change, not their User ID', async () => {
    serve(APPROVER_ME, () => Response.json({ modules: [EXAMPLE] }));
    renderAt('/modules');

    const example = await screen.findByRole('region', { name: 'โมดูลตัวอย่าง' });
    const [latest] = within(example).getAllByRole('listitem');
    expect(within(latest!).getByText(/ผู้อนุมัติ สมมุติ/)).toBeInTheDocument();
    expect(within(example).queryByText(/u-approver/)).not.toBeInTheDocument();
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

    // The saved message names the new state and takes focus; the form starts empty again,
    // so the next change never carries this one's evidence (critique F1, F7, F15).
    const saved = await within(registry).findByRole('status');
    expect(saved).toHaveTextContent('บันทึกแล้ว: เปิดใช้แล้ว');
    expect(saved).toHaveFocus();
    expect(within(registry).getByLabelText('หลักฐานการอนุมัติ (หนึ่งรายการต่อบรรทัด)')).toHaveValue('');
    expect(within(registry).getByLabelText('เหตุผล')).toHaveValue('');
    expect(posted).toEqual([
      {
        path: '/api/module-activation/registry',
        body: {
          status: 'activated',
          processingDeclarationVersion: 'registry-draft-4',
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

    // The one save-failure message (#26): nothing was saved, why, and the entries are kept.
    const message = await within(registry).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(within(message).getByText('ยังไม่ได้บันทึก')).toBeInTheDocument();
    expect(within(message).getByText(why)).toBeInTheDocument();
    expect(message).toHaveFocus();
  });

  // Found by the Spec review: the earlier failure stayed beside the evidence's own problem.
  it('lets go of an earlier failure once the evidence is refused before sending', async () => {
    serve(APPROVER_ME, ({ method }) =>
      method === 'POST'
        ? Response.json({ error: { code: 'STATUS_CHANGED', message: 'x' } }, { status: 409 })
        : Response.json({ modules: [REGISTRY] }),
    );
    renderAt('/modules');
    const registry = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    const references = within(registry).getByLabelText('หลักฐานการอนุมัติ (หนึ่งรายการต่อบรรทัด)');
    await userEvent.type(references, 'REVIEW-SYN-001');
    await userEvent.type(within(registry).getByLabelText('เหตุผล'), 'ผ่านการทบทวน');
    await userEvent.click(within(registry).getByRole('button', { name: 'เปิดใช้โมดูลนี้' }));
    await within(registry).findByRole('group', { name: 'ยังไม่ได้บันทึก' });

    await userEvent.clear(references);
    await userEvent.type(references, '   ');
    await userEvent.click(within(registry).getByRole('button', { name: 'เปิดใช้โมดูลนี้' }));

    expect(references).toHaveFocus();
    expect(within(registry).queryByRole('group', { name: 'ยังไม่ได้บันทึก' })).not.toBeInTheDocument();
  });

  it('says it is saving while the change is on its way', async () => {
    serve(APPROVER_ME, ({ method }) =>
      method === 'POST'
        ? (new Promise<Response>(() => undefined) as unknown as Response)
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

    expect(await within(registry).findByRole('button', { name: 'กำลังบันทึก…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('says when no Module is registered', async () => {
    serve(APPROVER_ME, () => Response.json({ modules: [] }));
    renderAt('/modules');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'การเปิดใช้โมดูล' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('ยังไม่มีโมดูลที่ลงทะเบียน')).toBeInTheDocument();
  });

  it.each([
    ['FORBIDDEN', 403, 'บัญชีนี้ไม่มีสิทธิ์อนุมัติการเปิดใช้โมดูล'],
    ['AUDIT_UNAVAILABLE', 503, 'ระบบบันทึกการตรวจสอบไม่พร้อม จึงไม่ได้แสดงข้อมูลใด ๆ'],
  ])('says why the list could not be shown: %s', async (code, status, message) => {
    serve(APPROVER_ME, () => Response.json({ error: { code, message: 'x' } }, { status }));
    renderAt('/modules');
    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});
