import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { HUB } from '@/test/person-hub';

/**
 * The possible duplicates queue and its side-by-side comparison (#60; Spec #4), with the API
 * faked at the fetch boundary, for presentation rules only. Synthetic Data only (ADR-0018).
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
const OPTIONS = {
  subdistricts: [{ ...ONE, villages: [NORTH] }],
  serviceUnits: [
    { serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง', kind: 'health_promoting_hospital' },
  ],
};
const UNIT_ONE = { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง' };

const BUA = 'นางบัวเรียน สมมุติ';
const BUA_TOO = 'นางบัวเรียน สมมติ';

const pair = (handle: string, first: string, second: string, over: object = {}) => ({
  handle,
  people: [
    { fullName: first, village: NORTH, subdistrict: ONE, responsibleUnit: UNIT_ONE },
    { fullName: second, village: null, subdistrict: null, responsibleUnit: { kind: 'unassigned' } },
  ],
  origin: 'registration',
  state: 'open',
  openedAt: '2026-12-10T03:00:00.000Z',
  waitedDays: 5,
  decided: null as object | null,
  ...over,
});
type Pair = ReturnType<typeof pair>;

const FIRST = pair('pair-first', BUA, BUA_TOO);
const SECOND = pair('pair-second', 'นายคำ สมมุติ', 'นายคำ ทดลอง', { waitedDays: 0 });

const QUEUES = '/api/modules/registry/work-queues';
const LIST = `${QUEUES}/duplicates`;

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
function serve(items: () => Pair[], handler: Handler = () => undefined) {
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
        possibleDuplicates: { open: items().length },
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

const TAB = '/district-work?tab=duplicates';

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

const list = () => screen.findByRole('list', { name: 'คู่ที่รอตัดสิน' });
const asked = (calls: Call[]) => calls.filter((call) => call.path === LIST).at(-1)?.query;

describe('the possible duplicates queue (Spec #4 stories 2, 5–7, 56)', () => {
  it('lists both Persons of each pair, where each lives and whose care they are in, and how long it has waited', async () => {
    serve(() => [FIRST, SECOND]);
    renderAt();

    const rows = within(await list()).getAllByRole('listitem');

    expect(rows).toHaveLength(2);
    const first = within(rows[0]!);
    expect(first.getByRole('link', { name: `${BUA} กับ ${BUA_TOO}` })).toBeVisible();
    expect(first.getByText('บ้านทดสอบเหนือ ม.1 ต.สมมติหนึ่ง')).toBeVisible();
    expect(first.getByText('รพ.สต.ทดสอบหนึ่ง')).toBeVisible();
    // What is missing of either is said, never left blank.
    expect(first.getByText('ยังไม่บันทึกที่อยู่')).toBeVisible();
    expect(first.getByText('ยังไม่มีหน่วยรับผิดชอบ')).toBeVisible();
    expect(first.getByText('เปิดอยู่')).toBeVisible();
    expect(first.getByText('รอมา 5 วัน')).toBeVisible();
    expect(within(rows[1]!).getByText('เปิดวันนี้')).toBeVisible();
  });

  it('says how many pairs are open on its tab and on the district overview', async () => {
    serve(() => [FIRST, SECOND]);
    renderAt('/');

    const tile = await screen.findByRole('link', { name: /อาจซ้ำกัน/ });
    await waitFor(() => expect(tile).toHaveTextContent(/2\s*คู่/));
    await userEvent.click(tile);

    const tab = screen.getByRole('tab', { name: /อาจซ้ำกัน/ });
    expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(within(tab).getByText('2')).toBeInTheDocument();
    expect(await list()).toBeVisible();
  });

  it('filters and sorts on the server, with no type to choose: a pair asks one question only', async () => {
    const calls = serve(() => [FIRST]);
    renderAt(`${TAB}&type=registry.village_location_mismatch`);
    await list();
    const choose = async (name: string, option: string) =>
      userEvent.selectOptions(await screen.findByRole('combobox', { name }), option);

    await choose('ตำบล', 'สมมติหนึ่ง');
    await choose('หน่วย', 'ยังไม่มีหน่วยรับผิดชอบ');
    await choose('เรียง', 'เปิดล่าสุดก่อน');

    await waitFor(() =>
      expect(asked(calls)).toEqual({
        page: '1',
        state: 'open',
        subdistrict: '990101',
        unit: 'unassigned',
        sort: 'newest',
      }),
    );
    expect(screen.queryByRole('combobox', { name: 'ประเภท' })).toBeNull();
  });

  it('tells an empty queue from one a filter emptied', async () => {
    serve(() => []);
    renderAt();
    expect(await screen.findByText('ไม่มีคู่ที่รอตัดสิน')).toBeVisible();

    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'ตำบล' }), 'สมมติหนึ่ง');

    expect(await screen.findByText('ไม่มีรายการที่ตรงกับตัวกรอง')).toBeVisible();
  });

  it('shows the decided pairs apart, with how each was decided', async () => {
    serve(() => [
      pair('pair-done', BUA, BUA_TOO, {
        state: 'resolved',
        waitedDays: null,
        decided: { outcome: 'not_same', at: '2026-12-15T03:00:00.000Z' },
      }),
    ]);
    renderAt(`${TAB}&state=resolved`);

    const rows = within(await screen.findByRole('list', { name: 'คู่ที่ตัดสินแล้ว' }));
    expect(rows.getByText('ไม่ใช่คนเดียวกัน')).toBeVisible();
    expect(rows.getByText('ตัดสินเมื่อ 15 ธ.ค. 2569')).toBeVisible();
  });

  it('says so when the list could not be read, and never as an empty queue', async () => {
    serve(
      () => [],
      (call) => (call.path === LIST ? refusal(500, 'INTERNAL') : undefined),
    );
    renderAt();

    expect(await screen.findByRole('alert')).toHaveTextContent('โหลดคู่ที่อาจซ้ำกันไม่สำเร็จ');
    expect(screen.queryByText('ไม่มีคู่ที่รอตัดสิน')).toBeNull();
  });
});

const RECORDED = { at: '2026-12-13T03:00:00.000Z', by: 'สมศรี ทดสอบ' };
const ON_LATER = { at: '2026-12-15T03:00:00.000Z', by: 'สมชาย ทดสอบ' };
const PERSON = {
  ...HUB,
  fullName: BUA,
  sex: 'female',
  age: { years: 80, basis: 'date' },
  dateOfBirth: { precision: 'date', date: '1946-03-04' },
  recordedAge: null,
  responsibleUnit: UNIT_ONE,
  registrationStatus: 'active',
  vitalStatus: 'alive',
  adl: {
    state: 'assessed',
    level: 'bed_bound',
    provisional: true,
    criteriaVersion: 'adl-provisional-1',
    totalScore: 3,
    carriedOutOn: '2026-12-12',
  },
  memberships: {
    current: [{ vulnerabilityGroup: 'bed_bound', since: '2026-12-12', recorded: RECORDED }],
    earlier: [],
  },
  adlHistory: [],
  dwelling: {
    handle: 'house-one',
    houseNumber: '12/1',
    village: NORTH,
    subdistrict: ONE,
    location: { state: 'verified', accuracyMeters: 5 },
    residenceFrom: '2026-12-13',
    dataQualityReviews: [],
  },
  nationalId: { answer: 'reason', reason: 'no_card' },
  recorded: {
    identity: RECORDED,
    nationalId: RECORDED,
    dwelling: RECORDED,
    residence: RECORDED,
    health: RECORDED,
    responsibleUnit: RECORDED,
  },
  contactNumbers: [],
  caregiver: { state: 'no_caregiver', since: '2026-12-13', recorded: RECORDED },
  caregivers: [],
  healthVolunteers: [],
  careNetworkHistory: [],
  devices: { state: 'none', since: '2026-12-13', recorded: RECORDED },
  deviceHistory: [],
  toComplete: [],
  careHistory: [],
};
/** The same facts but for the name, the house and who recorded them when; no birth date or ADL. */
const OTHER = {
  ...PERSON,
  fullName: BUA_TOO,
  age: null,
  dateOfBirth: { precision: 'unknown' },
  dwelling: { ...PERSON.dwelling, handle: 'house-two', houseNumber: '99' },
  adl: { state: 'not_assessed' },
  memberships: { current: [], earlier: [] },
  sections: {
    ...HUB.sections,
    memberships: { parts: [{ part: 'memberships', state: 'not_recorded' }], confirmed: null },
  },
  recorded: { ...PERSON.recorded, dwelling: ON_LATER, health: null },
};

