import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';

/**
 * The Data Quality Review queue and its resolution view (#55; Spec #4), with the API faked
 * at the fetch boundary, for presentation rules only. Synthetic Data only (ADR-0018).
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
const TWO = { code: '990102', name: 'สมมติสอง' };
const OPTIONS = {
  subdistricts: [
    { ...ONE, villages: [NORTH, { code: '99010102', villageNumber: 2, name: 'บ้านทดสอบใต้' }] },
    { ...TWO, villages: [{ code: '99010201', villageNumber: 1, name: 'บ้านทดลอง' }] },
  ],
  serviceUnits: [
    { serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง', kind: 'health_promoting_hospital' },
  ],
};

const TYPE = { ownerModuleId: 'registry', itemType: 'village_location_mismatch' };
const BY = 'สมศรี ทดสอบ';

const listed = (handle: string, firstPerson: string | null, over: object = {}) => ({
  handle,
  ...TYPE,
  subject: {
    kind: 'dwelling',
    houseNumber: '12/1',
    village: NORTH,
    subdistrict: ONE,
    firstPerson,
    othersCount: 0,
  },
  state: 'open',
  openedAt: '2026-12-10T03:00:00.000Z',
  waitedDays: 5,
  decided: null as object | null,
  ...over,
});
type Listed = ReturnType<typeof listed>;

const FIRST = listed('item-first', 'นางบัวเรียน สมมุติ', {
  subject: { ...listed('', '').subject, firstPerson: 'นางบัวเรียน สมมุติ', othersCount: 2 },
});
const SECOND = listed('item-second', 'นายทดสอบ สมมุติ', { waitedDays: 0 });
const EMPTY_HOUSE = listed('item-empty', null);

const QUEUES = '/api/modules/registry/work-queues';
const LIST = `${QUEUES}/data-quality`;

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
      const open = items().length;
      return Response.json({
        unassigned: { open: 3 },
        dataQuality: { open, byType: [{ ...TYPE, open }] },
        possibleDuplicates: { open: 0 },
        transfers: { open: 0 },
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

const TAB = '/district-work?tab=data-quality';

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

const list = () => screen.findByRole('list', { name: 'รายการที่รอตัดสิน' });
const asked = (calls: Call[]) => calls.filter((call) => call.path === LIST).at(-1)?.query;

describe('the Data Quality Review queue (Spec #4 stories 2, 5–7)', () => {
  it('lists who and where each item is about, what it asks, its state and how long it has waited', async () => {
    serve(() => [FIRST, SECOND, EMPTY_HOUSE]);
    renderAt();

    const rows = within(await list()).getAllByRole('listitem');

    expect(rows).toHaveLength(3);
    const first = within(rows[0]!);
    expect(first.getByRole('link', { name: 'นางบัวเรียน สมมุติ และอีก 2 คน' })).toBeVisible();
    expect(first.getByText('12/1 บ้านทดสอบเหนือ ม.1 ต.สมมติหนึ่ง')).toBeVisible();
    expect(first.getByText('พิกัดไม่ตรงกับตำบลของหมู่บ้าน')).toBeVisible();
    expect(first.getByText('เปิดอยู่')).toBeVisible();
    expect(first.getByText('รอมา 5 วัน')).toBeVisible();
    expect(first.getByText(/10 ธ\.ค\. 2569/)).toBeVisible();
    expect(within(rows[1]!).getByText('เปิดวันนี้')).toBeVisible();
    // A house nobody lives in any more still waits for its decision.
    expect(within(rows[2]!).getByRole('link', { name: 'บ้านที่ไม่มีคนในทะเบียนอยู่แล้ว' })).toBeVisible();
  });

  it('says how many are open on its tab, and how many of each type to filter by', async () => {
    serve(() => [FIRST, SECOND]);
    renderAt();
    await list();

    const tab = screen.getByRole('tab', { name: /ทบทวนคุณภาพข้อมูล/ });
    expect(within(tab).getByText('2')).toBeInTheDocument();
    const types = within(screen.getByRole('combobox', { name: 'ประเภท' })).getAllByRole('option');
    expect(types.map((option) => option.textContent)).toEqual([
      'ทุกประเภท',
      'พิกัดไม่ตรงกับตำบลของหมู่บ้าน (2)',
    ]);
  });

  it('filters and sorts on the server, and keeps what was chosen in the address', async () => {
    const calls = serve(() => [FIRST]);
    renderAt();
    await list();
    const choose = async (name: string, option: string) =>
      userEvent.selectOptions(await screen.findByRole('combobox', { name }), option);

    await choose('ตำบล', 'สมมติหนึ่ง');
    await choose('หมู่บ้าน', 'ม.2 บ้านทดสอบใต้');
    await choose('หน่วย', 'ยังไม่มีหน่วยรับผิดชอบ');
    await choose('เรียง', 'เปิดล่าสุดก่อน');

    const chosen = {
      subdistrict: '990101',
      village: '99010102',
      unit: 'unassigned',
      sort: 'newest',
    };
    await waitFor(() => expect(asked(calls)).toEqual({ page: '1', state: 'open', ...chosen }));
    const kept = new URLSearchParams(address()!.split('?')[1]);
    expect(Object.fromEntries(kept)).toEqual({ tab: 'data-quality', ...chosen });

    // Another subdistrict has no such village.
    await choose('ตำบล', 'สมมติสอง');
    await waitFor(() => expect(asked(calls)).not.toHaveProperty('village'));
    expect(asked(calls)).toMatchObject({ subdistrict: '990102' });

    await userEvent.click(screen.getByRole('button', { name: 'ล้างตัวกรอง' }));
    // The button leaves with the filters; the keyboard stays at the top of them.
    expect(screen.getByRole('button', { name: 'เปิดอยู่' })).toHaveFocus();
    await waitFor(() => expect(asked(calls)).not.toHaveProperty('subdistrict'));
    expect(asked(calls)).not.toHaveProperty('unit');
  });

  it('opens with what the address holds, and ignores what it cannot mean', async () => {
    const calls = serve(() => [FIRST]);
    renderAt(`${TAB}&subdistrict=990101&sort=sideways`);
    await list();

    expect(asked(calls)).toEqual({ page: '1', state: 'open', subdistrict: '990101' });
  });

  it('shows the decided items apart, which no longer wait', async () => {
    const calls = serve(() => [
      listed('item-done', 'นางตัดสินแล้ว สมมุติ', {
        state: 'resolved',
        waitedDays: null,
        decided: { outcome: 'corrected', at: '2026-12-15T03:00:00.000Z' },
      }),
    ]);
    renderAt();
    await list();

    await userEvent.click(screen.getByRole('button', { name: 'ตัดสินแล้ว' }));

    const rows = within(await screen.findByRole('list', { name: 'รายการที่ตัดสินแล้ว' }));
    expect(asked(calls)).toEqual({ page: '1', state: 'resolved' });
    expect(rows.getByText('ตัดสินแล้ว')).toBeVisible();
    expect(rows.getByText('แก้ไขข้อมูลบ้าน')).toBeVisible();
    expect(rows.getByText('ตัดสินเมื่อ 15 ธ.ค. 2569')).toBeVisible();
    expect(rows.queryByText(/รอมา|เปิดวันนี้/)).toBeNull();
    expect(screen.getByRole('button', { name: 'ตัดสินแล้ว' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('never shows the rows of one choice under another while it reads', async () => {
    let answer: (response: Response) => void = () => undefined;
    serve(
      () => [FIRST],
      (call) =>
        call.path === LIST && call.query.state === 'resolved'
          ? new Promise<Response>((resolve) => {
              answer = resolve;
            })
          : undefined,
    );
    renderAt();
    await list();

    await userEvent.click(screen.getByRole('button', { name: 'ตัดสินแล้ว' }));
    expect(screen.queryByRole('link', { name: /นางบัวเรียน/ })).toBeNull();

    answer(Response.json({ items: [], page: 1, pageSize: 50, hasMore: false }));
    expect(await screen.findByText('ยังไม่มีรายการที่ตัดสินแล้ว')).toBeVisible();
  });

  it('tells an empty queue from one a filter emptied', async () => {
    serve(() => []);
    renderAt();
    expect(await screen.findByText('ไม่มีรายการที่รอตัดสิน')).toBeVisible();

    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'ตำบล' }), 'สมมติหนึ่ง');

    expect(await screen.findByText('ไม่มีรายการที่ตรงกับตัวกรอง')).toBeVisible();
    expect(screen.queryByText('ไม่มีรายการที่รอตัดสิน')).toBeNull();
  });

  it('announces how many a choice lists', async () => {
    const calls = serve(() => [FIRST, SECOND]);
    renderAt();
    await list();
    expect(screen.getByText('แสดง 2 รายการ')).toHaveAttribute('role', 'status');
    expect(asked(calls)).toBeDefined();
  });

  it('never says a filter matches nothing on a page past the last', async () => {
    serve(() => []);
    renderAt(`${TAB}&subdistrict=990101&page=2`);

    expect(await screen.findByText('หน้านี้ไม่มีรายการแล้ว')).toBeVisible();
    expect(screen.queryByText('ไม่มีรายการที่ตรงกับตัวกรอง')).toBeNull();
  });

  it('says so when the list could not be read, and never as an empty queue', async () => {
    serve(
      () => [],
      (call) => (call.path === LIST ? refusal(500, 'INTERNAL') : undefined),
    );
    renderAt();

    expect(await screen.findByRole('alert')).toHaveTextContent('โหลดรายการทบทวนไม่สำเร็จ');
    expect(screen.queryByText('ไม่มีรายการที่รอตัดสิน')).toBeNull();
  });
});

const RECORDED = { at: '2026-12-09T03:00:00.000Z', by: BY };
const SIDE = {
  address: {
    houseNumber: '12/1',
    village: NORTH,
    subdistrict: ONE,
    source: 'registration',
    recorded: RECORDED,
    sourceRecord: null,
  },
  location: {
    state: 'unverified',
    accuracyMeters: null,
    position: { latitude: 0.15, longitude: 0.05 },
    locatedIn: TWO,
    source: 'dwelling_correction',
    recorded: { at: '2026-12-10T03:00:00.000Z', by: 'สมชาย ทดสอบ' },
    sourceRecord: null,
  },
  conflicts: true,
};
const RESIDENT = {
  handle: 'person-bualian',
  fullName: 'นางบัวเรียน สมมุติ',
  age: { years: 80, basis: 'date' },
  responsibleUnit: { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง' },
  registrationStatus: 'active',
  vitalStatus: 'alive',
};

const OPEN_VIEW = {
  item: {
    ...TYPE,
    origin: 'automatic_check',
    state: 'open',
    opened: { at: '2026-12-10T03:00:00.000Z', by: BY },
    waitedDays: 5,
    resolution: null as object | null,
  },
  version: 2,
  subject: { kind: 'dwelling', handle: 'house-1' },
  conflict: {
    kind: 'village_location',
    raised: SIDE,
    current: SIDE,
    changedSinceRaised: false,
  } as object | null,
  people: [RESIDENT],
};
const DECIDED_VIEW = {
  ...OPEN_VIEW,
  item: {
    ...OPEN_VIEW.item,
    state: 'resolved',
    waitedDays: null,
    resolution: {
      outcome: 'confirmed',
      reason: 'ลงพื้นที่แล้ว บ้านอยู่ติดเขตตำบล',
      decided: { at: '2026-12-15T03:00:00.000Z', by: 'สมหญิง ทดสอบ' },
      operation: null,
    },
  },
};
/** The second item is about somebody else, so the screen tells them apart. */
const SECOND_VIEW = {
  ...OPEN_VIEW,
  subject: { kind: 'dwelling', handle: 'house-2' },
  people: [{ ...RESIDENT, handle: 'person-second', fullName: 'นายทดสอบ สมมุติ' }],
};

