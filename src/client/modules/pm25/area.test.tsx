import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CONFIRMED,
  DHO,
  EPISODE,
  listing,
  refusal,
  renderEpisode,
  serve,
  UNIT,
} from '@/test/follow-up-list';

/**
 * An open PM2.5 Episode's area, adjusted by an Event Coordinator (#48; Spec #3 stories 25–27),
 * with the API faked at the fetch boundary, for presentation rules only. Synthetic Data only
 * (ADR-0018).
 */

const ONE = { code: '990101', name: 'สมมติหนึ่ง' };
const TWO = { code: '990102', name: 'สมมติสอง' };
const THREE = { code: '990103', name: 'สมมติสาม' };

const AT_CONFIRMATION = {
  area: 'ต.สมมติหนึ่ง, ต.สมมติสอง',
  reason: null,
  changedAt: '2026-12-15T04:30:00.000Z',
  changedBy: 'สมหญิง ทดสอบ',
};
const STANDING = {
  ...CONFIRMED,
  areaHistory: [AT_CONFIRMATION],
  adjustment: { version: 2, subdistricts: [ONE, TWO, THREE] },
};
const REASON = 'ควันย้ายไปทางเหนือ';
const MOVED = {
  ...STANDING,
  area: 'ต.สมมติหนึ่ง, ต.สมมติสาม',
  subdistrictCodes: ['990101', '990103'],
  areaHistory: [
    {
      area: 'ต.สมมติหนึ่ง, ต.สมมติสาม',
      reason: REASON,
      // 10:12 in Thailand.
      changedAt: '2026-12-16T03:12:00.000Z',
      changedBy: 'สมปอง ทดสอบ',
    },
    AT_CONFIRMATION,
  ],
  adjustment: { ...STANDING.adjustment, version: 3 },
};

/** The answer to an adjustment that was saved. */
const ADJUSTED = {
  episodeId: 'ep-1',
  status: 'confirmed',
  changedAt: '2026-12-16T03:12:00.000Z',
};

afterEach(() => vi.restoreAllMocks());

const opener = () => screen.findByRole('button', { name: 'ปรับพื้นที่…' });

describe("an episode's area", () => {
  it('is offered to be adjusted only to whom the server gives the choice', async () => {
    serve(DHO, undefined, STANDING);
    renderEpisode();
    expect(await opener()).toBeVisible();
    // Area changes are a desktop job: a phone shows this in place of the button (DESIGN.md).
    expect(screen.getByText('ปรับพื้นที่ได้บนคอมพิวเตอร์')).toBeInTheDocument();
  });

  it('is only told to everyone else', async () => {
    serve(UNIT, undefined, { ...STANDING, adjustment: null });
    renderEpisode();
    expect(await screen.findByText('ต.สมมติหนึ่ง, ต.สมมติสอง', { selector: 'p' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'ปรับพื้นที่…' })).toBeNull();
    expect(screen.queryByText('ปรับพื้นที่ได้บนคอมพิวเตอร์')).toBeNull();
  });

  it('keeps every change with its reason, when and by whom, the latest first', async () => {
    serve(UNIT, undefined, { ...MOVED, adjustment: null });
    renderEpisode();

    await userEvent.click(await screen.findByText('ประวัติพื้นที่ (2)'));

    const [latest, first] = within(screen.getByRole('list', { name: 'ประวัติพื้นที่' })).getAllByRole(
      'listitem',
    );
    expect(latest).toHaveTextContent('ต.สมมติหนึ่ง, ต.สมมติสาม');
    expect(latest).toHaveTextContent(`เหตุผล: ${REASON}`);
    expect(latest).toHaveTextContent(/16\s*ธ\.ค\.\s*2569 10:12 น\. · สมปอง ทดสอบ/);
    expect(first).toHaveTextContent('ต.สมมติหนึ่ง, ต.สมมติสอง');
    expect(first).toHaveTextContent('พื้นที่ตอนยืนยันเหตุการณ์');
    expect(first).not.toHaveTextContent('เหตุผล');
  });

  it('has a history from its confirmation on, before anything was changed', async () => {
    serve(UNIT, undefined, { ...STANDING, adjustment: null });
    renderEpisode();
    expect(await screen.findByText('ประวัติพื้นที่ (1)')).toBeVisible();
  });
});