const OPEN_PAIR = {
  item: {
    origin: 'registration',
    state: 'open',
    opened: { at: '2026-12-10T03:00:00.000Z', by: 'สมศรี ทดสอบ' },
    waitedDays: 5,
    resolution: null as object | null,
  },
  people: [
    { handle: 'person-one', person: PERSON as object, sourceRecord: null as object | null },
    { handle: 'person-two', person: OTHER as object, sourceRecord: null },
  ],
};
const NEXT_PAIR = {
  ...OPEN_PAIR,
  people: [
    { handle: 'person-three', person: { ...PERSON, fullName: 'นายคำ สมมุติ' }, sourceRecord: null },
    { handle: 'person-four', person: { ...OTHER, fullName: 'นายคำ ทดลอง' }, sourceRecord: null },
  ],
};

/** Fakes the queue with both pairs open until one is decided; `decide` answers a decision. */
function servePairs(view: object = OPEN_PAIR, decide: Handler = () => undefined) {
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
      if (call.path === `${LIST}/pair-first`) return Response.json(view);
      if (call.path === `${LIST}/pair-second`) return Response.json(NEXT_PAIR);
      return undefined;
    },
  );
}

const compared = (name = `${BUA} กับ ${BUA_TOO}`) => screen.findByRole('region', { name });
/** One compared fact: its row, by the name of the fact. */
const fact = (view: HTMLElement, name: string) =>
  within(view).getByRole('row', { name: new RegExp(`^${name}`) });