const DWELLING = {
  houseNumber: '12/1',
  village: NORTH,
  subdistrict: ONE,
  location: { state: 'unverified', accuracyMeters: null },
  residents: ['นางบัวเรียน สมมุติ'],
  othersCount: 0,
  residentsSeen: 'seen-1',
};
const HOUSES = '/api/modules/registry/dwellings';

/** Fakes the queue with both items open until one is decided; `decide` answers a decision. */
function serveItems(decide: Handler = () => undefined, views: Record<string, object> = {}) {
  let left = [FIRST, SECOND];
  const decided = () => {
    left = left.slice(1);
    return undefined;
  };
  const calls = serve(
    () => left,
    async (call) => {
      if (call.method === 'POST') {
        const answer = await decide(call);
        if (answer) return answer;
        decided();
        return Response.json({ decided: true });
      }
      const view = { 'item-first': OPEN_VIEW, 'item-second': SECOND_VIEW, ...views }[
        call.path.replace(`${LIST}/`, '')
      ];
      if (view) return Response.json(view);
      if (call.path.startsWith(`${HOUSES}/`)) return Response.json({ dwelling: DWELLING });
      return undefined;
    },
  );
  return calls;
}

const review = (name: string) => screen.findByRole('region', { name });
const REASON = 'ลงพื้นที่แล้ว บ้านอยู่ติดเขตตำบล';

