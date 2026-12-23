import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';

/**
 * The Flood section and the declare screen (#27; Spec #2 stories 1–7, 11), with the API
 * faked at the fetch boundary, for presentation rules only. Synthetic Data only (ADR-0018).
 */

const EVENTS = '/api/modules/flood/events';

const me = (role: string, activatedModules = ['registry', 'flood']) => ({
  user: { userId: 'u-flood', displayName: 'สมชาย ทดสอบ' },
  roles: [role === 'service_unit_staff' ? { role, serviceUnitId: 'SU-SYN-01' } : { role }],
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules,
});
const DHO = me('district_health_office_staff');
const UNIT = me('service_unit_staff');

const OPEN = {
  eventId: 'e-open',
  name: 'น้ำท่วมสมมติ ธันวาคม',
  area: 'ต.สมมติหนึ่ง ทั้งตำบล',
  // 06:00 and 08:10 in Thailand.
  startedAt: '2026-12-14T23:00:00.000Z',
  declaredAt: '2026-12-15T01:10:00.000Z',
  declaredBy: 'สมหญิง ทดสอบ',
};
const CLOSED = {
  ...OPEN,
  eventId: 'e-closed',
  name: 'น้ำท่วมสมมติ ตุลาคม',
  area: 'ต.สมมติสอง ม.1 บ้านสมมติ',
  closedAt: '2026-12-01T05:00:00.000Z',
};

type Answer = () => Response | Promise<Response>;
const failure = (status: number, code: string, details?: unknown): Answer => {
  return () => Response.json({ error: { code, message: 'x', details } }, { status });
};

/** Fakes the API: each "METHOD path" answers as given, and what was sent is kept. */
function serve(session: unknown, answers: Record<string, Answer> = {}) {
  const sent: { to: string; body: unknown }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(
      new URL(input instanceof Request ? input.url : String(input), 'https://caremap.test'),
      init,
    );
    const { pathname } = new URL(request.url);
    const to = `${request.method} ${pathname}`;
    if (request.method === 'POST') sent.push({ to, body: await request.json() });
    const answer = answers[to];
    if (answer) return answer();
    if (pathname === '/api/me') return Response.json(session);
    if (pathname === '/api/open-events') return Response.json({ entries: [], incomplete: false });
    return Response.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 });
  });
  return sent;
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
  return queryClient;
}