const valuesOf = (row: HTMLElement) =>
  within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent?.replace(/\s+/g, ' ').trim());

describe('a pair compared side by side (Spec #4 story 57)', () => {
  it('opens from its row in place of the list, by a handle the browser never sends', async () => {
    const calls = servePairs();
    renderAt(`${TAB}&subdistrict=990101`);
    await userEvent.click(within(await list()).getByRole('link', { name: `${BUA} กับ ${BUA_TOO}` }));

    const view = await compared();

    expect(address()).toBe(`${TAB}&subdistrict=990101#pair-first`);
    expect(calls.some((call) => call.path === `${LIST}/pair-first`)).toBe(true);
    expect(screen.queryByRole('list', { name: 'คู่ที่รอตัดสิน' })).toBeNull();
    await waitFor(() => expect(within(view).getByRole('heading', { level: 2 })).toHaveFocus());
    expect(view).toHaveTextContent('อาจซ้ำกัน');
    expect(view).toHaveTextContent('รอมา 5 วัน');
    expect(view).toHaveTextContent('แจ้งตอนลงทะเบียน 10 ธ.ค. 2569 โดย สมศรี ทดสอบ');

    await userEvent.click(screen.getByRole('link', { name: 'กลับไปที่รายการ' }));
    const queue = await list();
    await waitFor(() =>
      expect(within(queue).getByRole('link', { name: `${BUA} กับ ${BUA_TOO}` })).toHaveFocus(),
    );
  });

  it('shows both records whole, in the sections of the person page', async () => {
    servePairs();
    renderAt(`${TAB}#pair-first`);
    const view = await compared();

    const groups = within(view)
      .getAllByRole('rowheader')
      .filter((header) => header.getAttribute('scope') === 'rowgroup')
      .map((header) => header.textContent);
    expect(groups).toEqual([
      'ตัวตน',
      'ที่อยู่อาศัย',
      'เครือข่ายผู้ดูแล',
      'สุขภาพ',
      'กลุ่มเปราะบาง',
      'หน่วยรับผิดชอบ',
    ]);
    expect(valuesOf(fact(view, 'ที่อยู่ปัจจุบัน'))).toEqual([
      expect.stringContaining('12/1 บ้านทดสอบเหนือ ม.1 ต.สมมติหนึ่ง'),
      expect.stringContaining('99 บ้านทดสอบเหนือ ม.1 ต.สมมติหนึ่ง'),
    ]);
    // Each fact says when it was recorded and by whom, as on the person page.
    expect(fact(view, 'ที่อยู่ปัจจุบัน')).toHaveTextContent('15 ธ.ค. 2569 โดย สมชาย ทดสอบ');
    expect(valuesOf(fact(view, 'ผลประเมิน ADL'))).toEqual([
      expect.stringContaining('ติดเตียง 3/20'),
      expect.stringMatching(/ยังไม่ได้ประเมิน ADL$/),
    ]);
    expect(valuesOf(fact(view, 'ผู้ดูแล'))[0]).toContain('ไม่มีผู้ดูแล');
    // The registry holds no number yet (#13): only the answer given in its place.
    expect(valuesOf(fact(view, 'เลขประจำตัวประชาชน'))[0]).toContain('ไม่มีบัตรประชาชน');
  });

  it('marks in words what differs and what only one record holds, and nothing that agrees', async () => {
    servePairs();
    renderAt(`${TAB}#pair-first`);
    const view = await compared();
    const marked = (words: string) =>
      within(view)
        .getAllByText(words, { selector: 'th *' })
        .map((tag) => tag.closest('th')!.textContent!.replace(words, '').trim());

    expect(marked('ต่างกัน')).toEqual(['ชื่อ', 'ที่อยู่ปัจจุบัน']);
    // A value missing from one record is not a contradiction of the other.
    expect(marked('มีข้างเดียว')).toEqual(['วันเกิด', 'อายุ', 'ผลประเมิน ADL', 'กลุ่มที่มีผลอยู่']);
    expect(view).toHaveTextContent('ต่างกัน 2 เรื่อง · มีข้างเดียว 4 เรื่อง');
  });

  const openPair = async (first: object, second: object) => {
    servePairs({
      ...OPEN_PAIR,
      people: [
        { handle: 'person-one', person: { ...PERSON, ...first }, sourceRecord: null },
        { handle: 'person-two', person: { ...PERSON, ...second }, sourceRecord: null },
      ],
    });
    renderAt(`${TAB}#pair-first`);
    return compared(`${BUA} กับ ${BUA}`);
  };
  const recordedAge = (years: number, asOf: string) => ({
    dateOfBirth: { precision: 'unknown' },
    age: { years, basis: 'recorded', asOf },
    recordedAge: { years, asOf, source: 'a_relative' },
  });
  const numbers = (...of: string[]) => ({
    contactNumbers: of.map((number) => ({
      handle: `number-${number}`,
      number,
      from: '2026-12-13',
      recorded: RECORDED,
    })),
  });
  const caregiver = (over: object) => ({
    caregiver: { state: 'recorded' },
    caregivers: [
      {
        handle: 'care-one',
        name: 'นางสาวมาลี ทดสอบ',
        role: 'child',
        primary: false,
        linked: false,
        from: '2026-12-13',
        recorded: RECORDED,
        contactNumbers: [],
        ...over,
      },
    ],
  });

  it.each([
    [
      'a year of birth never contradicts a full date in it',
      'วันเกิด',
      {},
      { dateOfBirth: { precision: 'year', year: 1946 }, age: { years: 80, basis: 'year' } },
      null,
    ],
    [
      'a year of birth contradicts a full date in another',
      'วันเกิด',
      {},
      { dateOfBirth: { precision: 'year', year: 1947 }, age: { years: 79, basis: 'year' } },
      'ต่างกัน',
    ],
    [
      'the same age stated ten years apart is not the same age',
      'อายุ',
      recordedAge(70, '2016-12-01'),
      recordedAge(70, '2026-12-01'),
      'ต่างกัน',
    ],
    [
      'an age stated then agrees with the age the birth date gives now',
      'อายุ',
      {},
      recordedAge(70, '2016-12-01'),
      null,
    ],
    [
      'a shared number is never hidden by another that is not',
      'เบอร์ติดต่อ',
      numbers('0800000001', '0800000002'),
      numbers('0800000001'),
      'ตรงกันบางส่วน',
    ],
    [
      'who the Primary Caregiver is tells two records apart',
      'ผู้ดูแล',
      caregiver({ primary: true }),
      caregiver({}),
      'ต่างกัน',
    ],
    [
      'no responsible unit is a recorded state, not a gap (ADR-0007)',
      'หน่วยบริการหลัก',
      {},
      { responsibleUnit: { kind: 'unassigned' } },
      'ต่างกัน',
    ],
    [
      'a number known but not yet entered contradicts having no card',
      'เลขประจำตัวประชาชน',
      {},
      { nationalId: { answer: 'reason', reason: 'number_pending_entry' } },
      'ต่างกัน',
    ],
  ])('marks a difference for what it is: %s', async (_why, name, first, second, mark) => {
    const row = fact(await openPair(first, second), name);
    const tag = within(row).getByRole('rowheader').textContent!.replace(name, '').trim();
    expect(tag).toBe(mark ?? '');
  });

  it("compares the Caregivers' numbers too, and numbers no longer in use", async () => {
    const number = (value: string) => caregiver({ contactNumbers: numbers(value).contactNumbers });
    const ended = {
      contactNumberHistory: [
        {
          number: '0800000009',
          memberName: null,
          from: '2026-12-01',
          to: '2026-12-10',
          recorded: RECORDED,
        },
      ],
    };
    const view = await openPair({ ...number('0800000003'), ...ended }, number('0800000004'));

    expect(fact(view, 'เบอร์ของผู้ดูแล')).toHaveTextContent('ต่างกัน');
    expect(fact(view, 'เบอร์ของผู้ดูแล')).toHaveTextContent('080-000-0003');
    expect(fact(view, 'เบอร์ที่เลิกใช้')).toHaveTextContent('080-000-0009');
  });

  it('never says that two records agree on what it did not compare', async () => {
    const view = await openPair({}, {});

    expect(view).toHaveTextContent('ไม่พบเรื่องที่ต่างกันในข้อมูลที่เทียบได้');
    // Where the two houses are is not read here, so it is said not to be compared.
    expect(fact(view, 'พิกัด')).toHaveTextContent('ไม่ได้เทียบตำแหน่ง');
  });

  it('flags what else waits about either Person (story 14)', async () => {
    const view = await openPair(
      {
        openItems: [
          {
            kind: 'data_quality_review',
            ownerModuleId: 'registry',
            itemType: 'village_location_mismatch',
            subjectKind: 'dwelling',
            origin: 'automatic_check',
            opened: RECORDED,
            handle: 'item-1',
          },
        ],
      },
      {},
    );
    const [first, second] = within(view).getAllByRole('columnheader').slice(-2);
    expect(first).toHaveTextContent('พิกัดไม่ตรงตำบล รอ สสอ. ทบทวน');
    expect(second).not.toHaveTextContent('รอ สสอ. ทบทวน');
  });

  it('offers no decision on a pair it cannot show whole', async () => {
    servePairs({ ...OPEN_PAIR, people: OPEN_PAIR.people.slice(0, 1) });
    renderAt(`${TAB}#pair-first`);

    expect(await screen.findByText('แสดงข้อมูลของคู่นี้ได้ไม่ครบ จึงยังตัดสินไม่ได้')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'ไม่ใช่คนเดียวกัน' })).toBeNull();
  });

  it('opens each Person on their own page, with a way back to the pair', async () => {
    servePairs();
    renderAt(`${TAB}#pair-first`);
    const view = await compared();

    expect(
      within(view)
        .getAllByRole('link', { name: /^เปิดหน้าบุคคล/ })
        .map((link) => [link.getAttribute('href'), link.getAttribute('aria-label')]),
    ).toEqual([
      ['/person#person-one', `เปิดหน้าบุคคล คนที่ 1 ${BUA}`],
      ['/person#person-two', `เปิดหน้าบุคคล คนที่ 2 ${BUA_TOO}`],
    ]);
  });

  it('says where a pair an import or the migration found came from, and the record behind each Person', async () => {
    servePairs({
      item: { ...OPEN_PAIR.item, origin: 'import_batch' },
      people: [
        OPEN_PAIR.people[0],
        { ...OPEN_PAIR.people[1], sourceRecord: { system: 'ระบบทดสอบ', recordId: 'SYN-42' } },
      ],
    });
    renderAt(`${TAB}#pair-first`);
    const view = await compared();

    expect(view).toHaveTextContent('พบตอนนำเข้าข้อมูลจากไฟล์ 10 ธ.ค. 2569');
    const [, second] = within(view).getAllByRole('columnheader').slice(-2);
    expect(second).toHaveTextContent('ต้นทาง: ระบบทดสอบ SYN-42');
  });

  it('says so when the pair cannot be opened, with the way back', async () => {
    serve(
      () => [FIRST],
      (call) => (call.path.startsWith(`${LIST}/`) ? refusal(404, 'ITEM_NOT_FOUND') : undefined),
    );
    renderAt(`${TAB}#pair-of-another-session`);

    expect(await screen.findByText('เปิดรายการนี้ไม่ได้')).toBeVisible();
    expect(await screen.findByRole('link', { name: 'กลับไปที่รายการ' })).toHaveAttribute('href', TAB);
  });
});