describe("an item's resolution view (Spec #4 stories 8, 41, 51)", () => {
  it('opens from its row, by a handle the browser never sends, with the two values that disagree side by side and where each came from', async () => {
    serveItems();
    renderAt(`${TAB}&subdistrict=990101`);

    await userEvent.click(
      within(await list()).getByRole('link', { name: 'นางบัวเรียน สมมุติ และอีก 2 คน' }),
    );

    const view = await review('นางบัวเรียน สมมุติ');
    expect(address()).toBe(`${TAB}&subdistrict=990101#item-first`);
    expect(
      within(view).getByText('ระบบตรวจพบเมื่อ 10 ธ.ค. 2569 จากข้อมูลที่ สมศรี ทดสอบ บันทึก'),
    ).toBeVisible();
    const recorded = within(view).getByRole('group', { name: 'ที่อยู่ที่บันทึก' });
    expect(recorded).toHaveTextContent('ต.สมมติหนึ่ง');
    expect(recorded).toHaveTextContent('12/1 บ้านทดสอบเหนือ ม.1');
    expect(recorded).toHaveTextContent('ตอนลงทะเบียน · 9 ธ.ค. 2569 โดย สมศรี ทดสอบ');
    const located = within(view).getByRole('group', { name: 'ตำบลที่พิกัดอยู่' });
    expect(located).toHaveTextContent('ต.สมมติสอง');
    expect(located).toHaveTextContent('0.15000, 0.05000');
    expect(located).toHaveTextContent('พิกัดยังไม่ยืนยัน');
    expect(located).toHaveTextContent('จากการแก้ไขข้อมูลบ้าน · 10 ธ.ค. 2569 โดย สมชาย ทดสอบ');
    // Neither is said to be right; the address is only the one in force.
    expect(view).toHaveTextContent('ระบบยังใช้หมู่บ้านตามที่อยู่');
    expect(view).not.toHaveTextContent(/ถูกต้อง|แนะนำ/);
  });

  it('shows who lives there as they stand now, each opening their page with a way back to the item', async () => {
    serveItems(undefined, {
      'item-first': {
        ...OPEN_VIEW,
        people: [
          RESIDENT,
          {
            ...RESIDENT,
            handle: 'person-b',
            fullName: 'นายคำ สมมุติ',
            responsibleUnit: { kind: 'unassigned' },
            vitalStatus: 'deceased',
          },
        ],
      },
    });
    renderAt(`${TAB}#item-first`);

    const view = await review('นางบัวเรียน สมมุติ และอีก 1 คน');
    const people = within(within(view).getByRole('list', { name: 'คนที่อยู่บ้านหลังนี้ 2 คน' }));
    const [first, second] = people.getAllByRole('listitem');
    expect(first).toHaveTextContent('80 ปี');
    expect(first).toHaveTextContent('รพ.สต.ทดสอบหนึ่ง');
    expect(first).toHaveTextContent('มีชีวิต');
    expect(second).toHaveTextContent('ยังไม่มีหน่วยรับผิดชอบ');
    expect(second).toHaveTextContent('เสียชีวิต');

    expect(within(first!).getByRole('link', { name: 'นางบัวเรียน สมมุติ' })).toHaveAttribute(
      'href',
      '/person#person-bualian',
    );
  });

  it.each([
    ['in no subdistrict it knows', { ...SIDE.location, locatedIn: null }, 'อยู่นอกเขตทุกตำบลที่ระบบรู้จัก'],
    [
      'in one it cannot name',
      { ...SIDE.location, locatedIn: { code: '990109', name: null } },
      'ตำบลรหัส 990109',
    ],
  ])('says when a location falls %s', async (_where, location, said) => {
    const side = { ...SIDE, location };
    serveItems(undefined, {
      'item-first': {
        ...OPEN_VIEW,
        conflict: {
          kind: 'village_location',
          raised: side,
          current: side,
          changedSinceRaised: false,
        },
      },
    });
    renderAt(`${TAB}#item-first`);

    expect(await screen.findByRole('group', { name: 'ตำบลที่พิกัดอยู่' })).toHaveTextContent(said);
  });

  it('says when the values agree now because the house was corrected since, and what they were (#138)', async () => {
    serveItems(undefined, {
      'item-first': {
        ...OPEN_VIEW,
        conflict: {
          kind: 'village_location',
          raised: SIDE,
          current: { ...SIDE, address: { ...SIDE.address, subdistrict: TWO }, conflicts: false },
          changedSinceRaised: true,
        },
      },
    });
    renderAt(`${TAB}#item-first`);

    const view = await review('นางบัวเรียน สมมุติ');
    expect(view).toHaveTextContent('ตอนนี้ตรงกันแล้ว');
    // What it was raised on is kept whole, each value with where it came from (story 11).
    const raised = within(view).getByRole('group', { name: 'ตอนที่พบ' });
    expect(raised).toHaveTextContent(
      'ที่อยู่ 12/1 บ้านทดสอบเหนือ ม.1 ต.สมมติหนึ่ง (ตอนลงทะเบียน · 9 ธ.ค. 2569 โดย สมศรี ทดสอบ)',
    );
    expect(raised).toHaveTextContent(
      'พิกัดอยู่ใน ต.สมมติสอง 0.15000, 0.05000 (จากการแก้ไขข้อมูลบ้าน · 10 ธ.ค. 2569 โดย สมชาย ทดสอบ)',
    );
    // Still the office's to close: the system never resolves an item itself.
    expect(within(view).getByRole('button', { name: 'ยืนยันตามเดิม' })).toBeVisible();
  });

  it('never says the values agree when there is no location left to compare', async () => {
    serveItems(undefined, {
      'item-first': {
        ...OPEN_VIEW,
        conflict: {
          kind: 'village_location',
          raised: SIDE,
          current: {
            ...SIDE,
            location: { ...SIDE.location, state: 'none', position: null, locatedIn: null },
            conflicts: false,
          },
          changedSinceRaised: true,
        },
      },
    });
    renderAt(`${TAB}#item-first`);

    const view = await review('นางบัวเรียน สมมุติ');
    expect(view).toHaveTextContent('ตอนนี้ไม่มีพิกัดให้เทียบ');
    expect(view).not.toHaveTextContent('ตรงกันแล้ว');
    // Said once, in the data-quality language.
    expect(within(view).getAllByText('ไม่มีพิกัด')).toHaveLength(1);
  });

  it('says where a location outside every subdistrict was, in words that read', async () => {
    const outside = { ...SIDE, location: { ...SIDE.location, locatedIn: null } };
    serveItems(undefined, {
      'item-first': {
        ...OPEN_VIEW,
        conflict: {
          kind: 'village_location',
          raised: outside,
          current: { ...SIDE, conflicts: false },
          changedSinceRaised: true,
        },
      },
    });
    renderAt(`${TAB}#item-first`);

    expect(await review('นางบัวเรียน สมมุติ')).toHaveTextContent(
      'พิกัดอยู่นอกเขตทุกตำบลที่ระบบรู้จัก 0.15000, 0.05000',
    );
  });

  it("says whose evidence it cannot show for another Module's item, and offers no correction of it", async () => {
    serveItems(undefined, {
      'item-first': {
        ...OPEN_VIEW,
        item: {
          ...OPEN_VIEW.item,
          ownerModuleId: 'reporter',
          itemType: 'reading_conflict',
          origin: 'unit_report',
        },
        conflict: { kind: 'owned_elsewhere', sourceRecords: [] },
      },
    });
    renderAt(`${TAB}#item-first`);

    const view = await review('นางบัวเรียน สมมุติ');
    expect(view).toHaveTextContent('หน้านี้ยังแสดงหลักฐานของรายการประเภทนี้ไม่ได้');
    expect(view).toHaveTextContent('หน่วยแจ้งเมื่อ 10 ธ.ค. 2569 โดย สมศรี ทดสอบ');
    expect(within(view).queryByRole('button', { name: 'แก้ไขข้อมูลบ้าน' })).toBeNull();
    expect(within(view).getByRole('button', { name: 'ยืนยันตามเดิม' })).toBeVisible();
  });

  it.each([
    ['migration', 'พบตอนย้ายข้อมูลเข้าระบบ 10 ธ.ค. 2569 โดย สมศรี ทดสอบ'],
    ['import_batch', 'พบตอนนำเข้าข้อมูลจากไฟล์ 10 ธ.ค. 2569 โดย สมศรี ทดสอบ'],
    ['registration', 'แจ้งตอนลงทะเบียน 10 ธ.ค. 2569 โดย สมศรี ทดสอบ'],
  ])('says where an item came from: %s (story 41)', async (origin, said) => {
    serveItems(undefined, {
      'item-first': { ...OPEN_VIEW, item: { ...OPEN_VIEW.item, origin } },
    });
    renderAt(`${TAB}#item-first`);
    expect(await review('นางบัวเรียน สมมุติ')).toHaveTextContent(said);
  });

  it('keeps a decided item to read: its outcome, why, who and when, with nothing left to decide', async () => {
    serveItems(undefined, { 'item-first': DECIDED_VIEW });
    renderAt(`${TAB}&state=resolved#item-first`);

    const view = await review('นางบัวเรียน สมมุติ');
    const decision = within(view).getByRole('group', { name: 'ผลการตัดสิน' });
    expect(decision).toHaveTextContent('ยืนยันตามเดิม');
    expect(decision).toHaveTextContent(`เหตุผล: ${REASON}`);
    expect(decision).toHaveTextContent('15 ธ.ค. 2569 โดย สมหญิง ทดสอบ');
    expect(within(view).queryByRole('button', { name: 'ยืนยันตามเดิม' })).toBeNull();
    expect(within(view).queryByRole('textbox')).toBeNull();
  });

  it('closes back to the list, with the keyboard on the row it came from', async () => {
    serveItems();
    renderAt();
    const name = 'นายทดสอบ สมมุติ';
    await userEvent.click(within(await list()).getByRole('link', { name }));
    const heading = await screen.findByRole('heading', { name });
    await waitFor(() => expect(heading).toHaveFocus());

    await userEvent.click(screen.getByRole('link', { name: 'กลับไปที่รายการ' }));

    expect(address()).toBe(TAB);
    expect(screen.queryByRole('region', { name })).toBeNull();
    const queue = await list();
    await waitFor(() => expect(within(queue).getByRole('link', { name })).toHaveFocus());
  });

  it('says so when the item cannot be opened, with the way back', async () => {
    serve(
      () => [FIRST],
      (call) => (call.path.startsWith(`${LIST}/`) ? refusal(404, 'ITEM_NOT_FOUND') : undefined),
    );
    renderAt(`${TAB}#item-of-another-session`);

    expect(await screen.findByText('เปิดรายการนี้ไม่ได้')).toBeVisible();
    expect(screen.getByRole('link', { name: 'กลับไปที่รายการ' })).toHaveAttribute('href', TAB);
  });
});

