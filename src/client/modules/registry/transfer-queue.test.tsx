import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';

/**
 * The Transfer requests as the office decides them (#59; Spec #4), with the API faked at the
 * fetch boundary, for presentation rules only. Synthetic Data only (ADR-0018).
 */

const DHO_ME = {
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['registry'],
  user: { userId: 'u-district', displayName: 'สมชาย สาธารณสุขอำเภอ ทดสอบ' },
  roles: [{ role: 'district_health_office_staff' }],
};

const NORTH = { code: '99010101', villageNumber: 1, name: 'บ้านทดสอบเหนือ' };
const ONE = { code: '990101', name: 'สมมติหนึ่ง' };
const UNIT_ONE = { serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง' };
const UNIT_TWO = { serviceUnitId: 'SU-SYN-02', name: 'สสช.ทดสอบสอง' };
const UNIT_THREE = { serviceUnitId: 'SU-SYN-03', name: 'รพ.สต.ทดสอบสาม' };
const OPTIONS = {
  subdistricts: [{ ...ONE, villages: [NORTH] }],
  serviceUnits: [UNIT_ONE, UNIT_TWO].map((unit) => ({
    ...unit,
    kind: 'health_promoting_hospital',
  })),
};

const BUA = 'นางบัวเรียน สมมุติ';
const KHAM = 'นายคำ สมมุติ';

const listed = (handle: string, fullName: string, over: object = {}) => ({
  handle,
  fullName,
  village: NORTH as object | null,
  subdistrict: ONE as object | null,
  currentUnit: UNIT_ONE,
  receivingUnit: UNIT_TWO,
  state: 'open',
  openedAt: '2026-12-10T03:00:00.000Z',
  waitedDays: 5 as number | null,
  decided: null as object | null,
  ...over,
});
type Listed = ReturnType<typeof listed>;

const FIRST = listed('ask-first', BUA);
const SECOND = listed('ask-second', KHAM, { waitedDays: 0, village: null, subdistrict: null });

const opened = (
  fullName: string,
  request: object = {},
  person: object = {},
  over: object = {},
) => ({
  request: {
    state: 'open',
    opened: { at: '2026-12-10T03:00:00.000Z', by: 'สมศรี ทดสอบ' },
    waitedDays: 5 as number | null,
    requestingUnit: UNIT_ONE,
    currentUnit: UNIT_ONE,
    receivingUnit: UNIT_TWO,
    reason: 'ย้ายไปอยู่กับลูก',
    resolution: null as object | null,
    ...request,
  },
  person: {
    handle: `person-of-${fullName}`,
    fullName,
    village: NORTH,
    subdistrict: ONE,
    responsibleUnit: { kind: 'unit', ...UNIT_ONE },
    vitalStatus: 'alive',
    registrationStatus: 'active',
    ...person,
  },
  cannotApprove: null as string | null,
  ...over,
});

const QUEUES = '/api/modules/registry/work-queues';
const LIST = `${QUEUES}/transfers`;

interface Call {
  method: string;
  path: string;
  query: Record<string, string>;
  body: unknown;
}
type Handler = (call: Call) => Response | undefined | Promise<Response | undefined>;

const refusal = (status: number, code: string) =>
  Response.json({ error: { code, message: 'x' } }, { status });

/** Fakes the API; a handler may answer a call first, otherwise the defaults do. */
function serve(items: () => Listed[], handler: Handler = () => undefined) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : String(input),
      'https://caremap.test',
    );
    if (url.pathname === '/api/me') return Response.json(DHO_ME);
    if (url.pathname === '/api/open-events') {
      return Response.json({ entries: [], incomplete: false });
    }
    const text = input instanceof Request ? await input.clone().text() : init?.body;
    const call = {
      method: input instanceof Request ? input.method : (init?.method ?? 'GET'),
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      body: text ? (JSON.parse(String(text)) as unknown) : undefined,
    };
    calls.push(call);
    const answered = await handler(call);
    if (answered) return answered;
    if (call.path === `${QUEUES}/counts`) {
      return Response.json({
        unassigned: { open: 3 },
        dataQuality: { open: 4, byType: [] },
        possibleDuplicates: { open: 1 },
        transfers: { open: items().length },
      });
    }
    if (call.path === LIST) {
      return Response.json({ items: items(), page: 1, pageSize: 50, hasMore: false });
    }
    if (call.path === '/api/modules/registry/registration-options') return Response.json(OPTIONS);
    if (call.path.startsWith(`${LIST}/`) && call.path.endsWith('/place')) {
      return Response.json({ page: 1, index: 0, listed: false });
    }
    return refusal(404, 'NOT_FOUND');
  });
  return calls;
}