const WHY = 'โทรสอบถามทั้งสองบ้านแล้ว คนละคน';
const reasonIn = (view: HTMLElement) => within(view).getByRole('textbox', { name: 'เหตุผล' });
const markNotSame = (view: HTMLElement) =>
  userEvent.click(within(view).getByRole('button', { name: 'ไม่ใช่คนเดียวกัน' }));
const marks = (calls: Call[]) => calls.filter((call) => call.method === 'POST');

describe('marking a pair as not the same Person (Spec #4 stories 9, 10, 12, 17, 18, 58)', () => {
  it('saves the mark with its reason, says so, and opens the next pair at once', async () => {
    const calls = servePairs();
    renderAt(`${TAB}&subdistrict=990101`);
    await userEvent.click(within(await list()).getAllByRole('link')[0]!);
    const view = await compared();
    // What the mark does, and for how long, is said before it is pressed.
    expect(view).toHaveTextContent('ระบบจะไม่ถามเรื่องคู่นี้อีก');

    await userEvent.type(reasonIn(view), `  ${WHY} `);
    await markNotSame(view);

    const next = await compared('นายคำ สมมุติ กับ นายคำ ทดลอง');
    expect(marks(calls)).toMatchObject([
      { path: `${LIST}/pair-first/not-the-same`, body: { reason: WHY } },
    ]);
    expect(address()).toBe(`${TAB}&subdistrict=990101#pair-second`);
    await waitFor(() =>
      expect(
        screen.getByText(`บันทึกว่าไม่ใช่คนเดียวกันแล้ว: ${BUA} กับ ${BUA_TOO}`).closest('p'),
      ).toHaveFocus(),
    );
    expect(reasonIn(next)).toHaveValue('');
  });

  it('sends nothing without a reason, and goes to where it is missing', async () => {
    const calls = servePairs();
    renderAt(`${TAB}#pair-first`);
    const view = await compared();

    await userEvent.type(reasonIn(view), '   ');
    await markNotSame(view);

    expect(reasonIn(view)).toHaveFocus();
    expect(reasonIn(view)).toHaveAccessibleDescription('ระบุเหตุผลของการตัดสิน');
    expect(marks(calls)).toEqual([]);
  });

  it('says plainly that nothing was saved, and leaves the pair and the reason as they were', async () => {
    servePairs(OPEN_PAIR, () => refusal(503, 'AUDIT_UNAVAILABLE'));
    renderAt(`${TAB}#pair-first`);
    const view = await compared();
    await userEvent.type(reasonIn(view), WHY);
    await markNotSame(view);

    const message = await within(view).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    await waitFor(() => expect(message).toHaveFocus());
    expect(reasonIn(view)).toHaveValue(WHY);
    expect(address()).toBe(`${TAB}#pair-first`);
  });

  it('shows how a colleague decided the pair first, with the way on to the next', async () => {
    let pairNow: typeof OPEN_PAIR = OPEN_PAIR;
    serve(
      () => [SECOND],
      (call) => {
        if (call.method === 'POST') {
          pairNow = DECIDED_PAIR;
          return refusal(409, 'ITEM_ALREADY_DECIDED');
        }
        if (call.path === `${LIST}/pair-first`) return Response.json(pairNow);
        if (call.path === `${LIST}/pair-second`) return Response.json(NEXT_PAIR);
        return undefined;
      },
    );
    renderAt(`${TAB}#pair-first`);
    const view = await compared();
    await userEvent.type(reasonIn(view), WHY);
    await markNotSame(view);

    const outcome = await within(view).findByRole('group', { name: 'ผลการตัดสิน' });
    expect(view).toHaveTextContent('มีผู้อื่นตัดสินรายการนี้ไปก่อนแล้ว');
    expect(outcome).toHaveTextContent('15 ธ.ค. 2569 โดย สมหญิง ทดสอบ');
    await userEvent.click(within(view).getByRole('button', { name: 'ไปรายการถัดไป' }));
    expect(await compared('นายคำ สมมุติ กับ นายคำ ทดลอง')).toBeVisible();
  });

  it('keeps a decided pair to read: its outcome, why, who and when, with nothing left to decide', async () => {
    servePairs(DECIDED_PAIR);
    renderAt(`${TAB}&state=resolved#pair-first`);

    const view = await compared();
    const outcome = within(view).getByRole('group', { name: 'ผลการตัดสิน' });
    expect(outcome).toHaveTextContent('ไม่ใช่คนเดียวกัน');
    expect(outcome).toHaveTextContent('เหตุผล: อายุห่างกันสิบปี');
    expect(outcome).toHaveTextContent('15 ธ.ค. 2569 โดย สมหญิง ทดสอบ');
    expect(within(view).queryByRole('button')).toBeNull();
    expect(within(view).queryByRole('textbox')).toBeNull();
    // The records are still there to check what was decided.
    expect(fact(view, 'ชื่อ')).toBeVisible();
  });
});

