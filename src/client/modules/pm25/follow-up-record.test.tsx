import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';

/**
 * Recording a follow-up from an episode's follow-up list (#47; Spec #3 stories 40 and 44–55),
 * with the API faked at the fetch boundary, for presentation rules only. Synthetic Data only
 * (ADR-0018).
 */

const EPISODE = '/api/modules/pm25/episodes/ep-1';
const LIST = `${EPISODE}/people`;
const RECORD = `${EPISODE}/follow-ups`;
const OPTIONS = '/api/modules/pm25/follow-up-options';

const UNIT = {
  user: { userId: 'u-follow-up', displayName: 'สมชาย ทดสอบ' },
  roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['registry', 'pm25'],
};

const CONFIRMED = {
  episodeId: 'ep-1',
  status: 'confirmed',
  name: 'ฝุ่นสมมติ ธันวาคม',
  area: 'ต.สมมติหนึ่ง',
  subdistrictCodes: ['990101'],
  proposedAt: '2026-12-15T03:05:00.000Z',
  decidedAt: '2026-12-15T04:30:00.000Z',
  decidedBy: 'สมหญิง ทดสอบ',
  dismissalReason: null,
  triggers: [],
  rules: {
    version: 'episode-rules-synthetic-1',
    synthetic: true,
    startStatement: 'ค่าเฉลี่ย 1 ชั่วโมงล่าสุดถึง 33.3 มคก./ลบ.ม.',
    endStatement: 'ยังไม่ประเมิน',
  },
  decision: null,
  areaHistory: [],
  adjustment: null,
};