const Address = () => {
  const { pathname, search, hash } = useLocation();
  return <output data-testid="address">{pathname + search + hash}</output>;
};
const address = () => screen.getByTestId('address').textContent;

const TAB = '/district-work?tab=transfers';

function renderAt(path = TAB) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <App />
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

const list = () => screen.findByRole('list', { name: 'คำขอที่รอตัดสิน' });

describe('the Transfer requests queue (Spec #4 stories 2, 3, 5–7, 12)', () => {
  it('lists who, where they live, from which unit to which, and how long it has waited', async () => {
    serve(() => [FIRST, SECOND]);
    renderAt();

    const rows = within(await list()).getAllByRole('listitem');

    expect(rows).toHaveLength(2);
    const first = within(rows[0]!);
    expect(first.getByRole('link', { name: BUA })).toBeVisible();
    expect(first.getByText('บ้านทดสอบเหนือ ม.1 ต.สมมติหนึ่ง')).toBeVisible();
    expect(rows[0]).toHaveTextContent('จาก รพ.สต.ทดสอบหนึ่ง ไป สสช.ทดสอบสอง');
    expect(first.getByText('รอมา 5 วัน')).toBeVisible();
    // What is missing is said, never left blank.
    expect(within(rows[1]!).getByText('ยังไม่บันทึกที่อยู่')).toBeVisible();
    expect(within(rows[1]!).getByText('เปิดวันนี้')).toBeVisible();
  });

  it('names the other list for all it holds: some of those requests nobody decided', async () => {
    serve(() => [FIRST]);
    renderAt();
    await list();

    const shown = within(screen.getByRole('group', { name: 'สถานะรายการ' }));
    expect(shown.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'เปิดอยู่',
      'สิ้นสุดแล้ว',
    ]);
  });

  it('says how many wait on its tab and on the district overview', async () => {
    serve(() => [FIRST, SECOND]);
    renderAt('/');

    const tile = await screen.findByRole('link', { name: /คำขอโอน/ });
    await waitFor(() => expect(tile).toHaveTextContent(/2\s*คำขอ/));
    await userEvent.click(tile);

    const tab = screen.getByRole('tab', { name: /คำขอโอน/ });
    expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(within(tab).getByText('2')).toBeInTheDocument();
    expect(await list()).toBeVisible();
  });

  it('says that nothing waits, and apart from it that the list could not be read', async () => {
    serve(() => []);
    renderAt();
    expect(await screen.findByText('ไม่มีคำขอโอนที่รอตัดสิน')).toBeVisible();
  });

  it('is never an empty queue when it could not be read', async () => {
    serve(
      () => [],
      (call) => (call.path === LIST ? refusal(500, 'INTERNAL') : undefined),
    );
    renderAt();

    expect(await screen.findByRole('alert')).toHaveTextContent('โหลดคำขอโอนไม่สำเร็จ');
    expect(screen.queryByText('ไม่มีคำขอโอนที่รอตัดสิน')).toBeNull();
  });

  it.each([
    ['approved', 'อนุมัติการโอน', 'ตัดสินแล้ว', 'ตัดสินเมื่อ'],
    ['rejected', 'ไม่อนุมัติการโอน', 'ตัดสินแล้ว', 'ตัดสินเมื่อ'],
    // Nobody at the office decided these, so they are not said to have been.
    ['withdrawn', 'หน่วยถอนคำขอ', 'สิ้นสุดแล้ว', 'สิ้นสุดเมื่อ'],
    ['cancelled', 'ยกเลิกอัตโนมัติ', 'สิ้นสุดแล้ว', 'สิ้นสุดเมื่อ'],
  ])(
    'shows the settled ones apart, with how each ended: %s',
    async (outcome, words, state, since) => {
      serve(() => [
        listed('ask-done', BUA, {
          state: 'resolved',
          waitedDays: null,
          decided: { outcome, at: '2026-12-15T03:00:00.000Z' },
        }),
      ]);
      renderAt(`${TAB}&state=resolved`);

      const rows = within(await screen.findByRole('list', { name: 'คำขอที่สิ้นสุดแล้ว' }));
      expect(rows.getByText(words)).toBeVisible();
      expect(rows.getByText(state)).toBeVisible();
      expect(rows.getByText(`${since} 15 ธ.ค. 2569`)).toBeVisible();
    },
  );
});