const DECIDED_PAIR = {
  ...OPEN_PAIR,
  item: {
    ...OPEN_PAIR.item,
    state: 'resolved',
    waitedDays: null as unknown as number,
    resolution: {
      outcome: 'not_same',
      reason: 'อายุห่างกันสิบปี',
      decided: { at: '2026-12-15T03:00:00.000Z', by: 'สมหญิง ทดสอบ' },
      operation: null,
    },
  },
};

describe("a possible duplicate on the Person's own page (Spec #4 story 13)", () => {
  const FOUND = {
    fullName: BUA_TOO,
    age: { years: 80, basis: 'date' },
    houseNumber: '99',
    village: NORTH,
    subdistrict: ONE,
    responsibleUnit: UNIT_ONE,
    registrationStatus: 'active',
    vitalStatus: 'alive',
  };
  const servePerson = (mayBe: object[]) =>
    serve(
      () => [],
      (call) =>
        call.path === '/api/modules/registry/people/person-one'
          ? Response.json({
              person: {
                ...PERSON,
                openItems: [
                  { kind: 'possible_duplicate', opened: RECORDED, mayBe, outOfReach: false },
                ],
              },
            })
          : undefined,
    );
  const waiting = () => screen.findByRole('region', { name: 'เรื่องที่รอ สสอ.' });

  it('opens each pair in the queue for the office', async () => {
    servePerson([
      { ...FOUND, handle: 'person-two', review: 'pair-first' },
      { ...FOUND, fullName: 'นางบัว ทดลอง', handle: 'person-five', review: 'pair-third' },
    ]);
    renderAt('/person#person-one');

    const links = within(await waiting()).getAllByRole('link', { name: /^เปิดรายการนี้/ });
    expect(
      links.map((link) => [link.getAttribute('aria-label'), link.getAttribute('href')]),
    ).toEqual([
      [`เปิดรายการนี้ เทียบกับ ${BUA_TOO}`, `${TAB}#pair-first`],
      ['เปิดรายการนี้ เทียบกับ นางบัว ทดลอง', `${TAB}#pair-third`],
    ]);
  });

  it('offers no queue to a unit, which decides no pair', async () => {
    servePerson([{ ...FOUND, handle: 'person-two', review: null }]);
    renderAt('/person#person-one');

    const item = await waiting();
    expect(within(item).getByRole('link', { name: BUA_TOO })).toBeVisible();
    expect(within(item).queryByRole('link', { name: /^เปิดรายการนี้/ })).toBeNull();
  });
});