const UNIT_A = { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.สมมติเอ' };
const FULL_NAME = 'นางบัวเรียน สมมุติ';

const PERSON = {
  handle: 'h-person',
  personKey: 'm-person',
  fullName: FULL_NAME,
  age: { years: 82, basis: 'date' },
  residence: {
    village: { code: '99010101', villageNumber: 1, name: 'บ้านสมมติเหนือ' },
    subdistrictName: 'สมมติหนึ่ง',
    locationState: 'none',
  },
  responsibleUnit: UNIT_A,
  medicalDeviceDependency: { state: 'recorded', devices: ['oxygen_concentrator'] },
  contactNumbers: ['0810000145'],
  caregiver: { state: 'not_recorded' },
  followUp: { state: 'not_followed_up', last: null },
  dataQualityReviews: [],
};

const counts = (notFollowedUp: number, pending: number, followed: number, unreachable: number) => ({
  not_followed_up: notFollowedUp,
  referral_pending: pending,
  followed_up: followed,
  unreachable,
});

const listing = (over: object = {}) => ({
  episode: { episodeId: 'ep-1', name: CONFIRMED.name, area: CONFIRMED.area },
  guidance: null,
  people: [PERSON],
  map: { places: [], unplacedDwellings: 1 },
  page: 1,
  pageSize: 50,
  total: 1,
  withoutResidence: 0,
  progress: [{ unit: UNIT_A, inArea: counts(1, 0, 0, 0), withoutResidence: 0 }],
  loadedAt: '2026-12-16T05:00:00.000Z',
  ...over,
});

const OFFERED = {
  lists: { version: 'follow-up-lists-synthetic-1', synthetic: true },
  advice: [
    { code: 'stay_indoors', label: 'อยู่ในอาคาร ปิดประตูหน้าต่าง' },
    { code: 'wear_mask', label: 'สวมหน้ากากเมื่อออกนอกอาคาร' },
  ],
  measures: [{ code: 'masks', label: 'แจกหน้ากาก' }],
  referralOutcomes: [{ code: 'attended', label: 'ได้รับบริการแล้ว' }],
  destinations: [
    { serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.สมมติเอ' },
    { serviceUnitId: 'SU-SYN-H', name: 'รพ.สมมติ' },
  ],
  screening: null,
};

/** The stamp the server answers with: the follow-up just saved, made at 12:40 Thai time. */
const standing = (state: string, result: string, channel = 'phone') => ({
  followUp: {
    state,
    last: {
      result,
      channel,
      recorded: {
        effectiveAt: '2026-12-16T05:40:00.000Z',
        enteredAt: '2026-12-16T05:40:00.000Z',
        by: 'สมชาย ทดสอบ',
        organization: { kind: 'unit', name: 'รพ.สต.สมมติเอ' },
      },
    },
  },
});

const refusal = (code: string, status: number) =>
  Response.json({ error: { code, message: 'x' } }, { status });

/** No Protection Action yet: its section is tested in protection.test.tsx. */
const NO_PROTECTION = {
  types: [],
  actions: [],
  totals: [],
  subdistricts: [],
  recorder: { kind: 'unit', name: 'รพ.สต.สมมติเอ' },
};

/** Fakes the API, and keeps every follow-up sent to be recorded. */
function serve({
  options = OFFERED,
  record = (): unknown => standing('unreachable', 'unreachable'),
}: { options?: unknown; record?: (body: Record<string, unknown>) => unknown } = {}) {
  const sent: Record<string, unknown>[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = input instanceof Request ? input : undefined;
    const url = new URL(request?.url ?? String(input), 'https://caremap.test');
    const method = request?.method ?? init?.method ?? 'GET';
    const read = async () =>
      JSON.parse(request ? await request.text() : String(init?.body)) as Record<string, unknown>;
    const answer = async () => {
      if (url.pathname === '/api/me') return UNIT;
      if (url.pathname === '/api/open-events') return { entries: [], incomplete: false };
      if (url.pathname === EPISODE) return CONFIRMED;
      if (url.pathname === LIST) return listing();
      if (url.pathname === `${EPISODE}/protection-actions`) return NO_PROTECTION;
      if (url.pathname === OPTIONS) return options;
      if (url.pathname === RECORD && method === 'POST') {
        const body = await read();
        sent.push(body);
        return record(body);
      }
      return refusal('NOT_FOUND', 404);
    };
    const body = await answer();
    return body instanceof Response ? body : Response.json(body, { status: 201 });
  });
  return sent;
}

function renderEpisode() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/pm25/episodes/ep-1']}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const stampOf = (name = FULL_NAME) =>
  screen.findByRole('button', { name: new RegExp(`^บันทึกการติดตามของ${name}`) });
const panel = () => screen.findByRole('dialog', { name: 'บันทึกการติดตาม' });

beforeEach(() => {
  // The test DOM has no layout to scroll.
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('recording a follow-up from the list (Spec #3 stories 44 and 45)', () => {
  it('records an unreachable attempt in three taps, and the stamp and the counts follow it', async () => {
    const sent = serve();
    const user = userEvent.setup();
    renderEpisode();

    const stamp = await stampOf();
    expect(stamp).toHaveAccessibleName(`บันทึกการติดตามของ${FULL_NAME} ตอนนี้: ยังไม่ได้ติดตาม`);
    await user.click(stamp);
    const sheet = await panel();
    expect(within(sheet).getByText(`${FULL_NAME} · ม.1 บ้านสมมติเหนือ`)).toBeVisible();
    expect(within(sheet).getByText('ข้อมูลสมมติ')).toBeVisible();
    await user.click(within(sheet).getByRole('radio', { name: 'โทรศัพท์' }));
    await user.click(within(sheet).getByRole('radio', { name: 'ติดต่อไม่ได้' }));
    // An attempt that reached nobody gave nobody advice.
    expect(within(sheet).queryByRole('group', { name: /คำแนะนำ/ })).toBeNull();
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toEqual([
      {
        record: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
        person: 'h-person',
        channel: 'phone',
        result: 'unreachable',
      },
    ]);
    const after = await stampOf();
    expect(after).toHaveAccessibleName(`บันทึกการติดตามของ${FULL_NAME} ตอนนี้: ติดต่อไม่ได้`);
    await waitFor(() => expect(after).toHaveFocus());
    // What stands now and when: 12:40 Thai time, as the server answered.
    expect(screen.getByText(/^บันทึกแล้ว: ติดต่อไม่ได้ เมื่อ .*12:40\s?น\.$/)).toBeVisible();
    const sums = screen.getByRole('list', { name: 'ความคืบหน้ารวม' });
    expect(
      within(sums)
        .getAllByRole('listitem')
        .map(({ textContent }) => textContent),
    ).toEqual([
      'ยังไม่ได้ติดตาม 0 คน',
      'ส่งต่อแล้ว รอผล 0 คน',
      'ติดตามแล้ว 0 คน',
      'ติดต่อไม่ได้ 1 คน',
      'รวม 1 คน',
    ]);
  });
});

/** Opens the panel from the stamp, and chooses how and with what result. */
async function opened(
  user: ReturnType<typeof userEvent.setup>,
  result: string,
  channel = 'โทรศัพท์',
) {
  await user.click(await stampOf());
  const sheet = await panel();
  await user.click(within(sheet).getByRole('radio', { name: channel }));
  await user.click(within(sheet).getByRole('radio', { name: result }));
  return sheet;
}

describe('a follow-up that reached the Person (Spec #3 stories 46–48)', () => {
  it('records advice and measures from the declared lists, and a referral elsewhere in the only words typed', async () => {
    const sent = serve({ record: () => standing('referral_pending', 'reached', 'home_visit') });
    const user = userEvent.setup();
    renderEpisode();

    const sheet = await opened(user, 'ติดต่อได้', 'เยี่ยมบ้าน');
    await user.click(
      await within(sheet).findByRole('checkbox', { name: 'อยู่ในอาคาร ปิดประตูหน้าต่าง' }),
    );
    await user.click(within(sheet).getByRole('checkbox', { name: 'แจกหน้ากาก' }));
    expect(within(sheet).getByText('รายการสมมติ ใช้กับข้อมูลจำลองเท่านั้น')).toBeVisible();
    // Nothing to type until a destination elsewhere is chosen.
    expect(within(sheet).queryByRole('textbox', { name: 'ระบุปลายทาง' })).toBeNull();
    await user.click(within(sheet).getByRole('radio', { name: 'ที่อื่น' }));
    await user.type(within(sheet).getByRole('textbox', { name: 'ระบุปลายทาง' }), 'คลินิกสมมติ');
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toEqual([
      {
        record: expect.any(String) as string,
        person: 'h-person',
        channel: 'home_visit',
        result: 'reached',
        advice: ['stay_indoors'],
        measures: ['masks'],
        referral: { kind: 'other', description: 'คลินิกสมมติ' },
      },
    ]);
    expect(await stampOf()).toHaveAccessibleName(`บันทึกการติดตามของ${FULL_NAME} ตอนนี้: ส่งต่อแล้ว รอผล`);
  });

  it('refers to a Service Unit or hospital of master data chosen by name, and asks for one first', async () => {
    const sent = serve({ record: () => standing('referral_pending', 'reached') });
    const user = userEvent.setup();
    renderEpisode();

    const sheet = await opened(user, 'ติดต่อได้');
    await user.click(await within(sheet).findByRole('radio', { name: 'หน่วยบริการหรือโรงพยาบาล' }));
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));
    const destination = within(sheet).getByRole('combobox', { name: 'ปลายทาง' });
    expect(destination).toHaveAccessibleDescription('ยังไม่ได้เลือก');
    expect(destination).toHaveFocus();
    expect(sent).toEqual([]);
    await user.selectOptions(destination, 'รพ.สมมติ');
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      result: 'reached',
      advice: [],
      measures: [],
      referral: { kind: 'service_unit', serviceUnitId: 'SU-SYN-H' },
    });
  });

  it('says no Warning-sign Screening is approved, and asks none (OI-26)', async () => {
    serve();
    const user = userEvent.setup();
    renderEpisode();

    const sheet = await opened(user, 'ติดต่อได้');
    expect(
      await within(sheet).findByText('ยังไม่มีชุดคำถามคัดกรองสัญญาณเตือนที่อนุมัติ จึงยังบันทึกส่วนนี้ไม่ได้'),
    ).toBeVisible();
    expect(within(sheet).queryByRole('group', { name: /คัดกรอง/ })).toBeNull();
  });

  it('asks every approved screening item, and records the answers keyed to their version', async () => {
    const screening = {
      version: 'screening-synthetic-test',
      synthetic: true,
      items: [
        { code: 'item_a', label: 'ข้อสมมติหนึ่ง' },
        { code: 'item_b', label: 'ข้อสมมติสอง' },
      ],
    };
    const sent = serve({
      options: { ...OFFERED, screening },
      record: () => standing('followed_up', 'reached'),
    });
    const user = userEvent.setup();
    renderEpisode();

    const sheet = await opened(user, 'ติดต่อได้');
    const first = await within(sheet).findByRole('group', { name: 'ข้อสมมติหนึ่ง' });
    await user.click(within(first).getByRole('radio', { name: 'ใช่' }));
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));
    const second = within(sheet).getByRole('group', { name: 'ข้อสมมติสอง' });
    expect(second).toHaveAccessibleDescription('ตอบให้ครบทุกข้อ');
    expect(sent).toEqual([]);
    await user.click(within(second).getByRole('radio', { name: 'ไม่ใช่' }));
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      screening: {
        version: 'screening-synthetic-test',
        answers: [
          { item: 'item_a', answer: 'yes' },
          { item: 'item_b', answer: 'no' },
        ],
      },
    });
  });

  it('says so where no lists are in force, and still records how and with what result', async () => {
    const sent = serve({
      options: { ...OFFERED, lists: null, advice: [], measures: [], referralOutcomes: [] },
      record: () => standing('followed_up', 'reached'),
    });
    const user = userEvent.setup();
    renderEpisode();

    const sheet = await opened(user, 'ติดต่อได้');
    expect(
      await within(sheet).findByText('ยังไม่มีรายการคำแนะนำและสิ่งที่มอบให้ที่อนุมัติ จึงยังบันทึกส่วนนี้ไม่ได้'),
    ).toBeVisible();
    expect(within(sheet).queryByRole('checkbox')).toBeNull();
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ result: 'reached', advice: [], measures: [] });
  });
});