it('calls no unit missing for someone who died, whom nobody has to take up', async () => {
  serveRequests(
    opened(
      BUA,
      {
        state: 'resolved',
        waitedDays: null,
        resolution: {
          outcome: 'cancelled',
          reason: null,
          cancelledBecause: 'deceased',
          decided: { at: '2026-12-15T03:00:00.000Z', by: 'สมชาย ทดสอบ' },
        },
      },
      { responsibleUnit: { kind: 'unassigned' }, vitalStatus: 'deceased' },
    ),
  );
  renderAt(`${TAB}&state=resolved#ask-first`);

  const view = await request();

  expect(within(view).getByText('ไม่มีหน่วยรับผิดชอบ')).toBeVisible();
  expect(within(view).queryByText('ยังไม่มีหน่วยรับผิดชอบ')).toBeNull();
});

/** Fakes the queue with both requests open until one is decided; `decide` answers a decision. */
function serveRequests(view: object = opened(BUA), decide: Handler = () => undefined) {
  let left = [FIRST, SECOND];
  return serve(
    () => left,
    async (call) => {
      if (call.method === 'POST') {
        const answer = await decide(call);
        if (answer) return answer;
        left = left.slice(1);
        return Response.json({ decided: true });
      }
      if (call.path === `${LIST}/ask-first`) return Response.json(view);
      if (call.path === `${LIST}/ask-second`) return Response.json(opened(KHAM));
      return undefined;
    },
  );
}

const request = (name = BUA) => screen.findByRole('region', { name });
const reasonIn = (view: HTMLElement) => within(view).getByRole('textbox', { name: 'เหตุผล' });
const press = (view: HTMLElement, name: string) =>
  userEvent.click(within(view).getByRole('button', { name }));
const decisions = (calls: Call[]) => calls.filter((call) => call.method === 'POST');
const WHY = 'บ้านลูกอยู่ในเขตของหน่วยที่รับ';