const events = (over: object = {}): Answer => {
  return () => Response.json({ open: [], closed: [], mayDeclare: false, ...over });
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('The Flood section', () => {
  it('lists open and closed events apart, each with its area, times and who declared it', async () => {
    serve(UNIT, { [`GET ${EVENTS}`]: events({ open: [OPEN], closed: [CLOSED] }) });
    renderAt('/flood');

    expect(await screen.findByRole('heading', { name: 'น้ำท่วม', level: 1 })).toBeVisible();
    const open = await screen.findByRole('region', { name: 'เปิดอยู่' });
    expect(open).toHaveTextContent('น้ำท่วมสมมติ ธันวาคม');
    expect(open).toHaveTextContent('ต.สมมติหนึ่ง ทั้งตำบล');
    expect(open).toHaveTextContent(/เริ่ม 15.ธ\.ค\..2569 06:00.น\./);
    expect(open).toHaveTextContent(/ประกาศ 15.ธ\.ค\..2569 08:10.น\. โดย สมหญิง ทดสอบ/);
    expect(open).not.toHaveTextContent('ตุลาคม');
    const closed = screen.getByRole('region', { name: 'ปิดแล้ว' });
    expect(closed).toHaveTextContent('น้ำท่วมสมมติ ตุลาคม');
    expect(closed).toHaveTextContent(/ปิด 1.ธ\.ค\..2569 12:00.น\./);
  });

  it("opens an open event's page, and no page for a closed one", async () => {
    serve(UNIT, { [`GET ${EVENTS}`]: events({ open: [OPEN], closed: [CLOSED] }) });
    renderAt('/flood');

    expect(await screen.findByRole('link', { name: OPEN.name })).toHaveAttribute(
      'href',
      '/flood/events/e-open',
    );
    expect(screen.queryByRole('link', { name: CLOSED.name })).toBeNull();
  });

  it('says when no event is open and none is closed', async () => {
    serve(UNIT, { [`GET ${EVENTS}`]: events() });
    renderAt('/flood');

    const open = await screen.findByRole('region', { name: 'เปิดอยู่' });
    expect(open).toHaveTextContent('ไม่มีเหตุการณ์น้ำท่วมที่เปิดอยู่');
    expect(screen.getByRole('region', { name: 'ปิดแล้ว' })).toHaveTextContent('ยังไม่มีเหตุการณ์ที่ปิดแล้ว');
  });

  it('offers declaring only to someone the server says may declare', async () => {
    serve(DHO, { [`GET ${EVENTS}`]: events({ mayDeclare: true }) });
    renderAt('/flood');
    expect(await screen.findByRole('link', { name: 'ประกาศเหตุการณ์น้ำท่วม' })).toHaveAttribute(
      'href',
      '/flood/declare',
    );
  });

  it.each([
    ['Service Unit Staff', UNIT],
    ['District Health Office Staff who are no Event Coordinator', DHO],
  ])('shows %s the events with no declare control', async (_label, session) => {
    serve(session, { [`GET ${EVENTS}`]: events({ open: [OPEN] }) });
    renderAt('/flood');
    await screen.findByRole('region', { name: 'เปิดอยู่' });
    expect(screen.queryByRole('link', { name: 'ประกาศเหตุการณ์น้ำท่วม' })).toBeNull();
  });

  it('is in the navigation of staff who work with people, only while Activated', async () => {
    serve(UNIT, { [`GET ${EVENTS}`]: events() });
    renderAt('/flood');
    const navigation = await screen.findByRole('navigation');
    expect(within(navigation).getByRole('link', { name: 'น้ำท่วม' })).toBeVisible();
  });

  it('is nowhere while the Module is not Activated', async () => {
    serve(me('service_unit_staff', ['registry']));
    renderAt('/flood');
    const navigation = await screen.findByRole('navigation');
    expect(within(navigation).queryByRole('link', { name: 'น้ำท่วม' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'น้ำท่วม' })).toBeNull();
  });

  it('never shows an empty list when the events cannot be read', async () => {
    serve(UNIT, { [`GET ${EVENTS}`]: failure(503, 'UNAVAILABLE') });
    renderAt('/flood');
    expect(await screen.findByRole('alert')).toHaveTextContent('โหลดเหตุการณ์น้ำท่วมไม่สำเร็จ');
    expect(screen.queryByText('ไม่มีเหตุการณ์น้ำท่วมที่เปิดอยู่')).toBeNull();
  });

  // Characterization (9GotStory/care-map#199): as built with #27, before the PM2.5 page shared it.
  it.each([
    ['refused', 403, 'FORBIDDEN', 'บัญชีนี้ไม่มีสิทธิ์เปิดหน้านี้', false],
    ['failed', 500, 'INTERNAL_SERVER_ERROR', 'อ่านข้อมูลใหม่ไม่สำเร็จ', true],
  ])(
    'once reading again is %s, keeps the events only if they may still be seen',
    async (_l, status, code, said, kept) => {
      let answer = events({ open: [OPEN], mayDeclare: true });
      serve(DHO, { [`GET ${EVENTS}`]: () => answer() });
      const queryClient = renderAt('/flood');
      await screen.findByText(OPEN.name);

      answer = failure(status, code);
      await queryClient.refetchQueries({ queryKey: ['flood'] });

      expect(await screen.findByText(said)).toBeVisible();
      expect(screen.queryByText(OPEN.name) !== null).toBe(kept);
      expect(screen.queryByRole('link', { name: 'ประกาศเหตุการณ์น้ำท่วม' }) !== null).toBe(kept);
    },
  );
});

const OPTIONS = {
  subdistricts: [
    {
      code: '990101',
      name: 'สมมติหนึ่ง',
      villages: [
        { code: '99010101', villageNumber: 1, name: 'บ้านสมมติเหนือ' },
        { code: '99010102', villageNumber: 2, name: 'บ้านสมมติใต้' },
      ],
    },
    {
      code: '990102',
      name: 'สมมติสอง',
      villages: [
        { code: '99010201', villageNumber: 1, name: 'บ้านสมมติตะวันออก' },
        { code: '99010202', villageNumber: 2, name: 'บ้านสมมติตะวันตก' },
      ],
    },
    { code: '990103', name: 'สมมติสาม', villages: [] },
  ],
};
const PREVIEW = {
  area: 'ต.สมมติหนึ่ง ทั้งตำบล · ต.สมมติสอง ม.2 บ้านสมมติตะวันตก',
  people: 1014,
  enrolled: { people: 4, dwellings: 3 },
  dwellingsNotAssessed: 12,
  unassigned: 2,
  medicalDevice: { dependent: 3, notRecorded: 5 },
};
const NOBODY = {
  area: 'ต.สมมติหนึ่ง ทั้งตำบล',
  people: 0,
  enrolled: { people: 0, dwellings: 0 },
  dwellingsNotAssessed: 0,
  unassigned: 0,
  medicalDevice: { dependent: 0, notRecorded: 0 },
};

describe('declaring a Flood Event', () => {
  beforeEach(() => {
    // 15 December 2569, 08:10 in Thailand.
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-15T01:10:20.000Z') });
    // The test DOM has no layout to scroll.
    Element.prototype.scrollIntoView = vi.fn();
  });

  const answers = (over: Record<string, Answer> = {}) => ({
    [`GET ${EVENTS}`]: events({ mayDeclare: true }),
    [`GET ${EVENTS}/area-options`]: () => Response.json(OPTIONS),
    [`POST ${EVENTS}/preview`]: () => Response.json(PREVIEW),
    [`POST ${EVENTS}`]: () => Response.json({ eventId: 'e-new' }, { status: 201 }),
    ...over,
  });

  const typeName = async (user: ReturnType<typeof userEvent.setup>) =>
    user.type(await screen.findByLabelText('ชื่อเหตุการณ์'), 'น้ำท่วมสมมติ');
  const whole = (name: string) =>
    screen.findByRole('checkbox', { name: new RegExp(`ต\\.${name}`) });
  const previewButton = () => screen.findByRole('button', { name: 'ดูตัวอย่างพื้นที่' });
  const confirm = () => screen.findByRole('button', { name: 'ยืนยันประกาศ' });
  const counts = () => screen.findByRole('region', { name: 'ในพื้นที่นี้' });

  it('previews the area, then declares it from now by default, and says so on the list', async () => {
    const sent = serve(DHO, answers());
    const user = userEvent.setup();
    renderAt('/flood/declare');

    await typeName(user);
    await user.click(await whole('สมมติหนึ่ง'));
    await user.click(screen.getByRole('button', { name: /เลือกรายหมู่บ้าน ต\.สมมติสอง/ }));
    await user.click(screen.getByRole('checkbox', { name: /ม\.2 บ้านสมมติตะวันตก/ }));
    expect(screen.queryByRole('button', { name: 'ยืนยันประกาศ' })).toBeNull();
    await user.click(await previewButton());

    const seen = await counts();
    expect(seen).toHaveTextContent(PREVIEW.area);
    expect(seen).toHaveTextContent(/คนในทะเบียน 1,014 คน/);
    expect(seen).toHaveTextContent(/อยู่ในโมดูลน้ำท่วม 4 คน 3 หลัง/);
    expect(seen).toHaveTextContent(/บ้านยังไม่ประเมิน 12 หลัง/);
    expect(seen).toHaveTextContent(/ไม่มีหน่วยรับผิดชอบ 2 คน/);
    expect(seen).toHaveTextContent(/พึ่งพาอุปกรณ์ทางการแพทย์ 3 คน/);
    expect(seen).toHaveTextContent(/ยังไม่บันทึกอุปกรณ์ 5 คน/);
    await user.click(await confirm());

    expect(await screen.findByText('ประกาศ “น้ำท่วมสมมติ” แล้ว')).toBeVisible();
    const area = { subdistrictCodes: ['990101'], villageCodes: ['99010202'] };
    expect(sent).toEqual([
      { to: `POST ${EVENTS}/preview`, body: area },
      {
        to: `POST ${EVENTS}`,
        body: { name: 'น้ำท่วมสมมติ', startedAt: '2026-12-15T01:10:00.000Z', area },
      },
    ]);
  });

  it('asks for a new preview once the area changes, and again when it is changed back', async () => {
    const sent = serve(DHO, answers());
    const user = userEvent.setup();
    renderAt('/flood/declare');
    await typeName(user);
    await user.click(await whole('สมมติหนึ่ง'));
    await user.click(await previewButton());
    await confirm();

    await user.click(await whole('สมมติสอง'));
    expect(screen.queryByRole('button', { name: 'ยืนยันประกาศ' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'ในพื้นที่นี้' })).toBeNull();
    // The counts of a while ago are not the counts of now, even of the same area.
    await user.click(await whole('สมมติสอง'));
    expect(screen.queryByRole('button', { name: 'ยืนยันประกาศ' })).toBeNull();

    await user.click(await whole('สมมติสอง'));
    await user.click(await previewButton());
    await user.click(await confirm());
    await screen.findByText('ประกาศ “น้ำท่วมสมมติ” แล้ว');
    const both = { subdistrictCodes: ['990101', '990102'], villageCodes: [] };
    expect(sent.slice(1)).toMatchObject([{ body: both }, { body: { area: both } }]);
  });

  it('previews the new area at once when the area changes while a preview is on its way', async () => {
    const waiting: ((answer: Response) => void)[] = [];
    const onItsWay = () => new Promise<Response>((resolve) => waiting.push(resolve));
    serve(DHO, answers({ [`POST ${EVENTS}/preview`]: onItsWay }));
    const user = userEvent.setup();
    renderAt('/flood/declare');
    await typeName(user);
    await user.click(await whole('สมมติหนึ่ง'));
    await user.click(await previewButton());
    await waitFor(() => expect(waiting).toHaveLength(1));

    await user.click(await whole('สมมติสอง'));
    await user.click(await previewButton());
    await waitFor(() => expect(waiting).toHaveLength(2));

    // The later answer is the one shown, whichever arrives last.
    waiting[1]?.(Response.json({ ...PREVIEW, people: 77 }));
    expect(await counts()).toHaveTextContent('คนในทะเบียน 77 คน');
    waiting[0]?.(Response.json({ ...PREVIEW, people: 11 }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await counts()).toHaveTextContent('คนในทะเบียน 77 คน');
  });

  it.each([
    ['some devices are not recorded', 5, /พึ่งพาอุปกรณ์ทางการแพทย์ ยังไม่มีที่บันทึกไว้/],
    ['every answer is recorded', 0, /พึ่งพาอุปกรณ์ทางการแพทย์ 0 คน/],
  ])(
    'counts nobody dependent on a device as it is known: %s',
    async (_label, notRecorded, said) => {
      const answer = { ...PREVIEW, medicalDevice: { dependent: 0, notRecorded } };
      serve(DHO, answers({ [`POST ${EVENTS}/preview`]: () => Response.json(answer) }));
      const user = userEvent.setup();
      renderAt('/flood/declare');
      await typeName(user);
      await user.click(await whole('สมมติหนึ่ง'));
      await user.click(await previewButton());
      expect(await counts()).toHaveTextContent(said);
    },
  );

  it('never lets an area with nobody registered, or nobody enrolled, read as nobody at risk', async () => {
    let answer: object = NOBODY;
    serve(DHO, answers({ [`POST ${EVENTS}/preview`]: () => Response.json(answer) }));
    const user = userEvent.setup();
    renderAt('/flood/declare');
    await typeName(user);
    await user.click(await whole('สมมติหนึ่ง'));
    await user.click(await previewButton());

    const empty = await counts();
    expect(empty).toHaveTextContent('ยังไม่มีคนในทะเบียนที่อยู่ในพื้นที่นี้');
    expect(empty).toHaveTextContent('ไม่ได้แปลว่าไม่มีคนเสี่ยง');
    expect(empty).toHaveTextContent('จึงยังไม่รู้ว่ามีบ้านที่ยังไม่ประเมินกี่หลัง');
    expect(empty).not.toHaveTextContent(/\b0\b/);

    answer = { ...PREVIEW, enrolled: { people: 0, dwellings: 0 } };
    await user.click(await whole('สมมติสอง'));
    await user.click(await previewButton());
    const none = await counts();
    expect(none).toHaveTextContent('อยู่ในโมดูลน้ำท่วม ยังไม่มีใครอยู่');
    expect(none).toHaveTextContent(/บ้านยังไม่ประเมิน 12 หลัง/);
  });

  it('chooses no area from a subdistrict whose villages are not recorded', async () => {
    serve(DHO, answers());
    renderAt('/flood/declare');
    expect(await whole('สมมติสาม')).toBeDisabled();
    expect(screen.getByText('ยังไม่บันทึกหมู่บ้าน')).toBeVisible();
  });

  it('says everything that is missing at the first press, before anything is sent', async () => {
    const sent = serve(DHO, answers());
    const user = userEvent.setup();
    renderAt('/flood/declare');
    await user.click(await previewButton());

    const summary = await screen.findByRole('alert');
    await waitFor(() => expect(summary).toHaveFocus());
    expect(summary).toHaveTextContent('ยังประกาศไม่ได้ แก้ 2 รายการนี้ก่อน');
    expect(summary).toHaveTextContent('ชื่อเหตุการณ์: ยังไม่ได้กรอก');
    expect(summary).toHaveTextContent('พื้นที่: ยังไม่ได้เลือก');
    expect(sent).toEqual([]);
  });

  it('leads from a missing area to the first subdistrict that can be chosen', async () => {
    const [one, two, withoutVillages] = OPTIONS.subdistricts;
    const reordered = { subdistricts: [withoutVillages, one, two] };
    serve(DHO, answers({ [`GET ${EVENTS}/area-options`]: () => Response.json(reordered) }));
    const user = userEvent.setup();
    renderAt('/flood/declare');
    await user.click(await previewButton());
    await user.click(await screen.findByRole('link', { name: /พื้นที่: ยังไม่ได้เลือก/ }));
    const area = await whole('สมมติหนึ่ง');
    await waitFor(() => expect(area).toHaveFocus());
  });

  it('declares only from its button: Enter in a field after the preview sends nothing', async () => {
    const sent = serve(DHO, answers());
    const user = userEvent.setup();
    renderAt('/flood/declare');
    await typeName(user);
    await user.click(await whole('สมมติหนึ่ง'));
    await user.click(await previewButton());
    await confirm();

    await user.type(screen.getByLabelText('ชื่อเหตุการณ์'), ' สอง{Enter}');

    expect(sent.map(({ to }) => to)).toEqual([`POST ${EVENTS}/preview`]);
    // What will be declared is restated as it stands, beside the button that declares it.
    const seen = await counts();
    expect(seen).toHaveTextContent('น้ำท่วมสมมติ สอง');
    expect(seen).toHaveTextContent(/เริ่ม 15.ธ\.ค\..2569 08:10.น\./);
    expect(seen).toHaveTextContent('ทุกคนที่เข้าใช้ระบบจะเห็นเหตุการณ์นี้ทันที');
  });

  it('takes an earlier start in Buddhist Era dates and 24-hour time, and refuses a later one', async () => {
    const sent = serve(DHO, answers());
    const user = userEvent.setup();
    renderAt('/flood/declare');
    await typeName(user);
    await user.click(await whole('สมมติหนึ่ง'));
    expect(screen.getByLabelText('ปี (พ.ศ.)')).toHaveValue('2569');
    const time = screen.getByLabelText('เวลา');
    expect(time).toHaveValue('08:10');
    for (const [typed, problem] of [
      ['08:11', 'เวลา: ต้องไม่เลยเวลานี้'],
      ['25:00', 'เวลา: กรอกเป็นเวลา 24 ชั่วโมง เช่น 20:30'],
    ] as const) {
      await user.clear(time);
      await user.type(time, typed);
      await user.click(await previewButton());
      expect(await screen.findByRole('alert')).toHaveTextContent(problem);
    }
    expect(sent).toEqual([]);

    const day = screen.getByLabelText('วัน');
    await user.clear(day);
    await user.type(day, '16');
    await user.clear(time);
    await user.type(time, '00:05');
    await user.click(await previewButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('วันที่เริ่ม: ต้องไม่เลยวันนี้');
    expect(sent).toEqual([]);

    await user.clear(day);
    await user.type(day, '14');
    // As Thai staff write it, or without any mark from a number pad.
    await user.clear(time);
    await user.type(time, '2230');
    await user.click(await previewButton());
    await user.click(await confirm());
    await screen.findByText('ประกาศ “น้ำท่วมสมมติ” แล้ว');
    expect(sent.at(-1)?.body).toMatchObject({ startedAt: '2026-12-14T15:30:00.000Z' });
  });

  it('names the open event an area overlaps, at the preview', async () => {
    const overlap = failure(409, 'AREA_OVERLAPS', { events: ['น้ำท่วมแรก'] });
    serve(DHO, answers({ [`POST ${EVENTS}/preview`]: overlap }));
    const user = userEvent.setup();
    renderAt('/flood/declare');
    await typeName(user);
    await user.click(await whole('สมมติหนึ่ง'));
    await user.click(await previewButton());

    const refused = await screen.findByRole('group', { name: 'ดูตัวอย่างพื้นที่ไม่ได้' });
    expect(refused).toHaveTextContent('พื้นที่ทับกับเหตุการณ์ที่เปิดอยู่ “น้ำท่วมแรก” เอาหมู่บ้านที่ซ้ำออกก่อน');
    await waitFor(() => expect(refused).toHaveFocus());
    expect(refused).toHaveAccessibleDescription(/“น้ำท่วมแรก”/);
    expect(screen.queryByRole('button', { name: 'ยืนยันประกาศ' })).toBeNull();
  });

  it('claims no lost save when the sign-in expires at the preview, which saves nothing', async () => {
    serve(DHO, answers({ [`POST ${EVENTS}/preview`]: failure(401, 'SESSION_EXPIRED') }));
    const user = userEvent.setup();
    renderAt('/flood/declare');
    await typeName(user);
    await user.click(await whole('สมมติหนึ่ง'));
    await user.click(await previewButton());

    expect(await screen.findByText('การเข้าสู่ระบบหมดอายุแล้ว')).toBeVisible();
    expect(screen.queryByText(/ยังไม่ได้บันทึก/)).toBeNull();
  });

  it('can ask again for a preview that got no answer', async () => {
    let answer: Answer = () => Promise.reject(new TypeError('network'));
    serve(DHO, answers({ [`POST ${EVENTS}/preview`]: () => answer() }));
    const user = userEvent.setup();
    renderAt('/flood/declare');
    await typeName(user);
    await user.click(await whole('สมมติหนึ่ง'));
    await user.click(await previewButton());
    expect(await screen.findByRole('group', { name: 'ดูตัวอย่างพื้นที่ไม่ได้' })).toHaveTextContent(
      'ไม่ได้รับคำตอบจากระบบ ลองอีกครั้ง',
    );

    answer = () => Response.json(PREVIEW);
    await user.click(await previewButton());
    expect(await confirm()).toBeVisible();
    expect(screen.queryByRole('group', { name: 'ดูตัวอย่างพื้นที่ไม่ได้' })).toBeNull();
  });

  it.each([
    [
      'an overlap declared meanwhile',
      failure(409, 'AREA_OVERLAPS', { events: ['น้ำท่วมแรก'] }),
      'พื้นที่ทับกับเหตุการณ์ที่เปิดอยู่ “น้ำท่วมแรก”',
    ],
    ['an Audit Log that is down', failure(503, 'AUDIT_UNAVAILABLE'), 'ระบบบันทึกการตรวจสอบไม่พร้อม'],
    [
      'a start the server finds too late',
      failure(422, 'START_IN_FUTURE'),
      'เวลาเริ่มเลยเวลาปัจจุบันของระบบ',
    ],
    [
      'no answer',
      () => Promise.reject(new TypeError('network')),
      'ไม่ได้รับคำตอบจากระบบ',
      'ยังไม่แน่ใจว่าบันทึกแล้ว',
    ],
  ])(
    'keeps everything entered when the declaration fails: %s',
    async (_label, answer, reason, title = 'ยังไม่ได้บันทึก') => {
      serve(DHO, answers({ [`POST ${EVENTS}`]: answer }));
      const user = userEvent.setup();
      renderAt('/flood/declare');
      await typeName(user);
      const time = screen.getByLabelText('เวลา');
      await user.clear(time);
      await user.type(time, '07:30');
      await user.click(await whole('สมมติหนึ่ง'));
      await user.click(await previewButton());
      await user.click(await confirm());

      const failed = await screen.findByRole('group', { name: title });
      expect(failed).toHaveTextContent(reason);
      await waitFor(() => expect(failed).toHaveFocus());
      expect(screen.getByLabelText('ชื่อเหตุการณ์')).toHaveValue('น้ำท่วมสมมติ');
      expect(screen.getByLabelText('วัน')).toHaveValue('15');
      expect(time).toHaveValue('07:30');
      expect(await whole('สมมติหนึ่ง')).toBeChecked();
      expect(await confirm()).toBeVisible();
    },
  );

  it('can be left without declaring', async () => {
    serve(DHO, answers());
    const user = userEvent.setup();
    renderAt('/flood/declare');
    await user.click(await screen.findByRole('link', { name: 'ยกเลิก' }));
    expect(await screen.findByRole('region', { name: 'เปิดอยู่' })).toBeVisible();
  });

  it.each([
    ['Service Unit Staff', UNIT],
    ['anyone while the Module is not Activated', me('district_health_office_staff', ['registry'])],
  ])('is no page for %s', async (_label, session) => {
    serve(session, answers());
    renderAt('/flood/declare');
    await screen.findByRole('navigation');
    expect(screen.queryByRole('heading', { name: 'ประกาศเหตุการณ์น้ำท่วม' })).toBeNull();
    expect(screen.queryByLabelText('ชื่อเหตุการณ์')).toBeNull();
  });

  it('opens no form for an account the server refuses', async () => {
    serve(DHO, answers({ [`GET ${EVENTS}/area-options`]: failure(403, 'FORBIDDEN') }));
    renderAt('/flood/declare');
    expect(await screen.findByText(/เฉพาะผู้ประสานเหตุการณ์ภัย/)).toBeVisible();
    expect(screen.queryByLabelText('ชื่อเหตุการณ์')).toBeNull();
  });
});
