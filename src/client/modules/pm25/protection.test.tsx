import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { DISTRICT_HEALTH_OFFICE } from '@/test/district-health-office';

/**
 * Area-based Protection on an open episode's page (#49; Spec #3 stories 63–70), with the API
 * faked at the fetch boundary, for presentation rules only. Synthetic Data only (ADR-0018).
 */

const EPISODE = '/api/modules/pm25/episodes/ep-1';
const PROTECTION = `${EPISODE}/protection-actions`;

const UNIT = {
  user: { userId: 'u-protection', displayName: 'สมชาย ทดสอบ' },
  roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
  permissionSets: [],
  syntheticDataLabel: true,
  districtHealthOffice: DISTRICT_HEALTH_OFFICE,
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

/** Nobody of this unit is followed up in the area, so the list stays out of the way. */
const NOBODY = {
  episode: { episodeId: 'ep-1', name: CONFIRMED.name, area: CONFIRMED.area },
  guidance: null,
  people: [],
  map: { places: [], unplacedDwellings: 0 },
  page: 1,
  pageSize: 50,
  total: 0,
  withoutResidence: 0,
  progress: [],
  loadedAt: '2026-12-16T05:00:00.000Z',
};

const ONE = { code: '990101', name: 'สมมติหนึ่ง' };
const TWO = { code: '990102', name: 'สมมติสอง' };
const OFFICE = { kind: 'district_health_office' };
const UNIT_A = { kind: 'unit', name: 'รพ.สต.สมมติเอ' };

const WARNING = { type: 'volunteer_warning', label: 'แจ้งเตือนผ่าน อสม.', unit: 'หมู่บ้าน' };
const MASKS = { type: 'masks', label: 'แจกหน้ากาก', unit: 'ชิ้น' };
const ROOMS = { type: 'clean_air_room', label: 'เปิดห้องปลอดฝุ่น', unit: 'ห้อง' };
const SPEAKER = { type: 'loudspeaker', label: 'ประกาศเสียงตามสาย', unit: 'ครั้ง' };

const stamp = (organization: object, effectiveAt = '2026-12-16T03:00:00.000Z') => ({
  effectiveAt,
  enteredAt: '2026-12-16T05:00:00.000Z',
  by: 'สมชาย ทดสอบ',
  organization,
});

const EMPTY = {
  types: [WARNING, MASKS, ROOMS, SPEAKER].map(({ type, ...rest }) => ({ code: type, ...rest })),
  actions: [] as object[],
  totals: [] as object[],
  subdistricts: [
    { ...TWO, inArea: false },
    { ...ONE, inArea: true },
  ],
  recorder: UNIT_A,
};

const DONE = {
  ...EMPTY,
  actions: [
    { subdistrict: ONE, ...MASKS, quantity: 1200, recorded: stamp(UNIT_A) },
    { subdistrict: ONE, ...MASKS, quantity: 300, recorded: stamp(UNIT_A) },
    { subdistrict: ONE, ...WARNING, quantity: 4, recorded: stamp(OFFICE) },
    { subdistrict: TWO, ...ROOMS, quantity: 2, recorded: stamp(UNIT_A) },
  ],
  totals: [
    { subdistrict: ONE, ...WARNING, quantity: 4, organization: OFFICE },
    { subdistrict: ONE, ...MASKS, quantity: 1500, organization: UNIT_A },
    { subdistrict: TWO, ...ROOMS, quantity: 2, organization: UNIT_A },
  ],
};

const refusal = (code: string, status: number) =>
  Response.json({ error: { code, message: 'x' } }, { status });

/** Fakes the API, and keeps every Protection Action sent to be recorded. */
function serve({
  protection = () => EMPTY,
  record = (): unknown => refusal('NOT_FOUND', 404),
  episode = CONFIRMED,
}: {
  protection?: () => unknown;
  record?: (body: Record<string, unknown>) => unknown;
  episode?: object;
} = {}) {
  const sent: Record<string, unknown>[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = input instanceof Request ? input : undefined;
    const url = new URL(request?.url ?? String(input), 'https://caremap.test');
    const method = request?.method ?? init?.method ?? 'GET';
    const answer = async () => {
      if (url.pathname === '/api/me') return UNIT;
      if (url.pathname === '/api/open-events') return { entries: [], incomplete: false };
      if (url.pathname === EPISODE) return episode;
      if (url.pathname === `${EPISODE}/people`) return NOBODY;
      if (url.pathname === PROTECTION && method === 'POST') {
        const body = JSON.parse(request ? await request.text() : String(init?.body)) as Record<
          string,
          unknown
        >;
        sent.push(body);
        return record(body);
      }
      if (url.pathname === PROTECTION) return protection();
      return refusal('NOT_FOUND', 404);
    };
    const body = await answer();
    return body instanceof Response ? body : Response.json(body);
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

const TITLE = 'มาตรการป้องกันระดับพื้นที่';
const section = () => screen.findByRole('region', { name: TITLE });
const textOf = (element: HTMLElement) => element.textContent?.replace(/\s+/g, ' ').trim();

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('seeing what was done for the public (Spec #3 stories 69 and 70)', () => {
  it('totals each measure by subdistrict and recorder, in its own unit, with no sum of them all', async () => {
    serve({ protection: () => DONE });
    renderEpisode();

    const shown = await section();
    const table = await within(shown).findByRole('table', { name: TITLE });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell').map(textOf))).toEqual([
      ['แจ้งเตือนผ่าน อสม.', 'สสอ.สมมติ', '4 หมู่บ้าน'],
      ['แจกหน้ากาก', 'รพ.สต.สมมติเอ', '1,500 ชิ้น'],
      ['เปิดห้องปลอดฝุ่น', 'รพ.สต.สมมติเอ', '2 ห้อง'],
    ]);
    expect(within(table).getAllByRole('rowheader').map(textOf)).toEqual(['ต.สมมติหนึ่ง', 'ต.สมมติสอง']);
    expect(within(shown).getByText(/ไม่นับรวมกับคนที่ติดตามรายบุคคล/)).toBeVisible();
    expect(within(shown).queryByText(/รวม\s*\d/)).toBeNull();
  });

  it('says that nothing was recorded yet, never as a nought', async () => {
    serve();
    renderEpisode();

    const shown = await section();
    expect(await within(shown).findByText('ยังไม่มีการบันทึกมาตรการ')).toBeVisible();
    expect(within(shown).queryByRole('table')).toBeNull();
    expect(textOf(shown)).not.toMatch(/\d/);
  });

  it('keeps two recorders apart where neither has a name now', async () => {
    const complaints = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const nameless = { kind: 'unit', name: null };
    serve({
      protection: () => ({
        ...DONE,
        totals: [100, 30].map((quantity) => ({
          subdistrict: ONE,
          ...MASKS,
          quantity,
          organization: nameless,
        })),
      }),
    });
    renderEpisode();

    const table = await screen.findByRole('table', { name: TITLE });
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(2);
    expect(complaints).not.toHaveBeenCalled();
  });

  it('lists each one on request, with when it was done and who recorded it', async () => {
    serve({ protection: () => DONE });
    const user = userEvent.setup();
    renderEpisode();

    const shown = await section();
    const entries = await within(shown).findByText('ดูทีละรายการ (4)');
    expect(
      within(shown).getByText(/16 ธ.ค. 2569/, { selector: 'li:first-child *' }),
    ).not.toBeVisible();
    await user.click(entries);
    const items = within(within(shown).getByRole('list', { name: 'ดูทีละรายการ' })).getAllByRole(
      'listitem',
    );
    expect(items.map(textOf)[0]).toBe(
      'แจกหน้ากาก 1,200 ชิ้น ต.สมมติหนึ่ง 16 ธ.ค. 2569 10:00 น. · รพ.สต.สมมติเอ · สมชาย ทดสอบ',
    );
    expect(items).toHaveLength(4);
  });
});

/** What the server answers once a Protection Action is recorded, at 12:40 Thai time. */
const recordedMasks = {
  protectionAction: {
    subdistrict: ONE,
    ...MASKS,
    quantity: 1500,
    recorded: stamp(UNIT_A, '2026-12-16T05:40:00.000Z'),
  },
};

const OPEN = 'บันทึกมาตรการ…';
/** Opens the panel, and fills in masks handed out in the first subdistrict. */
async function opened(user: ReturnType<typeof userEvent.setup>, quantity = '1500') {
  await user.click(await screen.findByRole('button', { name: OPEN }));
  const sheet = await screen.findByRole('dialog', { name: 'บันทึกมาตรการระดับพื้นที่' });
  await user.selectOptions(within(sheet).getByRole('combobox', { name: 'ตำบล' }), 'ต.สมมติหนึ่ง');
  await user.click(within(sheet).getByRole('radio', { name: 'แจกหน้ากาก' }));
  if (quantity) await user.type(within(sheet).getByRole('textbox', { name: 'จำนวน' }), quantity);
  return sheet;
}
const save = (sheet: HTMLElement) => within(sheet).getByRole('button', { name: 'บันทึก' });

describe('recording a Protection Action (Spec #3 stories 63–68)', () => {
  it('records masks for a subdistrict, says so, and shows the new total', async () => {
    let read: unknown = EMPTY;
    const sent = serve({
      protection: () => read,
      record: () => {
        read = {
          ...EMPTY,
          actions: [recordedMasks.protectionAction],
          totals: [{ subdistrict: ONE, ...MASKS, quantity: 1500, organization: UNIT_A }],
        };
        return recordedMasks;
      },
    });
    const user = userEvent.setup();
    renderEpisode();

    await user.click(await screen.findByRole('button', { name: OPEN }));
    const sheet = await screen.findByRole('dialog', { name: 'บันทึกมาตรการระดับพื้นที่' });
    expect(within(sheet).getByText('บันทึกในนาม รพ.สต.สมมติเอ')).toBeVisible();
    expect(within(sheet).getByText('ข้อมูลสมมติ')).toBeVisible();
    // Nothing is chosen ahead, and the episode's own area is offered first.
    const subdistrict = within(sheet).getByRole('combobox', { name: 'ตำบล' });
    expect(subdistrict).toHaveValue('');
    expect(within(subdistrict).getAllByRole('option').map(textOf)).toEqual([
      'เลือก',
      'ต.สมมติหนึ่ง',
      'ต.สมมติสอง',
    ]);
    await user.selectOptions(subdistrict, 'ต.สมมติหนึ่ง');
    await user.click(within(sheet).getByRole('radio', { name: 'แจกหน้ากาก' }));
    const quantity = within(sheet).getByRole('textbox', { name: 'จำนวน' });
    expect(quantity).toHaveAccessibleDescription('ชิ้น');
    await user.type(quantity, '1,500');
    await user.click(save(sheet));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toEqual([
      {
        action: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
        subdistrictCode: '990101',
        type: 'masks',
        quantity: 1500,
      },
    ]);
    await waitFor(() => expect(screen.getByRole('button', { name: OPEN })).toHaveFocus());
    expect(
      screen.getByText(/^บันทึกแล้ว: แจกหน้ากาก 1,500\sชิ้น ต\.สมมติหนึ่ง เมื่อ .*12:40\sน\.$/),
    ).toBeVisible();
    const table = await screen.findByRole('table', { name: TITLE });
    expect(within(table).getByRole('cell', { name: /1,500\sชิ้น/ })).toBeVisible();
  });

  it('repeats what is about to be saved, and that it cannot be changed afterwards', async () => {
    serve();
    const user = userEvent.setup();
    renderEpisode();

    const sheet = await opened(user, '');
    expect(within(sheet).getByText(/บันทึกแล้วแก้ไขไม่ได้/)).toBeVisible();
    expect(within(sheet).queryByText(/^จะบันทึก:/)).toBeNull();
    await user.type(within(sheet).getByRole('textbox', { name: 'จำนวน' }), '15000');
    // Whoever presses it hears the same, thousands parted.
    expect(save(sheet)).toHaveAccessibleDescription(
      /^จะบันทึก: แจกหน้ากาก 15,000\sชิ้น ต\.สมมติหนึ่ง บันทึกแล้วแก้ไขไม่ได้$/,
    );
  });

  it('stops at what is missing, and goes to the first of it', async () => {
    const sent = serve();
    const user = userEvent.setup();
    renderEpisode();

    await user.click(await screen.findByRole('button', { name: OPEN }));
    const sheet = await screen.findByRole('dialog');
    await user.click(save(sheet));

    const subdistrict = within(sheet).getByRole('combobox', { name: 'ตำบล' });
    expect(subdistrict).toHaveFocus();
    expect(subdistrict).toHaveAccessibleDescription('ยังไม่ได้เลือก');
    expect(within(sheet).getByRole('group', { name: 'มาตรการ' })).toHaveAccessibleDescription(
      'ยังไม่ได้เลือก',
    );
    expect(within(sheet).getByRole('textbox', { name: 'จำนวน' })).toBeInvalid();
    expect(sent).toEqual([]);
  });

  it.each(['0', '1.5', '1,5', '-3', 'สิบ', '1000001'])(
    'refuses %s as a quantity before sending it',
    async (typed) => {
      const sent = serve();
      const user = userEvent.setup();
      renderEpisode();

      const sheet = await opened(user, typed);
      await user.click(save(sheet));

      const quantity = within(sheet).getByRole('textbox', { name: 'จำนวน' });
      expect(quantity).toHaveFocus();
      expect(quantity).toHaveAccessibleDescription('ชิ้น กรอกเป็นจำนวนเต็ม ตั้งแต่ 1 ถึง 1,000,000');
      expect(within(sheet).queryByText(/^จะบันทึก:/)).toBeNull();
      expect(sent).toEqual([]);
    },
  );

  it('sends the time it was done, and none before the episode was confirmed', async () => {
    const sent = serve({ record: () => recordedMasks });
    const user = userEvent.setup();
    renderEpisode();

    const sheet = await opened(user);
    const fill = async (name: string, text: string) => {
      const field = within(sheet).getByRole('textbox', { name });
      await user.clear(field);
      await user.type(field, text);
    };
    await fill('วัน', '15');
    await user.selectOptions(within(sheet).getByRole('combobox', { name: 'เดือน' }), 'ธันวาคม');
    await fill('ปี (พ.ศ.)', '2569');
    // The episode was confirmed at 11:30 that day.
    await fill('เวลา', '11:00');
    await user.click(save(sheet));
    expect(within(sheet).getByRole('textbox', { name: 'เวลา' })).toHaveAccessibleDescription(
      /ต้องไม่ก่อนยืนยันเหตุการณ์/,
    );
    expect(sent).toEqual([]);

    await fill('เวลา', '13:15');
    await user.click(save(sheet));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ effectiveAt: '2026-12-15T06:15:00.000Z' });
  });

  it('keeps what was entered when no answer came, and sends it again as the same one', async () => {
    let tries = 0;
    const sent = serve({
      record: () => {
        tries += 1;
        if (tries === 1) throw new TypeError('Failed to fetch');
        return recordedMasks;
      },
    });
    const user = userEvent.setup();
    renderEpisode();

    const sheet = await opened(user);
    await user.click(save(sheet));
    expect(await within(sheet).findByText('ยังไม่แน่ใจว่าบันทึกแล้ว')).toBeVisible();
    expect(within(sheet).getByText('กดบันทึกอีกครั้งโดยไม่แก้ค่าได้ ระบบจะบันทึกเพียงครั้งเดียว')).toBeVisible();
    expect(within(sheet).getByRole('textbox', { name: 'จำนวน' })).toHaveValue('1500');
    await user.click(save(sheet));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
  });

  it('says the first press was recorded when what was entered is changed before pressing again', async () => {
    let read: unknown = EMPTY;
    let tries = 0;
    serve({
      protection: () => read,
      record: () => {
        tries += 1;
        if (tries > 1) return refusal('ACTION_ID_TAKEN', 409);
        // Recorded, but the answer is lost on its way back.
        read = DONE;
        throw new TypeError('Failed to fetch');
      },
    });
    const user = userEvent.setup();
    renderEpisode();

    const sheet = await opened(user, '15000');
    await user.click(save(sheet));
    expect(
      await within(sheet).findByText('กดบันทึกอีกครั้งโดยไม่แก้ค่าได้ ระบบจะบันทึกเพียงครั้งเดียว'),
    ).toBeVisible();
    await user.type(within(sheet).getByRole('textbox', { name: 'จำนวน' }), '{Backspace}');
    await user.click(save(sheet));

    expect(
      await within(sheet).findByText(/การกดครั้งก่อนบันทึกไปแล้ว ค่าที่แก้หลังจากนั้นไม่ได้บันทึก/),
    ).toBeVisible();
    // Told to record it afresh, they would count it twice.
    expect(within(sheet).queryByText(/แก้ไขแล้วบันทึกอีกครั้งได้/)).toBeNull();
  });

  it('shows what was recorded once the panel is left after no answer', async () => {
    let read: unknown = EMPTY;
    serve({
      protection: () => read,
      record: () => {
        read = DONE;
        throw new TypeError('Failed to fetch');
      },
    });
    const user = userEvent.setup();
    renderEpisode();

    const sheet = await opened(user);
    await user.click(save(sheet));
    await within(sheet).findByText('ยังไม่แน่ใจว่าบันทึกแล้ว');
    await user.click(within(sheet).getByRole('button', { name: 'ยกเลิก' }));

    expect(await screen.findByRole('table', { name: TITLE })).toBeVisible();
  });

  it('never says that nothing was recorded beside what was just saved', async () => {
    let read: () => unknown = () => EMPTY;
    serve({
      protection: () => read(),
      record: () => {
        read = () => refusal('INTERNAL_ERROR', 500);
        return recordedMasks;
      },
    });
    const user = userEvent.setup();
    renderEpisode();

    await user.click(save(await opened(user)));

    expect(await screen.findByText(/^บันทึกแล้ว:/)).toBeVisible();
    expect(screen.queryByText('ยังไม่มีการบันทึกมาตรการ')).toBeNull();
  });

  it('says why the server refused one, and records nothing', async () => {
    serve({ record: () => refusal('EPISODE_NOT_OPEN', 409) });
    const user = userEvent.setup();
    renderEpisode();

    const sheet = await opened(user);
    await user.click(save(sheet));

    expect(await within(sheet).findByText('ยังไม่ได้บันทึก')).toBeVisible();
    expect(within(sheet).getByText('เหตุการณ์นี้ไม่ได้เปิดอยู่แล้ว')).toBeVisible();
    expect(screen.queryByText(/^บันทึกแล้ว:/)).toBeNull();
  });

  it('records for the District Health Office where that is the recorder', async () => {
    serve({ protection: () => ({ ...EMPTY, recorder: OFFICE }) });
    const user = userEvent.setup();
    renderEpisode();

    expect(within(await opened(user)).getByText('บันทึกในนาม สสอ.สมมติ')).toBeVisible();
  });
});