describe('a Transfer request opened (Spec #4 stories 8, 111)', () => {
  it('shows who asked and why, both units, and the Person as they stand now, with the way to their page', async () => {
    serveRequests();
    renderAt();
    await userEvent.click(within(await list()).getByRole('link', { name: BUA }));

    const view = await request();

    expect(address()).toBe(`${TAB}#ask-first`);
    await waitFor(() => expect(within(view).getByRole('heading', { level: 2 })).toHaveFocus());
    expect(view).toHaveTextContent('รพ.สต.ทดสอบหนึ่ง ขอเมื่อ 10 ธ.ค. 2569 โดย สมศรี ทดสอบ');
    expect(within(view).getByText('ย้ายไปอยู่กับลูก')).toBeVisible();
    expect(view).toHaveTextContent('ขอโอนความรับผิดชอบ');
    expect(within(view).getByRole('region', { name: 'ข้อมูลตอนนี้' })).toHaveTextContent(
      'หน่วยที่รับผิดชอบ: รพ.สต.ทดสอบหนึ่ง',
    );
    expect(view).toHaveTextContent('จาก รพ.สต.ทดสอบหนึ่ง ไป สสช.ทดสอบสอง');
    const link = within(view).getByRole('link', { name: 'เปิดหน้าบุคคล' });
    expect(link).toHaveAttribute('href', `/person#person-of-${BUA}`);
    // Nothing is unusual about how they stand, so nothing is said to be.
    expect(view).not.toHaveTextContent('อนุมัติไม่ได้แล้ว');
  });

  it.each([
    [
      'PERSON_NOT_ACTIVE',
      { registrationStatus: 'moved_out' },
      ['สถานะของคนนี้ไม่ใช่ “อยู่ในทะเบียน”', 'ย้ายออก', 'ขอโอนใหม่ได้เมื่อกลับมาอยู่ในทะเบียน'],
    ],
    [
      'RESPONSIBLE_UNIT_CHANGED',
      { responsibleUnit: { kind: 'unit', ...UNIT_THREE } },
      ['หน่วยบริการหลักที่รับผิดชอบเปลี่ยนไปแล้ว', 'รพ.สต.ทดสอบสาม', 'ถ้ายังต้องโอน รพ.สต.ทดสอบสาม ส่งคำขอใหม่ได้'],
    ],
    // Only a request older than the rule that a death cancels it.
    [
      'PERSON_DECEASED',
      { vitalStatus: 'deceased', responsibleUnit: { kind: 'unassigned' } },
      ['คนนี้เสียชีวิตแล้ว จึงไม่มีความรับผิดชอบให้โอน'],
    ],
  ])(
    'says why it can no longer be approved and offers only the rejection: %s',
    async (cannotApprove, person, said) => {
      serveRequests(opened(BUA, {}, person, { cannotApprove }));
      renderAt(`${TAB}#ask-first`);

      const view = await request();

      const notice = within(view).getByRole('group', { name: 'คำขอนี้อนุมัติไม่ได้แล้ว' });
      for (const words of said) expect(notice).toHaveTextContent(words);
      // Told before the reader works through a request that has only one answer left.
      expect(
        notice.compareDocumentPosition(within(view).getByText('เหตุผลที่ขอ')) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(within(view).queryByRole('button', { name: 'อนุมัติการโอน' })).toBeNull();
      expect(within(view).getByRole('button', { name: 'ไม่อนุมัติ' })).toBeVisible();
    },
  );

  it.each([
    [
      'approved',
      { outcome: 'approved', reason: WHY, cancelledBecause: null },
      ['อนุมัติการโอน', `เหตุผล: ${WHY}`, 'สมชาย ทดสอบ'],
      'ตัดสินแล้ว',
    ],
    [
      'cancelled by a death',
      { outcome: 'cancelled', reason: null, cancelledBecause: 'deceased' },
      ['ยกเลิกอัตโนมัติ', 'สาเหตุ: คนนี้เสียชีวิต', '15 ธ.ค. 2569 จากการบันทึกของ สมชาย ทดสอบ'],
      'สิ้นสุดแล้ว',
    ],
    [
      'cancelled by an error',
      { outcome: 'cancelled', reason: null, cancelledBecause: 'registered_in_error' },
      ['ยกเลิกอัตโนมัติ', 'สาเหตุ: รายชื่อนี้ขึ้นทะเบียนผิดพลาด'],
      'สิ้นสุดแล้ว',
    ],
  ])(
    'keeps how it ended to read, and offers nothing to decide: %s',
    async (_, ended, said, state) => {
      const resolution = {
        ...ended,
        decided: { at: '2026-12-15T03:00:00.000Z', by: 'สมชาย ทดสอบ' },
      };
      serveRequests(opened(BUA, { state: 'resolved', waitedDays: null, resolution }));
      renderAt(`${TAB}&state=resolved#ask-first`);

      const view = await request();

      const outcome = within(view).getByRole('group', { name: 'ผลของคำขอ' });
      for (const words of said) expect(outcome).toHaveTextContent(words);
      expect(within(view).getByText(state)).toBeVisible();
      expect(within(view).queryByRole('textbox')).toBeNull();
      expect(within(view).queryByRole('button', { name: /อนุมัติ/ })).toBeNull();
    },
  );
});

describe('deciding a Transfer request (Spec #4 stories 9, 10, 17, 18, 112, 113)', () => {
  it.each([
    ['อนุมัติการโอน', 'approval', `อนุมัติการโอนแล้ว: ${BUA} ไป สสช.ทดสอบสอง`],
    ['ไม่อนุมัติ', 'rejection', `ไม่อนุมัติคำขอโอนแล้ว: ${BUA}`],
  ])('%s: saves the reason, says so, and opens the next request', async (button, path, said) => {
    const calls = serveRequests();
    renderAt(`${TAB}#ask-first`);
    const view = await request();
    // What each answer does is said before it is pressed, each with its own button.
    expect(within(view).getByRole('button', { name: 'อนุมัติการโอน' })).toHaveAccessibleDescription(
      'อนุมัติ: สสช.ทดสอบสอง จะเป็นหน่วยบริการหลักที่รับผิดชอบทันที และ รพ.สต.ทดสอบหนึ่ง จะเปิดหน้าบุคคลนี้ไม่ได้อีก',
    );
    expect(within(view).getByRole('button', { name: 'ไม่อนุมัติ' })).toHaveAccessibleDescription(
      'ไม่อนุมัติ: หน่วยที่รับผิดชอบยังเป็น รพ.สต.ทดสอบหนึ่ง',
    );

    await userEvent.type(reasonIn(view), `  ${WHY} `);
    await press(view, button);

    const next = await request(KHAM);
    expect(decisions(calls)).toMatchObject([
      { path: `${LIST}/ask-first/${path}`, body: { reason: WHY } },
    ]);
    await waitFor(() => expect(screen.getByText(said).closest('p')).toHaveFocus());
    expect(address()).toBe(`${TAB}#ask-second`);
    expect(reasonIn(next)).toHaveValue('');
  });

  it.each(['อนุมัติการโอน', 'ไม่อนุมัติ'])(
    'sends nothing without a reason, and goes to where it is missing: %s',
    async (button) => {
      const calls = serveRequests();
      renderAt(`${TAB}#ask-first`);
      const view = await request();

      await press(view, button);

      expect(reasonIn(view)).toHaveFocus();
      expect(reasonIn(view)).toHaveAccessibleDescription('ระบุเหตุผลของการตัดสิน');
      expect(decisions(calls)).toEqual([]);
    },
  );

  it('says plainly that nothing was saved, and keeps the reason', async () => {
    serveRequests(opened(BUA), () => refusal(503, 'AUDIT_UNAVAILABLE'));
    renderAt(`${TAB}#ask-first`);
    const view = await request();
    await userEvent.type(reasonIn(view), WHY);
    await press(view, 'อนุมัติการโอน');

    const message = await within(view).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    await waitFor(() => expect(message).toHaveFocus());
    expect(reasonIn(view)).toHaveValue(WHY);
    expect(address()).toBe(`${TAB}#ask-first`);
  });

  it('shows how a colleague decided it first, with the way on to the next', async () => {
    let now = opened(BUA);
    serve(
      () => [SECOND],
      (call) => {
        if (call.method === 'POST') {
          now = opened(BUA, {
            state: 'resolved',
            waitedDays: null,
            resolution: {
              outcome: 'rejected',
              reason: 'ยังพักอยู่ในเขตเดิม',
              cancelledBecause: null,
              decided: { at: '2026-12-15T03:00:00.000Z', by: 'สมหญิง ทดสอบ' },
            },
          });
          return refusal(409, 'ITEM_ALREADY_DECIDED');
        }
        if (call.path === `${LIST}/ask-first`) return Response.json(now);
        if (call.path === `${LIST}/ask-second`) return Response.json(opened(KHAM));
        return undefined;
      },
    );
    renderAt(`${TAB}#ask-first`);
    const view = await request();
    await userEvent.type(reasonIn(view), WHY);
    await press(view, 'อนุมัติการโอน');

    const outcome = await within(view).findByRole('group', { name: 'ผลของคำขอ' });
    expect(view).toHaveTextContent('คำขอนี้สิ้นสุดไปก่อนแล้ว');
    expect(outcome).toHaveTextContent('15 ธ.ค. 2569 โดย สมหญิง ทดสอบ');
    await userEvent.click(within(view).getByRole('button', { name: 'ไปรายการถัดไป' }));
    expect(await request(KHAM)).toBeVisible();
  });

  it('shows how the Person stands now when that is what stopped the approval, the reason kept', async () => {
    let now = opened(BUA);
    serve(
      () => [FIRST],
      (call) => {
        if (call.method === 'POST') {
          now = opened(
            BUA,
            {},
            { registrationStatus: 'moved_out' },
            { cannotApprove: 'PERSON_NOT_ACTIVE' },
          );
          return refusal(409, 'PERSON_NOT_ACTIVE');
        }
        return call.path === `${LIST}/ask-first` ? Response.json(now) : undefined;
      },
    );
    renderAt(`${TAB}#ask-first`);
    const view = await request();
    await userEvent.type(reasonIn(view), WHY);
    await press(view, 'อนุมัติการโอน');

    expect(await within(view).findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toBeVisible();
    await waitFor(() => expect(view).toHaveTextContent('อนุมัติไม่ได้แล้ว'));
    expect(within(view).queryByRole('button', { name: 'อนุมัติการโอน' })).toBeNull();
    expect(reasonIn(view)).toHaveValue(WHY);
  });
});
