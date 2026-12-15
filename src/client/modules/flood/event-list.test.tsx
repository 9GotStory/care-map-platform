import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';

/**
 * A Flood Event's list and the unit's home it becomes (#28; Spec #2 stories 13–25, 28, 31,
 * 32), with the API faked at the fetch boundary, for presentation rules only. Synthetic
 * Data only (ADR-0018): positions are in open sea.
 */

const LIST = '/api/modules/flood/events/e-1/people';

const me = (role: string) => ({
  user: { userId: 'u-flood', displayName: 'สมชาย ทดสอบ' },
  roles: [role === 'service_unit_staff' ? { role, serviceUnitId: 'SU-SYN-01' } : { role }],
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['registry', 'flood'],
});
const DHO = me('district_health_office_staff');
const UNIT = me('service_unit_staff');

const EVENT = { eventId: 'e-1', name: 'น้ำท่วมสมมติ ธันวาคม', area: 'ต.สมมติหนึ่ง ทั้งตำบล' };

/** Someone with everything recorded that can be. */
const RECORDED = {
  handle: 'h-recorded',
  fullName: 'นางบัวเรียน สมมุติ',
  age: { years: 82, basis: 'date' },
  houseNumber: '28/1',
  village: { code: '99010101', villageNumber: 1, name: 'บ้านสมมติเหนือ' },
  subdistrictName: 'สมมติหนึ่ง',
  location: { state: 'verified', latitude: 0.05, longitude: 0.0625, accuracyMeters: 8 },
  responsibleUnit: { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.สมมติ' },
  medicalDeviceDependency: { state: 'recorded', devices: ['oxygen_concentrator', 'air_mattress'] },
  caregiver: { state: 'recorded', primary: { role: 'child', contactNumbers: ['0810000101'] } },
  eligible: true,
  enrollment: 'not_enrolled',
  dwellingAssessment: 'not_assessed',
  dataQualityReviews: [],
  priority: { state: 'not_calculable', reasons: ['no_criteria'] },
  plannedEvacuationLocation: null,
  evacuationStatus: { status: 'not_contacted', recorded: null },
};

/** Someone about whom nothing more than a registration is recorded. */
const BARE = {
  ...RECORDED,
  handle: 'h-bare',
  fullName: 'นายแก้ว สมมุติ',
  age: null,
  location: { state: 'none' },
  responsibleUnit: { kind: 'unassigned' },
  medicalDeviceDependency: { state: 'not_recorded' },
  caregiver: { state: 'not_recorded' },
};

const listing = (over: object = {}) => ({
  event: EVENT,
  people: [RECORDED],
  page: 1,
  pageSize: 50,
  total: 1,
  dwellingsNotAssessed: 1,
  // 10:00 in Thailand.
  loadedAt: '2026-12-15T03:00:00.000Z',
  ...over,
});

const OPEN_EVENT = {
  moduleId: 'flood',
  key: 'e-1',
  name: EVENT.name,
  area: EVENT.area,
  state: 'open',
  declaredAt: '2026-12-15T01:10:00.000Z',
  link: '/flood/events/e-1',
  becomesHome: true,
};

type Answer = (url: URL) => Response | Promise<Response>;
const failure =
  (status: number, code: string): Answer =>
  () =>
    Response.json({ error: { code, message: 'x' } }, { status });
const answerWith =
  (over: object = {}): Answer =>
  () =>
    Response.json(listing(over));

/** Fakes the API, and keeps every address asked for. */
function serve(session: unknown, list: Answer, openEvents: unknown[] = []) {
  const asked: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(
      input instanceof Request ? input.url : String(input),
      'https://caremap.test',
    );
    asked.push(url.pathname + url.search);
    if (url.pathname === '/api/me') return Response.json(session);
    if (url.pathname === '/api/open-events') {
      return Response.json({ entries: openEvents, incomplete: false });
    }
    if (url.pathname === LIST) return list(url);
    return Response.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 });
  });
  return asked;
}