describe('when it cannot be read', () => {
  it('says so in its place, and leaves the rest of the page', async () => {
    serve({ protection: () => refusal('INTERNAL_ERROR', 500) });
    renderEpisode();

    const shown = await section();
    expect(await within(shown).findByText('โหลดมาตรการป้องกันระดับพื้นที่ไม่สำเร็จ')).toBeVisible();
    // Nothing to choose from was read, so nothing can be recorded.
    expect(within(shown).queryByRole('button', { name: OPEN })).toBeNull();
    expect(screen.getByRole('heading', { name: 'ที่มาของเหตุการณ์' })).toBeVisible();
  });
});

describe('reaching it from the top of the page', () => {
  it('links past the follow-up list to this section', async () => {
    serve();
    renderEpisode();

    const link = await screen.findByRole('link', { name: `ไปที่${TITLE}` });
    const heading = await screen.findByRole('heading', { name: TITLE });
    expect(link).toHaveAttribute('href', `#${heading.id}`);
  });

  it('is not there once the episode is closed, nor is the link to it', async () => {
    serve({ episode: { ...CONFIRMED, status: 'closed' } });
    renderEpisode();

    expect(await screen.findByText('ปิดแล้ว')).toBeVisible();
    expect(screen.queryByText(TITLE)).toBeNull();
  });
});