const reasonOf = (view: HTMLElement) => within(view).getByRole('textbox', { name: 'เหตุผล' });
const press = (view: HTMLElement, name: string) =>
  userEvent.click(within(view).getByRole('button', { name }));

/**
 * A queue as the server keeps it: every read of the list seals every item's handle anew,
 * so nothing but the server can say which row an earlier handle stands for.
 */
function serveQueue(names: string[], size = 50) {
  let open = [...names];
  let reads = 0;
  const nameIn = (path: string) =>
    decodeURIComponent(path.replace(`${LIST}/`, '').split('/')[0]!).split('~')[0]!;
  return serve(
    () => open.map((name) => listed(name, name)),
    (call) => {
      if (call.path === LIST) {
        reads += 1;
        const from = (Number(call.query.page) - 1) * size;
        return Response.json({
          items: open.slice(from, from + size).map((name) => listed(`${name}~${reads}`, name)),
          page: Number(call.query.page),
          pageSize: size,
          hasMore: open.length > from + size,
        });
      }
      if (!call.path.startsWith(`${LIST}/`)) return undefined;
      const name = nameIn(call.path);
      if (call.path.endsWith('/place')) {
        const before = open.filter((other) => names.indexOf(other) < names.indexOf(name)).length;
        return Response.json({
          page: Math.floor(before / size) + 1,
          index: before % size,
          listed: open.includes(name),
        });
      }
      if (call.method === 'POST') {
        open = open.filter((other) => other !== name);
        return Response.json({ decided: true });
      }
      return Response.json({ ...OPEN_VIEW, people: [{ ...RESIDENT, fullName: name }] });
    },
  );
}

