import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { Address } from '@/test/address';
import { peoplePage } from '@/test/people-page';

/**
 * A unit's own Transfer requests (Spec #4 stories 110, 115; #59), with the API faked at the
 * fetch boundary, for presentation rules only. Synthetic Data only (ADR-0018).
 */

const me = (role: string) => ({
  user: { userId: 'u-unit', displayName: 'สมศรี ทดสอบ' },
  roles: [role === 'service_unit_staff' ? { role, serviceUnitId: 'SU-SYN-01' } : { role }],
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['registry'],
});

const LIST = '/api/modules/registry/transfer-requests';
const PAGE = '/people/transfer-requests';

const request = (handle: string, fullName: string, over: object = {}) => ({
  handle,
  fullName,
  personHandle: `person-of-${handle}` as string | null,
  receivingUnit: { serviceUnitId: 'SU-SYN-02', name: 'สสช.ทดสอบสอง' },
  openedAt: '2026-12-15T03:00:00.000Z',
  outcome: null as object | null,
  ...over,
});
type Listed = ReturnType<typeof request>;

const ended = (kind: string, reason: string | null, cancelledBecause: string | null = null) => ({
  outcome: { kind, reason, cancelledBecause, at: '2026-12-20T03:00:00.000Z' },
});

interface Call {
  method: string;
  path: string;
  page: string | null;
  body: unknown;
}

