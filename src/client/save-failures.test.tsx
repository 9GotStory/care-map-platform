import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

/**
 * A save that did not happen (#26, #1 story 62): one message on every form, in three
 * parts (nothing was saved, why, and that what was entered is still there), which
 * takes the focus. Synthetic Data only (ADR-0018).
 */

const ADMIN_ID = '0b9f6a2e-0000-4000-8000-0000000c2b01';
const STAFF_ID = '0b9f6a2e-0000-4000-8000-0000000c2b02';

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
  permissionSets: [],
  lastSignInAt: '2026-12-01T01:00:00.000Z',
  identities: [],
};

type Answer = () => Response | Promise<Response>;

/** Answers each "METHOD /path" with its own response; the open events are none. */
function respond(routes: Record<string, Answer>) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = input instanceof Request ? input : undefined;
    const method = (request?.method ?? init?.method ?? 'GET').toUpperCase();
    const path = new URL(request ? request.url : String(input), 'https://caremap.test').pathname;
    if (path === '/api/open-events') return Response.json({ entries: [], incomplete: false });
    const answer = routes[`${method} ${path}`];
    return answer
      ? answer()
      : Response.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 });
  });
}

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const failing = (code: string, status: number) => () =>
  Response.json({ error: { code, message: 'x' } }, { status });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a save that did not happen', () => {
  it('says nothing was saved, why, and that what was entered is still there, and takes the focus', async () => {
    respond({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () => Response.json({ account: STAFF }),
      [`PUT /api/accounts/${STAFF_ID}/status`]: failing('SAVE_FAILED', 503),
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: 'สถานะบัญชี' })).closest('section')!;
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'ลาออก');

    await userEvent.click(within(section).getByRole('button', { name: 'ระงับบัญชี' }));

    const message = await within(section).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(within(message).getByText('ยังไม่ได้บันทึก')).toBeInTheDocument();
    expect(within(message).getByText('ระบบขัดข้องชั่วคราว')).toBeInTheDocument();
    expect(within(message).getByText('ข้อมูลที่กรอกยังอยู่ แก้ไขแล้วบันทึกอีกครั้งได้')).toBeInTheDocument();
    await waitFor(() => expect(message).toHaveFocus());
    expect(within(section).getByLabelText('เหตุผล')).toHaveValue('ลาออก');
  });
});

describe('a save that got no answer', () => {
  // PO, after the critique of C2b: with no answer the save may have happened, so saying
  // "not saved" would invite a second, duplicate save.
  it('says it is not known whether it was saved, and to look before saving again', async () => {
    respond({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () => Response.json({ account: STAFF }),
      [`PUT /api/accounts/${STAFF_ID}/status`]: () =>
        Promise.reject(new TypeError('Failed to fetch')),
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: 'สถานะบัญชี' })).closest('section')!;
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'ลาออก');

    await userEvent.click(within(section).getByRole('button', { name: 'ระงับบัญชี' }));

    const message = await within(section).findByRole('group', { name: 'ยังไม่แน่ใจว่าบันทึกแล้ว' });
    expect(within(message).getByText('ไม่ได้รับคำตอบจากระบบ')).toBeInTheDocument();
    expect(within(message).getByText('ตรวจในรายการก่อนบันทึกอีกครั้ง')).toBeInTheDocument();
    await waitFor(() => expect(message).toHaveFocus());
    expect(within(section).queryByText('ยังไม่ได้บันทึก')).not.toBeInTheDocument();
  });
});

describe('a save refused before it reached Care Map', () => {
  // Found by the Spec review: an answer without Care Map's error code, below 500 (an edge's
  // 413, say), certainly saved nothing, so it is not told as "may have saved".
  it('says nothing was saved', async () => {
    respond({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () => Response.json({ account: STAFF }),
      [`PUT /api/accounts/${STAFF_ID}/status`]: () =>
        new Response('Payload Too Large', { status: 413 }),
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: 'สถานะบัญชี' })).closest('section')!;
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'ลาออก');

    await userEvent.click(within(section).getByRole('button', { name: 'ระงับบัญชี' }));

    const message = await within(section).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(within(message).getByText('ระบบขัดข้องชั่วคราว')).toBeInTheDocument();
  });
});