describe('the next item is the one that followed, whatever was read again (Spec #4 story 9)', () => {
  const decide = async (name: string) => {
    const view = await review(name);
    await userEvent.type(reasonOf(view), REASON);
    await press(view, 'ยืนยันตามเดิม');
  };

  it('marks the open row and goes on from it after a reload or a way back', async () => {
    serveQueue(['ก สมมุติ', 'ข สมมุติ', 'ค สมมุติ']);
    renderAt(`${TAB}#${encodeURIComponent('ข สมมุติ')}~0`);

    await review('ข สมมุติ');
    await waitFor(async () =>
      expect(within(await list()).getByRole('link', { name: 'ข สมมุติ' })).toHaveAttribute(
        'aria-current',
        'true',
      ),
    );
    await decide('ข สมมุติ');

    expect(await review('ค สมมุติ')).toBeVisible();
  });

  it('goes on to the next page, and from the last item back to the first still open', async () => {
    serveQueue(['ก สมมุติ', 'ข สมมุติ', 'ค สมมุติ'], 2);
    renderAt(`${TAB}&page=2`);
    await userEvent.click(within(await list()).getByRole('link', { name: 'ค สมมุติ' }));

    await decide('ค สมมุติ');

    expect(await review('ก สมมุติ')).toBeVisible();
    expect(address()).not.toContain('page=');
    expect(within(await list()).getAllByRole('listitem')).toHaveLength(2);
  });

  it('keeps the reason typed for an item while another is looked at', async () => {
    serveQueue(['ก สมมุติ', 'ข สมมุติ']);
    renderAt();
    await userEvent.click(within(await list()).getByRole('link', { name: 'ก สมมุติ' }));
    await userEvent.type(reasonOf(await review('ก สมมุติ')), 'ครึ่งทาง');

    await userEvent.click(within(await list()).getByRole('link', { name: 'ข สมมุติ' }));
    expect(reasonOf(await review('ข สมมุติ'))).toHaveValue('');
    await userEvent.click(within(await list()).getByRole('link', { name: 'ก สมมุติ' }));

    expect(reasonOf(await review('ก สมมุติ'))).toHaveValue('ครึ่งทาง');
  });
});