describe('saving a follow-up (Spec #3 stories 50 and 53)', () => {
  it('sends the time it took place once it is changed, and none while it is now', async () => {
    const sent = serve();
    const user = userEvent.setup();
    renderEpisode();

    const sheet = await opened(user, 'ติดต่อไม่ได้');
    const time = within(sheet).getByRole('textbox', { name: 'เวลา' });
    await user.clear(time);
    await user.type(time, '00:01');
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => expect(sent).toHaveLength(1));
    // Midnight in Thailand is 17:00 of the day before in UTC.
    expect(sent[0]?.effectiveAt).toMatch(/T17:01:00(\.000)?Z$/);
  });

  it('says nothing was saved and why, keeps every choice, and records once when saved again', async () => {
    let refused = true;
    const sent = serve({
      record: () =>
        refused ? refusal('AUDIT_UNAVAILABLE', 503) : standing('unreachable', 'unreachable'),
    });
    const user = userEvent.setup();
    renderEpisode();

    const sheet = await opened(user, 'ติดต่อไม่ได้');
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));

    const failure = await within(sheet).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    await waitFor(() => expect(failure).toHaveFocus());
    expect(failure).toHaveTextContent('ระบบบันทึกการตรวจสอบไม่พร้อม');
    expect(within(sheet).getByRole('radio', { name: 'โทรศัพท์' })).toBeChecked();
    expect(within(sheet).getByRole('radio', { name: 'ติดต่อไม่ได้' })).toBeChecked();
    refused = false;
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toHaveLength(2);
    // The same follow-up, by the same ID: the server records it once.
    expect(sent[1]?.record).toBe(sent[0]?.record);
  });

  it('says a save that got no answer may have happened, and that saving again records it once', async () => {
    serve({
      // The answer never comes back.
      record: () => {
        throw new TypeError('Failed to fetch');
      },
    });
    const user = userEvent.setup();
    renderEpisode();

    const sheet = await opened(user, 'ติดต่อไม่ได้');
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));

    const failure = await within(sheet).findByRole('group', { name: 'ยังไม่แน่ใจว่าบันทึกแล้ว' });
    expect(failure).toHaveTextContent('กดบันทึกอีกครั้งได้ ระบบจะบันทึกเพียงครั้งเดียว');
  });
});