describe('adjusting it', () => {
  /** The episode as it reads now, and whatever is asked of its area. */
  function adjustable(adjust: (body: unknown) => Response | Promise<Response>) {
    const state = { standing: STANDING as unknown, sent: [] as unknown[], listed: 0, strips: 0 };
    serve(DHO, () => {
      state.listed += 1;
      return listing();
    });
    const others = vi.mocked(globalThis.fetch).getMockImplementation()!;
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      const request = new Request(new URL(String(input), 'https://caremap.test'), init);
      const { pathname } = new URL(request.url);
      if (pathname === `${EPISODE}/area`) {
        const body: unknown = await request.json();
        state.sent.push(body);
        return adjust(body);
      }
      if (pathname === '/api/open-events') state.strips += 1;
      if (pathname === EPISODE) {
        return state.standing instanceof Response
          ? state.standing.clone()
          : Response.json(state.standing);
      }
      return others(input, init);
    });
    return state;
  }
  const opened = async () => {
    await userEvent.click(await opener());
    return screen.getByRole('dialog', { name: 'ปรับพื้นที่เหตุการณ์' });
  };
  const tick = (panel: HTMLElement, name: string) =>
    userEvent.click(within(panel).getByRole('checkbox', { name }));
  const reason = (panel: HTMLElement) => within(panel).getByRole('textbox', { name: 'เหตุผล' });
  const press = (panel: HTMLElement, name = 'บันทึก') =>
    userEvent.click(within(panel).getByRole('button', { name }));

  it('sends the whole new area with its reason, then reads everything it changes again', async () => {
    const state = adjustable(() => {
      state.standing = MOVED;
      return Response.json(ADJUSTED);
    });
    renderEpisode();

    const panel = await opened();
    expect(panel).toHaveTextContent('ฝุ่นสมมติ ธันวาคม · ตอนนี้: ต.สมมติหนึ่ง, ต.สมมติสอง');
    expect(within(panel).getByRole('checkbox', { name: 'ต.สมมติหนึ่ง' })).toBeChecked();
    expect(within(panel).getByRole('checkbox', { name: 'ต.สมมติสอง' })).toBeChecked();
    expect(within(panel).getByRole('checkbox', { name: 'ต.สมมติสาม' })).not.toBeChecked();
    // Nothing is said of a change until there is one.
    expect(within(panel).getByRole('button', { name: 'บันทึก' })).not.toHaveAccessibleDescription();
    await tick(panel, 'ต.สมมติสาม');
    expect(panel).toHaveTextContent('เพิ่ม ต.สมมติสาม');
    await tick(panel, 'ต.สมมติสอง');
    // What it is about to do is said before it is done, and that nothing recorded is lost.
    expect(within(panel).getByRole('button', { name: 'บันทึก' })).toHaveAccessibleDescription(
      'เพิ่ม ต.สมมติสาม · นำออก ต.สมมติสอง บันทึกการติดตามที่ทำไว้ยังอยู่ครบ',
    );
    await userEvent.type(reason(panel), ` ${REASON} `);
    const { listed, strips } = state;
    await press(panel);

    expect(
      await screen.findByText(/^ปรับพื้นที่แล้ว: เพิ่ม ต\.สมมติสาม · นำออก ต\.สมมติสอง เมื่อ .*10:12\sน\.$/),
    ).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(state.sent).toEqual([
      { subdistrictCodes: ['990101', '990103'], reason: REASON, version: 2 },
    ]);
    expect(screen.getByText('ต.สมมติหนึ่ง, ต.สมมติสาม', { selector: 'p' })).toBeVisible();
    expect(state.listed).toBeGreaterThan(listed);
    expect(state.strips).toBeGreaterThan(strips);
  });

  it('sends nothing without a change, a subdistrict or a reason, and says which', async () => {
    const state = adjustable(() => refusal('INTERNAL_SERVER_ERROR', 500));
    renderEpisode();
    const panel = await opened();
    const area = within(panel).getByRole('group', { name: 'พื้นที่' });

    await press(panel);
    expect(area).toHaveAccessibleDescription('พื้นที่ยังเหมือนเดิม เลือกเพิ่มหรือนำออกอย่างน้อย 1 ตำบล');
    expect(reason(panel)).toHaveAccessibleDescription('ระบุเหตุผลที่ปรับพื้นที่');
    await waitFor(() =>
      expect(within(panel).getByRole('checkbox', { name: 'ต.สมมติหนึ่ง' })).toHaveFocus(),
    );

    await tick(panel, 'ต.สมมติหนึ่ง');
    await tick(panel, 'ต.สมมติสอง');
    await press(panel);
    expect(area).toHaveAccessibleDescription('ต้องเหลืออย่างน้อย 1 ตำบล');

    await tick(panel, 'ต.สมมติสาม');
    await press(panel);
    expect(area).not.toHaveAccessibleDescription();
    await waitFor(() => expect(reason(panel)).toHaveFocus());
    expect(state.sent).toEqual([]);
  });

  /** Ticks one more subdistrict, gives the reason and presses save. */
  const widened = async () => {
    const panel = await opened();
    await tick(panel, 'ต.สมมติสาม');
    await userEvent.type(reason(panel), REASON);
    await press(panel);
    return panel;
  };
  const ALL = { subdistrictCodes: ['990101', '990102', '990103'], reason: REASON };

  it('never overwrites a change made meanwhile: it says so, and shows what saving would now do', async () => {
    const state = adjustable((body) => {
      state.standing = MOVED;
      return (body as { version: number }).version === 2
        ? refusal('AREA_CHANGED', 409)
        : Response.json(ADJUSTED);
    });
    renderEpisode();

    const panel = await widened();

    const failure = await within(panel).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(failure).toHaveTextContent('มีคนปรับพื้นที่ไปก่อนแล้ว');
    // Who changed it and why, so that their reason is weighed before it is undone.
    expect(failure).toHaveTextContent(
      `พื้นที่ตอนนี้คือ ต.สมมติหนึ่ง, ต.สมมติสาม ปรับโดย สมปอง ทดสอบ เหตุผล: ${REASON}`,
    );
    expect(panel).toHaveTextContent('ตอนนี้: ต.สมมติหนึ่ง, ต.สมมติสาม');
    // What was chosen and typed is kept, and said against the area as it now is.
    expect(reason(panel)).toHaveValue(REASON);
    expect(within(panel).getByRole('button', { name: 'บันทึก' })).toHaveAccessibleDescription(
      'เพิ่ม ต.สมมติสอง',
    );
    await press(panel);

    expect(await screen.findByText(/^ปรับพื้นที่แล้ว: เพิ่ม ต\.สมมติสอง เมื่อ/)).toBeVisible();
    expect(state.sent).toEqual([
      { ...ALL, version: 2 },
      { ...ALL, version: 3 },
    ]);
  });

  it('says so when a colleague already made the same change', async () => {
    const state = adjustable(() => {
      state.standing = { ...MOVED, area: 'ทั้งสามตำบล', subdistrictCodes: ALL.subdistrictCodes };
      return refusal('AREA_CHANGED', 409);
    });
    renderEpisode();

    await widened();

    // Theirs was saved, not this one: nothing here passes for a save of one's own.
    const notice = await screen.findByRole('group', { name: 'มีคนปรับเป็นพื้นที่นี้ไปก่อนแล้ว' });
    expect(notice).toHaveTextContent('เหตุผลที่คุณกรอกไม่ได้บันทึก');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText(/^ปรับพื้นที่แล้ว/)).toBeNull();
  });

  it('finds that it was saved when only the answer was lost', async () => {
    const state = adjustable(() => {
      state.standing = { ...MOVED, area: 'ทั้งสามตำบล', subdistrictCodes: ALL.subdistrictCodes };
      throw new TypeError('Failed to fetch');
    });
    renderEpisode();

    await widened();

    const notice = await screen.findByRole('group', { name: 'ไม่ได้รับคำตอบตอนบันทึก' });
    expect(notice).toHaveTextContent('พื้นที่ตอนนี้เป็นตามที่คุณเลือกแล้ว');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(state.sent).toHaveLength(1);
  });

  it('says that it is not sure when no answer came and nothing shows it, and can be sent again', async () => {
    let tries = 0;
    const state = adjustable(() => {
      tries += 1;
      if (tries === 1) throw new TypeError('Failed to fetch');
      return Response.json(ADJUSTED);
    });
    renderEpisode();

    const panel = await widened();

    const failure = await within(panel).findByRole('group', { name: 'ยังไม่แน่ใจว่าบันทึกแล้ว' });
    expect(failure).toHaveTextContent('กดบันทึกอีกครั้งได้ ระบบจะบันทึกเพียงครั้งเดียว');
    await press(panel);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(state.sent[1]).toEqual(state.sent[0]);
  });

  it.each([
    ['AUDIT_UNAVAILABLE', 503, 'ระบบบันทึกการตรวจสอบไม่พร้อม'],
    ['SAVE_FAILED', 503, 'ข้อมูลที่กรอกยังอยู่'],
  ])('keeps what was entered when the server refuses with %s', async (code, status, why) => {
    adjustable(() => refusal(code, status));
    renderEpisode();

    const panel = await widened();

    const failure = await within(panel).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(failure).toHaveTextContent(why);
    expect(reason(panel)).toHaveValue(REASON);
    expect(within(panel).getByRole('checkbox', { name: 'ต.สมมติสาม' })).toBeChecked();
  });

  it.each([
    ['FORBIDDEN', 403, 'เฉพาะผู้ประสานเหตุการณ์ภัยปรับพื้นที่ได้'],
    ['EPISODE_NOT_OPEN', 409, 'เหตุการณ์นี้ไม่ได้เปิดอยู่แล้ว'],
  ])('never tells anyone to try again what %s cannot let through', async (code, status, why) => {
    adjustable(() => refusal(code, status));
    renderEpisode();

    const panel = await widened();

    const failure = await within(panel).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(failure).toHaveTextContent(why);
    expect(failure).not.toHaveTextContent('บันทึกอีกครั้ง');
    expect(reason(panel)).toHaveValue(REASON);
  });

  it('shows the page as closed when it was closed meanwhile, and still says why nothing was saved', async () => {
    const state = adjustable(() => {
      state.standing = { ...STANDING, status: 'closed', adjustment: null };
      return refusal('EPISODE_NOT_OPEN', 409);
    });
    renderEpisode();

    const panel = await widened();

    expect(await within(panel).findByText('เหตุการณ์นี้ไม่ได้เปิดอยู่แล้ว')).toBeVisible();
    expect(screen.getByText('ปิดแล้ว')).toBeInTheDocument();
    await press(panel, 'ยกเลิก');
    expect(screen.queryByRole('button', { name: 'ปรับพื้นที่…' })).toBeNull();
  });
});