/** Fakes the API; a handler may answer a call first, otherwise the defaults do. */
function serve(
  requests: () => Listed[],
  {
    role = 'service_unit_staff',
    hasMore = false,
    handler = () => undefined,
  }: { role?: string; hasMore?: boolean; handler?: (call: Call) => Response | undefined } = {},
) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : String(input),
      'https://caremap.test',
    );
    if (url.pathname === '/api/me') return Response.json(me(role));
    const call: Call = {
      method: init?.method ?? 'GET',
      path: url.pathname,
      page: url.searchParams.get('page'),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(call);
    const answered = handler(call);
    if (answered) return answered;
    if (call.path === LIST) {
      return Response.json({
        requests: requests(),
        page: Number(call.page ?? 1),
        pageSize: 50,
        hasMore: hasMore && call.page !== '2',
      });
    }
    if (call.path === '/api/modules/registry/people') return Response.json(peoplePage([]));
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
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The requests under this heading. */
const rows = async (heading: string) =>
  within(await screen.findByRole('list', { name: heading })).getAllByRole('listitem');
const WAITING = 'รอ สสอ. ตัดสิน';
const ENDED = 'สิ้นสุดแล้ว';
const textOf = (element: HTMLElement) => element.textContent.replace(/\s+/g, ' ').trim();

afterEach(() => vi.restoreAllMocks());

const BUA = 'นางบัวเรียน สมมุติ';
const KHAM = 'นายคำ สมมุติ';

describe("a unit's own Transfer requests (Spec #4 story 115)", () => {
  it('are opened from the people list by the unit, and not offered to the office', async () => {
    serve(() => [request('own-1', BUA)]);
    const page = renderAt('/people');

    await userEvent.click(await screen.findByRole('link', { name: 'คำขอโอนของหน่วย' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'คำขอโอนของหน่วย' })).toBeVisible();
    expect(screen.getByRole('link', { name: '‹ คนในความดูแล' })).toHaveAttribute('href', '/people');

    page.unmount();
    vi.restoreAllMocks();
    serve(() => [], { role: 'district_health_office_staff' });
    renderAt('/people');
    await screen.findByRole('heading', { level: 1, name: 'ทะเบียนบุคคลกลุ่มเปราะบาง' });
    expect(screen.queryByRole('link', { name: 'คำขอโอนของหน่วย' })).not.toBeInTheDocument();
  });

  it('say of each where to, since when, and what became of it and why', async () => {
    serve(() => [
      request('own-1', BUA),
      request('own-2', KHAM, { personHandle: null, ...ended('approved', 'บ้านลูกอยู่ในเขต สสช.') }),
      request('own-3', 'นางสาย สมมุติ', ended('rejected', 'ยังพักอยู่ในเขตเดิม')),
      request('own-4', 'นายดี สมมุติ', ended('withdrawn', 'ครอบครัวยังไม่ย้าย')),
      request('own-5', 'นางมี สมมุติ', {
        personHandle: null,
        ...ended('cancelled', null, 'deceased'),
      }),
      request('own-6', 'นายมา สมมุติ', ended('cancelled', null, 'registered_in_error')),
    ]);
    renderAt(PAGE);

    expect((await rows(WAITING)).map(textOf)).toEqual([
      'นางบัวเรียน สมมุติ ขอโอนไป สสช.ทดสอบสอง · รอ สสอ. ตัดสิน ขอเมื่อ 15 ธ.ค. 2569 ถอนคำขอ…',
    ]);
    expect((await rows(ENDED)).map(textOf)).toEqual([
      'นายคำ สมมุติ ขอโอนไป สสช.ทดสอบสอง ขอเมื่อ 15 ธ.ค. 2569 อนุมัติการโอน ตัดสินเมื่อ 20 ธ.ค. 2569 เหตุผลของ สสอ.: บ้านลูกอยู่ในเขต สสช.',
      'นางสาย สมมุติ ขอโอนไป สสช.ทดสอบสอง ขอเมื่อ 15 ธ.ค. 2569 ไม่อนุมัติการโอน ตัดสินเมื่อ 20 ธ.ค. 2569 เหตุผลของ สสอ.: ยังพักอยู่ในเขตเดิม',
      'นายดี สมมุติ ขอโอนไป สสช.ทดสอบสอง ขอเมื่อ 15 ธ.ค. 2569 หน่วยถอนคำขอ สิ้นสุดเมื่อ 20 ธ.ค. 2569 เหตุผลที่ถอน: ครอบครัวยังไม่ย้าย',
      'นางมี สมมุติ ขอโอนไป สสช.ทดสอบสอง ขอเมื่อ 15 ธ.ค. 2569 ยกเลิกอัตโนมัติ สิ้นสุดเมื่อ 20 ธ.ค. 2569 สาเหตุ: คนนี้เสียชีวิต',
      'นายมา สมมุติ ขอโอนไป สสช.ทดสอบสอง ขอเมื่อ 15 ธ.ค. 2569 ยกเลิกอัตโนมัติ สิ้นสุดเมื่อ 20 ธ.ค. 2569 สาเหตุ: รายชื่อนี้ขึ้นทะเบียนผิดพลาด',
    ]);
  });

  it('open the Person while the unit reaches them, and only name them after', async () => {
    serve(() => [
      request('own-1', BUA),
      request('own-2', KHAM, { personHandle: null, ...ended('approved', 'ตกลงกันแล้ว') }),
    ]);
    renderAt(PAGE);

    const [reached] = await rows(WAITING);
    const [gone] = await rows(ENDED);
    expect(within(reached!).getByRole('link', { name: BUA })).toHaveAttribute(
      'href',
      '/person#person-of-own-1',
    );
    expect(within(gone!).queryByRole('link')).not.toBeInTheDocument();
  });

  it('are withdrawn here with a reason, which is then said with whose it was', async () => {
    let withdrawn = false;
    const calls = serve(
      () => [
        request('own-1', BUA, withdrawn ? ended('withdrawn', 'ครอบครัวยังไม่ย้าย') : {}),
        request('own-2', KHAM),
      ],
      {
        handler: (call) => {
          if (call.path !== `${LIST}/own-1/withdrawal`) return undefined;
          withdrawn = true;
          return Response.json({ decided: true });
        },
      },
    );
    renderAt(PAGE);

    await userEvent.click(await screen.findByRole('button', { name: `ถอนคำขอ… ${BUA}` }));
    const form = screen.getByRole('form', { name: `ถอนคำขอโอน: ${BUA}` });
    await userEvent.type(within(form).getByLabelText('เหตุผลที่ถอน'), 'ครอบครัวยังไม่ย้าย');
    await userEvent.click(within(form).getByRole('button', { name: 'ถอนคำขอ' }));

    const notice = (await screen.findByText(`ถอนคำขอโอนแล้ว: ${BUA}`)).closest('[role="status"]');
    await waitFor(() => expect(notice).toHaveFocus());
    expect(calls.find(({ method }) => method === 'POST')).toMatchObject({
      body: { reason: 'ครอบครัวยังไม่ย้าย' },
    });
    expect((await rows(ENDED))[0]).toHaveTextContent('หน่วยถอนคำขอ');
    expect(screen.queryByRole('button', { name: `ถอนคำขอ… ${BUA}` })).not.toBeInTheDocument();
  });

  it('say when one ended before it was withdrawn, and how to read what became of it', async () => {
    let decided = false;
    serve(() => [request('own-1', BUA, decided ? ended('rejected', 'ยังพักอยู่ในเขตเดิม') : {})], {
      handler: (call) =>
        call.method === 'POST'
          ? Response.json(
              { error: { code: 'ITEM_ALREADY_DECIDED', message: 'x' } },
              { status: 409 },
            )
          : undefined,
    });
    renderAt(PAGE);

    await userEvent.click(await screen.findByRole('button', { name: `ถอนคำขอ… ${BUA}` }));
    const form = screen.getByRole('form', { name: `ถอนคำขอโอน: ${BUA}` });
    await userEvent.type(within(form).getByLabelText('เหตุผลที่ถอน'), 'ครอบครัวยังไม่ย้าย');
    await userEvent.click(within(form).getByRole('button', { name: 'ถอนคำขอ' }));

    expect(await within(form).findByRole('group', { name: 'ยังไม่ได้ถอนคำขอ' })).toHaveTextContent(
      'คำขอนี้สิ้นสุดไปก่อนแล้ว กด “โหลดใหม่” เพื่อดูผล',
    );
    decided = true;
    await userEvent.click(screen.getByRole('button', { name: 'โหลดใหม่' }));
    expect((await rows(ENDED))[0]).toHaveTextContent('ยังพักอยู่ในเขตเดิม');
  });

  it('keep a reason being typed for one while another is withdrawn', async () => {
    let read = 0;
    let withdrawn = false;
    serve(
      () => {
        read += 1;
        // Every read gives a request another handle.
        return [
          request(`first-${read}`, BUA, withdrawn ? ended('withdrawn', 'ครอบครัวยังไม่ย้าย') : {}),
          request(`second-${read}`, KHAM),
        ];
      },
      {
        handler: (call) => {
          if (call.method !== 'POST') return undefined;
          withdrawn = true;
          return Response.json({ decided: true });
        },
      },
    );
    renderAt(PAGE);
    const typeFor = async (fullName: string, reason: string) => {
      await userEvent.click(await screen.findByRole('button', { name: `ถอนคำขอ… ${fullName}` }));
      const form = screen.getByRole('form', { name: `ถอนคำขอโอน: ${fullName}` });
      await userEvent.type(within(form).getByLabelText('เหตุผลที่ถอน'), reason);
      return form;
    };
    await typeFor(KHAM, 'กำลังพิมพ์');
    const form = await typeFor(BUA, 'ครอบครัวยังไม่ย้าย');

    await userEvent.click(within(form).getByRole('button', { name: 'ถอนคำขอ' }));
    await screen.findByText(`ถอนคำขอโอนแล้ว: ${BUA}`);

    expect(
      within(screen.getByRole('form', { name: `ถอนคำขอโอน: ${KHAM}` })).getByLabelText('เหตุผลที่ถอน'),
    ).toHaveValue('กำลังพิมพ์');
  });

  it('say where one is made when there is none', async () => {
    serve(() => []);
    renderAt(PAGE);

    expect(await screen.findByText('หน่วยนี้ยังไม่เคยขอโอน')).toBeVisible();
    expect(screen.getByText('ขอโอนได้จากหน้าบุคคล ในส่วน “หน่วยรับผิดชอบ”')).toBeVisible();
  });

  it('are read a page at a time, kept in the address', async () => {
    const calls = serve(() => [request('own-1', BUA)], { hasMore: true });
    renderAt(PAGE);

    await userEvent.click(await screen.findByRole('button', { name: 'หน้าถัดไป' }));

    expect(await screen.findByText('หน้า 2')).toBeVisible();
    expect(calls.at(-1)).toMatchObject({ path: LIST, page: '2' });
  });

  it('say plainly that they could not be read', async () => {
    serve(() => [], {
      handler: (call) => (call.path === LIST ? new Response(null, { status: 503 }) : undefined),
    });
    renderAt(PAGE);

    expect(await screen.findByText('โหลดคำขอโอนไม่สำเร็จ')).toBeVisible();
    expect(screen.queryByText('หน่วยนี้ยังไม่เคยขอโอน')).not.toBeInTheDocument();
  });
});