describe('deciding one item after another (Spec #4 stories 9–16, 43; journey 1)', () => {
  it('confirms a record as it stands with the reason, says so, and opens the next item at once', async () => {
    const calls = serveItems();
    renderAt(`${TAB}&subdistrict=990101`);
    await userEvent.click(within(await list()).getAllByRole('link')[0]!);

    const first = await review('นางบัวเรียน สมมุติ');
    await userEvent.type(reasonOf(first), REASON);
    await press(first, 'ยืนยันตามเดิม');

    const next = await review('นายทดสอบ สมมุติ');
    expect(calls.filter((call) => call.method === 'POST')).toMatchObject([
      { path: `${LIST}/item-first/confirmation`, body: { reason: REASON, version: 2 } },
    ]);
    expect(address()).toBe(`${TAB}&subdistrict=990101#item-second`);
    await waitFor(() =>
      expect(screen.getByText('ยืนยันตามเดิมแล้ว: นางบัวเรียน สมมุติ').closest('p')).toHaveFocus(),
    );
    // The reason for one record is never carried to another.
    expect(reasonOf(next)).toHaveValue('');
    expect(within(await list()).getAllByRole('listitem')).toHaveLength(1);
  });

  it('goes back to the list, said to be empty, after the last one', async () => {
    let open = true;
    serve(
      () => (open ? [FIRST] : []),
      (call) => {
        if (call.method === 'POST') {
          open = false;
          return Response.json({ decided: true });
        }
        return call.path === `${LIST}/item-first` ? Response.json(OPEN_VIEW) : undefined;
      },
    );
    renderAt(`${TAB}#item-first`);

    const view = await review('นางบัวเรียน สมมุติ');
    await userEvent.type(reasonOf(view), REASON);
    await press(view, 'ยืนยันตามเดิม');

    expect(await screen.findByText('ไม่มีรายการที่รอตัดสิน')).toBeVisible();
    // The notice takes the focus in an effect, which may run after the list is drawn.
    await waitFor(() =>
      expect(screen.getByText('ยืนยันตามเดิมแล้ว: นางบัวเรียน สมมุติ').closest('p')).toHaveFocus(),
    );
    // So does the address, which a busy machine shows a moment later.
    await waitFor(() => expect(address()).toBe(TAB));
  });

  it.each([['nothing'], ['only spaces']])(
    'asks for the reason before sending anything, when given %s',
    async (given) => {
      const calls = serveItems();
      renderAt(`${TAB}#item-first`);
      const view = await review('นางบัวเรียน สมมุติ');
      if (given === 'only spaces') await userEvent.type(reasonOf(view), '   ');

      await press(view, 'ยืนยันตามเดิม');

      expect(reasonOf(view)).toHaveFocus();
      expect(reasonOf(view)).toHaveAccessibleDescription('ระบุเหตุผลของการตัดสิน');
      expect(calls.filter((call) => call.method === 'POST')).toEqual([]);
    },
  );

  it('corrects the house for everyone living there, and the same save decides the item', async () => {
    const calls = serveItems();
    renderAt(`${TAB}#item-first`);
    const view = await review('นางบัวเรียน สมมุติ');
    await userEvent.type(reasonOf(view), REASON);

    await press(view, 'แก้ไขข้อมูลบ้าน');
    expect(
      await within(view).findByText('คนที่อยู่บ้านหลังนี้ 1 คน', { selector: 'form *' }),
    ).toBeVisible();
    // What was typed before choosing to correct is kept.
    expect(reasonOf(view)).toHaveValue(REASON);
    await userEvent.selectOptions(within(view).getByRole('combobox', { name: 'ตำบล' }), 'สมมติสอง');
    await userEvent.selectOptions(
      within(view).getByRole('combobox', { name: 'หมู่บ้าน' }),
      '99010201',
    );
    await press(view, 'บันทึกการแก้ไขสำหรับ 1 คน');

    await review('นายทดสอบ สมมุติ');
    expect(calls.filter((call) => call.method === 'POST')).toMatchObject([
      {
        path: `${HOUSES}/house-1/correction`,
        body: {
          houseNumber: '12/1',
          villageCode: '99010201',
          residentsSeen: 'seen-1',
          resolves: { item: 'item-first', version: 2, reason: REASON },
        },
      },
    ]);
    await waitFor(() =>
      expect(screen.getByText('แก้ไขข้อมูลบ้านแล้ว: นางบัวเรียน สมมุติ').closest('p')).toHaveFocus(),
    );
  });

  it('says that the house is back in the queue when the corrected values still disagree', async () => {
    serveItems((call) =>
      call.path.endsWith('/correction')
        ? Response.json({ corrected: true, raisedAgain: true })
        : undefined,
    );
    renderAt(`${TAB}#item-first`);
    const view = await review('นางบัวเรียน สมมุติ');
    await userEvent.type(reasonOf(view), REASON);
    await press(view, 'แก้ไขข้อมูลบ้าน');
    await userEvent.type(await within(view).findByRole('textbox', { name: 'บ้านเลขที่' }), '9');
    await press(view, 'บันทึกการแก้ไขสำหรับ 1 คน');

    expect(
      await screen.findByText(
        'แก้ไขข้อมูลบ้านแล้ว: นางบัวเรียน สมมุติ พิกัดยังไม่ตรงกับตำบล บ้านหลังนี้จึงกลับเข้าคิวเป็นรายการใหม่',
      ),
    ).toBeVisible();
  });

  it('says what confirming does before it is pressed', async () => {
    serveItems();
    renderAt(`${TAB}#item-first`);
    expect(
      within(await review('นางบัวเรียน สมมุติ')).getByRole('button', { name: 'ยืนยันตามเดิม' }),
    ).toHaveAccessibleDescription(
      'ยืนยันตามเดิมจะปิดรายการนี้โดยไม่แก้ข้อมูล และจะไม่ถามอีกจนกว่าหมู่บ้านหรือพิกัดจะเปลี่ยน',
    );
  });

  it('drops an old failure once the correction changes nothing, and keeps its headings in order', async () => {
    serveItems((call) =>
      call.path.endsWith('/correction') ? refusal(503, 'AUDIT_UNAVAILABLE') : undefined,
    );
    renderAt(`${TAB}#item-first`);
    const view = await review('นางบัวเรียน สมมุติ');
    await userEvent.type(reasonOf(view), REASON);
    await press(view, 'แก้ไขข้อมูลบ้าน');
    const house = await within(view).findByRole('textbox', { name: 'บ้านเลขที่' });
    expect(within(view).getByRole('heading', { name: 'แก้เป็น', level: 4 })).toBeVisible();
    await userEvent.type(house, '9');
    await press(view, 'บันทึกการแก้ไขสำหรับ 1 คน');
    expect(await within(view).findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toBeVisible();

    await userEvent.type(house, '{Backspace}');
    await press(view, 'บันทึกการแก้ไขสำหรับ 1 คน');

    expect(within(view).queryByRole('group', { name: 'ยังไม่ได้บันทึก' })).toBeNull();
  });

  it('asks for the reason of a correction too, and leaves the item when the correction is cancelled', async () => {
    const calls = serveItems();
    renderAt(`${TAB}#item-first`);
    const view = await review('นางบัวเรียน สมมุติ');
    await press(view, 'แก้ไขข้อมูลบ้าน');
    const house = await within(view).findByRole('textbox', { name: 'บ้านเลขที่' });
    await userEvent.clear(house);
    await userEvent.type(house, '12/9');
    await press(view, 'บันทึกการแก้ไขสำหรับ 1 คน');

    expect(within(view).getByRole('alert')).toHaveTextContent('เหตุผล: ระบุเหตุผลของการตัดสิน');
    expect(calls.filter((call) => call.method === 'POST')).toEqual([]);

    await press(view, 'ยกเลิก');
    expect(within(view).queryByRole('textbox', { name: 'บ้านเลขที่' })).toBeNull();
    expect(within(view).getByRole('button', { name: 'แก้ไขข้อมูลบ้าน' })).toHaveFocus();
  });
});

describe('a decision that was not saved (Spec #4 stories 13, 17)', () => {
  it('shows the outcome a colleague already gave it, and the way to the next item', async () => {
    let decidedByOther = false;
    const views = { 'item-first': OPEN_VIEW as object };
    serveItems((call) => {
      if (!call.path.endsWith('/confirmation') || decidedByOther) return undefined;
      decidedByOther = true;
      views['item-first'] = DECIDED_VIEW;
      return refusal(409, 'ITEM_ALREADY_DECIDED');
    }, views);
    renderAt(`${TAB}#item-first`);
    const view = await review('นางบัวเรียน สมมุติ');
    await userEvent.type(reasonOf(view), 'เหตุผลของฉัน');
    await press(view, 'ยืนยันตามเดิม');

    const said = await within(view).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(said).toHaveTextContent('มีผู้อื่นตัดสินรายการนี้ไปก่อนแล้ว');
    // Nothing is left to save, so nobody is told to save again.
    expect(said).not.toHaveTextContent('บันทึกอีกครั้งได้');
    const decision = await within(view).findByRole('group', { name: 'ผลการตัดสิน' });
    expect(decision).toHaveTextContent('สมหญิง ทดสอบ');
    expect(within(view).queryByRole('button', { name: 'ยืนยันตามเดิม' })).toBeNull();
    expect(within(view).getByRole('button', { name: 'ไปรายการถัดไป' })).toBeVisible();
  });

  it('shows the values as they are now when the house changed meanwhile, and keeps the reason', async () => {
    let changed = false;
    const views = { 'item-first': OPEN_VIEW as object };
    const calls = serveItems(() => {
      if (changed) return undefined;
      changed = true;
      views['item-first'] = {
        ...OPEN_VIEW,
        version: 3,
        conflict: {
          kind: 'village_location',
          raised: SIDE,
          current: { ...SIDE, address: { ...SIDE.address, houseNumber: '77' } },
          changedSinceRaised: true,
        },
      };
      return refusal(409, 'VALUES_CHANGED');
    }, views);
    renderAt(`${TAB}#item-first`);
    const view = await review('นางบัวเรียน สมมุติ');
    await userEvent.type(reasonOf(view), REASON);
    await press(view, 'ยืนยันตามเดิม');

    expect(await within(view).findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(
      'ข้อมูลบ้านหลังนี้ถูกแก้หลังจากเปิดรายการนี้',
    );
    await waitFor(() =>
      expect(within(view).getByRole('group', { name: 'ที่อยู่ที่บันทึก' })).toHaveTextContent('77'),
    );
    expect(reasonOf(view)).toHaveValue(REASON);

    // Confirmed again, it is for the values now shown.
    await press(view, 'ยืนยันตามเดิม');
    await review('นายทดสอบ สมมุติ');
    expect(calls.filter((call) => call.method === 'POST').at(-1)?.body).toEqual({
      reason: REASON,
      version: 3,
    });
  });

  it('says plainly that nothing was saved when the Audit Log could not be written, and stays on the item', async () => {
    serveItems(() => refusal(503, 'AUDIT_UNAVAILABLE'));
    renderAt(`${TAB}#item-first`);
    const view = await review('นางบัวเรียน สมมุติ');
    await userEvent.type(reasonOf(view), REASON);
    await press(view, 'ยืนยันตามเดิม');

    expect(await within(view).findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(
      'ระบบบันทึกการตรวจสอบไม่พร้อม',
    );
    expect(reasonOf(view)).toHaveValue(REASON);
    expect(address()).toBe(`${TAB}#item-first`);
  });
});

describe('the size of the queue on the district overview (Spec #4 story 3)', () => {
  it('is a figure that opens its tab', async () => {
    serve(() => [FIRST, SECOND]);
    renderAt('/');

    const home = await screen.findByRole('region', { name: 'ภาพรวมอำเภอ' });
    const tile = await within(home).findByRole('link', { name: /ทบทวนคุณภาพข้อมูล/ });

    expect(await within(tile).findByText('2')).toBeInTheDocument();
    expect(tile).toHaveAttribute('href', TAB);
  });
});