const Address = () => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="address">{pathname + search}</output>
      <button type="button" onClick={() => void navigate(-1)}>
        back
      </button>
    </>
  );
};

function renderAt(path = '/flood/events/e-1') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <App />
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return queryClient;
}

const rowOf = (name: string) => screen.findByRole('row', { name: new RegExp(name) });
/** The cell under this column heading, in the row of this person. */
async function cellOf(name: string, column: string) {
  const row = await rowOf(name);
  const headings = screen.getAllByRole('columnheader').map((heading) => heading.textContent);
  return within(row).getAllByRole('cell')[headings.indexOf(column)]!;
}

beforeEach(() => {
  // The test DOM has no layout to scroll.
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("a Flood Event's page", () => {
  it('shows what is needed to act on a person, with nothing else opened', async () => {
    serve(UNIT, answerWith());
    renderAt();

    expect(await screen.findByRole('heading', { name: EVENT.name, level: 1 })).toBeVisible();
    expect(screen.getByText(EVENT.area)).toBeVisible();
    const name = await cellOf(RECORDED.fullName, 'ชื่อและที่อยู่');
    expect(name).toHaveTextContent('82 ปี');
    expect(name).toHaveTextContent('28/1 ม.1 บ้านสมมติเหนือ ต.สมมติหนึ่ง');
    expect(name).toHaveTextContent('0.05000, 0.06250');
    expect(name).toHaveTextContent('ยืนยันพิกัดแล้ว ±8 ม.');
    expect(within(name).getByText('บ้านยังไม่ประเมิน')).toBeVisible();
    for (const gap of ['ไม่ทราบอายุ', 'ไม่มีพิกัด', 'พิกัดยังไม่ยืนยัน', 'ไม่มีหน่วยรับผิดชอบ']) {
      expect(within(name).queryByText(gap)).toBeNull();
    }
    expect(await cellOf(RECORDED.fullName, 'อุปกรณ์การแพทย์')).toHaveTextContent(
      'เครื่องผลิตออกซิเจน, ที่นอนลม',
    );
    const caregiver = await cellOf(RECORDED.fullName, 'ผู้ดูแลหลัก');
    expect(caregiver).toHaveTextContent('บุตร');
    expect(
      within(caregiver).getByRole('link', { name: /081-000-0101.*ผู้ดูแลของนางบัวเรียน/ }),
    ).toHaveAttribute('href', 'tel:0810000101');
    expect(await cellOf(RECORDED.fullName, 'สถานะการอพยพ')).toHaveTextContent(
      /ยังไม่ได้ติดต่อ\s*ยังไม่มีบันทึก/,
    );
  });

  it('never shows a priority it cannot work out as a low one, nor the order as one of urgency', async () => {
    serve(UNIT, answerWith());
    renderAt();

    const priority = await cellOf(RECORDED.fullName, 'ความสำคัญ');
    expect(priority).toHaveTextContent(/ยังคำนวณไม่ได้\s*ยังไม่มีเกณฑ์/);
    expect(priority).not.toHaveTextContent(/ต่ำ|กลาง|สูง/);
    expect(screen.getByText(/ยังไม่ได้เรียงตามความเร่งด่วน/)).toBeVisible();
  });

  it('names each thing that is not recorded, and keeps the person on the list', async () => {
    serve(DHO, answerWith({ people: [BARE] }));
    renderAt();

    const name = await cellOf(BARE.fullName, 'ชื่อและที่อยู่');
    for (const gap of ['ไม่ทราบอายุ', 'ไม่มีพิกัด', 'ไม่มีหน่วยรับผิดชอบ', 'บ้านยังไม่ประเมิน']) {
      expect(within(name).getByText(gap)).toBeVisible();
    }
    expect(await cellOf(BARE.fullName, 'อุปกรณ์การแพทย์')).toHaveTextContent('อุปกรณ์ยังไม่บันทึก');
    expect(await cellOf(BARE.fullName, 'ผู้ดูแลหลัก')).toHaveTextContent('ผู้ดูแลยังไม่บันทึก');
    expect(await cellOf(BARE.fullName, 'จุดอพยพตามแผน')).toHaveTextContent('จุดอพยพยังไม่บันทึก');
  });

  it('says a fact recorded as none plainly, unlike a gap', async () => {
    const told = {
      ...BARE,
      medicalDeviceDependency: { state: 'none' },
      caregiver: { state: 'no_caregiver' },
    };
    serve(UNIT, answerWith({ people: [told] }));
    renderAt();

    const caregiver = await cellOf(BARE.fullName, 'ผู้ดูแลหลัก');
    expect(caregiver).toHaveTextContent('ไม่มีผู้ดูแล');
    expect(caregiver).not.toHaveTextContent('ยังไม่บันทึก');
    const devices = await cellOf(BARE.fullName, 'อุปกรณ์การแพทย์');
    expect(devices).toHaveTextContent('ไม่พึ่งพาอุปกรณ์');
    expect(devices).not.toHaveTextContent('ยังไม่บันทึก');
  });

  it.each([
    ['no Primary Caregiver is set', null, /มีผู้ดูแล\s*ยังไม่ตั้งผู้ดูแลหลัก/],
    ['they have no number', { role: 'spouse', contactNumbers: [] }, /คู่สมรส\s*เบอร์ยังไม่บันทึก/],
  ])('says so when a caregiver is recorded but %s', async (_label, primary, said) => {
    const person = { ...RECORDED, caregiver: { state: 'recorded', primary } };
    serve(UNIT, answerWith({ people: [person] }));
    renderAt();

    expect(await cellOf(RECORDED.fullName, 'ผู้ดูแลหลัก')).toHaveTextContent(said);
  });

  it('flags a person whose data waits for the office, and keeps them on the list (Spec #4 story 46)', async () => {
    serve(
      UNIT,
      answerWith({
        people: [
          { ...RECORDED, dataQualityReviews: ['registry.village_location_mismatch'] },
          { ...RECORDED, handle: 'h-other', fullName: 'นายไม่มีธง ทดสอบ' },
        ],
        total: 2,
      }),
    );
    renderAt();

    expect(
      within(await rowOf(RECORDED.fullName)).getByText('พิกัดไม่ตรงตำบล รอ สสอ. ทบทวน'),
    ).toBeVisible();
    expect(within(await rowOf('นายไม่มีธง')).queryByText(/รอ สสอ\. ทบทวน/)).toBeNull();
  });

  it('marks a location nobody verified', async () => {
    const location = { state: 'unverified', latitude: 0.07, longitude: 0.08 };
    serve(UNIT, answerWith({ people: [{ ...RECORDED, location }] }));
    renderAt();

    const name = await cellOf(RECORDED.fullName, 'ชื่อและที่อยู่');
    expect(name).toHaveTextContent('0.07000, 0.08000');
    expect(within(name).getByText('พิกัดยังไม่ยืนยัน')).toBeVisible();
  });

  it.each([
    ['District Health Office Staff', DHO, true],
    ['Service Unit Staff, whose people they all are', UNIT, false],
  ])("names each person's unit to %s", async (_who, session, named) => {
    serve(session, answerWith());
    renderAt();

    const name = await cellOf(RECORDED.fullName, 'ชื่อและที่อยู่');
    expect(name.textContent?.includes('รพ.สต.สมมติ')).toBe(named);
  });

  it('opens the person page by a handle the browser never sends, with no name in any address', async () => {
    const asked = serve(UNIT, answerWith());
    renderAt();

    expect(await screen.findByRole('link', { name: RECORDED.fullName })).toHaveAttribute(
      'href',
      '/person#h-recorded',
    );
    expect(decodeURIComponent(asked.join('\n'))).not.toMatch(/h-recorded|บัวเรียน/);
  });
});

describe('reading the list', () => {
  /** A list of 101 people, fifty to a page. */
  const paged: Answer = (url) => {
    const page = Number(url.searchParams.get('page'));
    const people = Array.from({ length: page === 3 ? 1 : 50 }, (_, index) => {
      const order = (page - 1) * 50 + index + 1;
      return { ...RECORDED, handle: `h-${order}`, fullName: `นายสมมติ คนที่ ${order}.` };
    });
    return Response.json(listing({ people, page, total: 101 }));
  };
  const button = (name: string) => screen.findByRole('button', { name });

  it('says which of how many it shows, and moves between pages', async () => {
    const user = userEvent.setup();
    serve(UNIT, paged);
    renderAt();

    expect(await screen.findByText('แสดง 1–50 จาก 101 คน')).toBeVisible();
    expect(await button('หน้าก่อน')).toBeDisabled();
    await user.click(await button('หน้าถัดไป'));

    expect(await screen.findByText('แสดง 51–100 จาก 101 คน')).toBeVisible();
    expect(await rowOf('คนที่ 51\\.')).toBeVisible();
    // The list starts again from its top, not from where the last page ended.
    expect(screen.getByRole('table', { name: 'รายชื่อคนในเหตุการณ์' })).toHaveFocus();
    // The page is kept in the address, so coming back from a person returns to it.
    expect(screen.getByTestId('address')).toHaveTextContent('/flood/events/e-1?page=2');
    await user.click(await button('หน้าถัดไป'));
    expect(await screen.findByText('แสดง 101–101 จาก 101 คน')).toBeVisible();
    expect(await button('หน้าถัดไป')).toBeDisabled();
  });

  it('says it is reading while a page is turned, and turns only once', async () => {
    const user = userEvent.setup();
    let arrive = () => {};
    const arrived = new Promise<void>((resolve) => (arrive = resolve));
    const asked = serve(UNIT, async (url) => {
      if (url.searchParams.get('page') !== '1') await arrived;
      return paged(url);
    });
    renderAt();

    await user.click(await button('หน้าถัดไป'));
    const pager = screen.getByRole('navigation', { name: 'หน้ารายชื่อ' });
    expect(pager).toHaveTextContent('กำลังโหลด');
    await user.click(await button('หน้าถัดไป'));
    arrive();

    expect(await screen.findByText('แสดง 51–100 จาก 101 คน')).toBeVisible();
    expect(pager).not.toHaveTextContent('กำลังโหลด');
    expect(screen.getByTestId('address')).toHaveTextContent('?page=2');
    expect(asked.filter((address) => address.startsWith(LIST))).toHaveLength(2);
  });

  it.each(['0', '-3', 'x'])('reads the first page for an address with page %s', async (page) => {
    const asked = serve(UNIT, answerWith());
    renderAt(`/flood/events/e-1?page=${page}`);

    await rowOf(RECORDED.fullName);
    expect(asked).toContain(`${LIST}?page=1`);
  });

  it('leads to the first page when a page cannot be read, though not from the first', async () => {
    const user = userEvent.setup();
    serve(UNIT, (url) =>
      url.searchParams.get('page') === '1'
        ? Response.json(listing())
        : failure(400, 'VALIDATION_ERROR')(url),
    );
    renderAt('/flood/events/e-1?page=99999');

    await user.click(await button('ไปหน้าแรกของรายชื่อ'));
    expect(await rowOf(RECORDED.fullName)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'ไปหน้าแรกของรายชื่อ' })).toBeNull();
  });

  it('offers no other page when everyone fits on one', async () => {
    serve(UNIT, answerWith());
    renderAt();

    expect(await screen.findByText('ทั้งหมด 1 คน')).toBeVisible();
    expect(await screen.findByText('แสดง 1–1 จาก 1 คน')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'หน้าถัดไป' })).toBeNull();
  });

  it('leads back to the first page when this one no longer holds anyone', async () => {
    const user = userEvent.setup();
    serve(UNIT, (url) =>
      Response.json(
        url.searchParams.get('page') === '1'
          ? listing()
          : listing({ people: [], page: 2, total: 1 }),
      ),
    );
    renderAt('/flood/events/e-1?page=2');

    expect(await screen.findByText('หน้านี้ไม่มีรายชื่อแล้ว')).toBeVisible();
    expect(screen.queryByText(/ยังไม่มีคนในรายชื่อนี้/)).toBeNull();
    await user.click(await button('ไปหน้าแรกของรายชื่อ'));
    expect(await rowOf(RECORDED.fullName)).toBeVisible();
  });

  it('says when it was read, and reads again when asked', async () => {
    const user = userEvent.setup();
    const later = listing({ people: [BARE], loadedAt: '2026-12-15T03:20:00.000Z' });
    const answers = [listing(), later];
    serve(UNIT, () => Response.json(answers.shift()));
    renderAt();

    expect(await screen.findByText(/ข้อมูลเมื่อ 15.ธ\.ค\..2569 10:00.น\./)).toBeVisible();
    await user.click(await button('โหลดใหม่'));

    expect(await screen.findByText(/ข้อมูลเมื่อ 15.ธ\.ค\..2569 10:20.น\./)).toBeVisible();
    expect(await rowOf(BARE.fullName)).toBeVisible();
  });

  it('keeps the list when reading again fails, and says it may have changed', async () => {
    const user = userEvent.setup();
    let answer = answerWith();
    serve(UNIT, (url) => answer(url));
    renderAt();
    await rowOf(RECORDED.fullName);

    answer = failure(500, 'INTERNAL_SERVER_ERROR');
    await user.click(await button('โหลดใหม่'));

    expect(await screen.findByRole('alert')).toHaveTextContent('อ่านข้อมูลใหม่ไม่สำเร็จ');
    expect(await rowOf(RECORDED.fullName)).toBeVisible();
  });

  it.each([
    ['EVENT_CLOSED', 409, /เหตุการณ์นี้ปิดแล้ว/],
    ['FORBIDDEN', 403, /บัญชีนี้ไม่มีสิทธิ์เปิดหน้านี้/],
  ])('takes everyone off the screen once the list is refused as %s', async (code, status, said) => {
    const user = userEvent.setup();
    let answer = answerWith();
    serve(UNIT, (url) => answer(url));
    renderAt();
    await rowOf(RECORDED.fullName);

    answer = failure(status, code);
    await user.click(await button('โหลดใหม่'));

    expect(await screen.findByText(said)).toBeVisible();
    expect(screen.queryByText(RECORDED.fullName)).toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('เหตุการณ์น้ำท่วม');
  });

  it('never brings back the people of a page read before the list was refused', async () => {
    const user = userEvent.setup();
    let answer: Answer = paged;
    serve(UNIT, (url) => answer(url));
    renderAt();
    await rowOf('คนที่ 1\\.');
    await user.click(await button('หน้าถัดไป'));
    await rowOf('คนที่ 51\\.');

    answer = failure(403, 'FORBIDDEN');
    await user.click(await button('โหลดใหม่'));
    await screen.findByText(/บัญชีนี้ไม่มีสิทธิ์เปิดหน้านี้/);
    let seen = false;
    const watch = new MutationObserver(() => {
      seen ||= screen.queryAllByText(/คนที่/).length > 0;
    });
    watch.observe(document.body, { childList: true, subtree: true });
    await user.click(screen.getByRole('button', { name: 'back' }));

    expect(screen.getByTestId('address')).toHaveTextContent(/e-1$/);
    expect(await screen.findByText(/บัญชีนี้ไม่มีสิทธิ์เปิดหน้านี้/)).toBeVisible();
    watch.disconnect();
    expect(seen).toBe(false);
  });

  it.each([
    ['closed', 409, 'EVENT_CLOSED', /เหตุการณ์นี้ปิดแล้ว/, true],
    ['of no event', 404, 'EVENT_NOT_FOUND', /ไม่พบเหตุการณ์น้ำท่วมนี้/, true],
    ['not for this account', 403, 'FORBIDDEN', /ไม่มีสิทธิ์เปิดหน้านี้/, false],
  ])(
    'leads to every event from a list that is %s, if that helps',
    async (_l, status, code, said, led) => {
      serve(UNIT, failure(status, code));
      renderAt();

      await screen.findByRole('heading', { name: 'เหตุการณ์น้ำท่วม', level: 1 });
      await screen.findByText(said);
      const link = screen.queryByRole('link', { name: 'ดูเหตุการณ์น้ำท่วมทั้งหมด' });
      expect(link?.getAttribute('href') ?? null).toBe(led ? '/flood' : null);
    },
  );

  it.each([
    ['cannot be read', 503, 'AUDIT_UNAVAILABLE', 'โหลดรายชื่อของเหตุการณ์ไม่สำเร็จ'],
    ['is of no event', 404, 'EVENT_NOT_FOUND', 'ไม่พบเหตุการณ์น้ำท่วมนี้'],
  ])('never shows an empty list when it %s', async (_label, status, code, said) => {
    serve(UNIT, failure(status, code));
    renderAt();

    expect(await screen.findByText(said)).toBeVisible();
    expect(screen.queryByText(/ยังไม่มีคนในรายชื่อนี้/)).toBeNull();
  });

  it('never lets an empty list read as nobody at risk', async () => {
    serve(UNIT, answerWith({ people: [], total: 0, dwellingsNotAssessed: 12 }));
    renderAt();

    const empty = await screen.findByRole('region', { name: 'ยังไม่มีคนในรายชื่อนี้' });
    expect(empty).toHaveTextContent('ไม่ได้แปลว่าไม่มีคนเสี่ยง');
    expect(empty).toHaveTextContent('บ้านที่ยังไม่ประเมิน 12 หลัง');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it.each([
    ['a unit only of its own people', UNIT, 'ไม่พบคนในความดูแลของหน่วยคุณในพื้นที่นี้'],
    ['the district of everyone', DHO, 'ยังไม่มีคนในทะเบียนที่อยู่ในพื้นที่นี้'],
  ])(
    'counts no Dwelling as nought where it knows of nobody, telling %s',
    async (_who, as, said) => {
      serve(as, answerWith({ people: [], total: 0, dwellingsNotAssessed: 0 }));
      renderAt();

      const empty = await screen.findByRole('region', { name: 'ยังไม่มีคนในรายชื่อนี้' });
      expect(empty).toHaveTextContent(said);
      expect(empty).toHaveTextContent('จึงยังไม่รู้ว่ามีบ้านที่ยังไม่ประเมินกี่หลัง');
      expect(screen.queryByText(/0 หลัง/)).toBeNull();
    },
  );
});

describe('where the list is reached from', () => {
  it("is a unit's home while the event holds its people, with the ordinary list one tap away", async () => {
    serve(UNIT, answerWith(), [OPEN_EVENT]);
    renderAt('/');

    expect(await rowOf(RECORDED.fullName)).toBeVisible();
    expect(screen.getByText(/หน้าแรกแสดงรายชื่อของ/)).toHaveTextContent(EVENT.name);
    // Named once: by the line above the list, which is also what says why it is here.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('รายชื่อในเหตุการณ์น้ำท่วม');
    expect(screen.getByRole('link', { name: /ดูรายชื่อคนในความดูแลทั้งหมด/ })).toHaveAttribute(
      'href',
      '/people',
    );
  });

  it("leaves a unit's home as it is while no event holds its people", async () => {
    const asked = serve(UNIT, answerWith(), [{ ...OPEN_EVENT, becomesHome: false }]);
    renderAt('/');

    expect(await screen.findByRole('heading', { name: 'คนในความดูแล' })).toBeVisible();
    expect(asked.some((address) => address.startsWith(LIST))).toBe(false);
  });
});