describe('a new account that was not added', () => {
  async function fillNewAccount({ withRole }: { withRole: boolean }) {
    await userEvent.type(await screen.findByLabelText('รหัสอ้างอิงการเข้าสู่ระบบ'), 'K7PQ-3MZA');
    await userEvent.type(screen.getByLabelText('อีเมล (ใช้ตรวจทานเท่านั้น)'), 'x@example.test');
    await userEvent.type(screen.getByLabelText('ชื่อที่แสดง'), 'ใครสักคน');
    if (withRole) await userEvent.click(screen.getByRole('checkbox', { name: 'เจ้าหน้าที่ สสอ.' }));
    await userEvent.type(screen.getByLabelText('เหตุผล'), 'ทดสอบ');
    await userEvent.click(screen.getByRole('button', { name: 'เพิ่มบัญชี' }));
  }

  it("gives the server's reason in the same message", async () => {
    respond({
      'GET /api/me': () => Response.json(ADMIN_ME),
      'POST /api/accounts': failing('EMAIL_MISMATCH', 409),
    });
    renderAt('/accounts/new');
    await fillNewAccount({ withRole: true });

    const message = await screen.findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(within(message).getByText('ยังไม่ได้บันทึก')).toBeInTheDocument();
    expect(within(message).getByText('อีเมลไม่ตรงกับการเข้าสู่ระบบของรหัสอ้างอิงนี้')).toBeInTheDocument();
    await waitFor(() => expect(message).toHaveFocus());
  });

  it('gives a missing role as the reason, before anything is sent', async () => {
    respond({ 'GET /api/me': () => Response.json(ADMIN_ME) });
    renderAt('/accounts/new');
    await fillNewAccount({ withRole: false });

    const message = await screen.findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(within(message).getByText('เลือกบทบาทอย่างน้อยหนึ่งบทบาท')).toBeInTheDocument();
    await waitFor(() => expect(message).toHaveFocus());
  });

  // Found by the critique: a second press with the same mistake changed nothing at all.
  it('takes the focus again when the same mistake is sent again', async () => {
    respond({ 'GET /api/me': () => Response.json(ADMIN_ME) });
    renderAt('/accounts/new');
    await fillNewAccount({ withRole: false });
    await screen.findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    screen.getByLabelText('เหตุผล').focus();

    await userEvent.click(screen.getByRole('button', { name: 'เพิ่มบัญชี' }));

    expect(screen.getByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveFocus();
  });

  // Found by the critique: the missing-role message stayed after a role was ticked.
  it('lets go of the missing-role message once a role is ticked', async () => {
    respond({ 'GET /api/me': () => Response.json(ADMIN_ME) });
    renderAt('/accounts/new');
    await fillNewAccount({ withRole: false });
    await screen.findByRole('group', { name: 'ยังไม่ได้บันทึก' });

    await userEvent.click(screen.getByRole('checkbox', { name: 'เจ้าหน้าที่ สสอ.' }));

    expect(screen.queryByRole('group', { name: 'ยังไม่ได้บันทึก' })).not.toBeInTheDocument();
  });

  it('reads "กำลังบันทึก…" on its button while it is added', async () => {
    respond({
      'GET /api/me': () => Response.json(ADMIN_ME),
      'POST /api/accounts': () => new Promise<Response>(() => {}),
    });
    renderAt('/accounts/new');
    await fillNewAccount({ withRole: true });

    expect(await screen.findByRole('button', { name: 'กำลังบันทึก…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });
});

describe('a save under way', () => {
  const NEVER_ANSWERED = () => new Promise<Response>(() => {});

  it.each([
    ['สถานะบัญชี', 'ระงับบัญชี', `PUT /api/accounts/${STAFF_ID}/status`],
    ['บทบาทและชุดสิทธิ์', 'บันทึกบทบาทและชุดสิทธิ์', `PUT /api/accounts/${STAFF_ID}/access`],
  ])('reads "กำลังบันทึก…" on the save button of %s', async (title, label, route) => {
    let saves = 0;
    const sent = () => saves;
    respond({
      'GET /api/me': () => Response.json(ADMIN_ME),
      [`GET /api/accounts/${STAFF_ID}`]: () => Response.json({ account: STAFF }),
      [route]: () => {
        saves += 1;
        return NEVER_ANSWERED();
      },
    });
    renderAt(`/accounts/${STAFF_ID}`);
    const section = (await screen.findByRole('heading', { name: title })).closest('section')!;
    await userEvent.type(within(section).getByLabelText('เหตุผล'), 'ทดสอบ');

    await userEvent.click(within(section).getByRole('button', { name: label }));

    // Found by the critique: a disabled button dropped the keyboard to the page.
    const saving = await within(section).findByRole('button', { name: 'กำลังบันทึก…' });
    expect(saving).toHaveAttribute('aria-disabled', 'true');
    await waitFor(() => expect(saving).toHaveFocus());
    await userEvent.click(saving);
    expect(sent()).toBe(1);
  });
});
