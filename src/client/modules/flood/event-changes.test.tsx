import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  answerWith,
  DHO,
  EVENT_PAGE,
  EVENT_PATH,
  failure,
  renderAt,
  serve,
  UNIT,
} from '@/test/flood-list';

/**
 * An open Flood Event's area adjusted, its name and start corrected, and the history of both
 * (#33; Spec #2 stories 8–10), with the API faked at the fetch boundary, for presentation rules
 * only. Synthetic Data only (ADR-0018).
 */

const [DECLARED] = EVENT_PAGE.history;
const NARROWED = {
  kind: 'area',
  area: 'ต.สมมติหนึ่ง ม.1 บ้านสมมติเหนือ',
  moved: { joining: 0, leaving: 1204, leavingAwaiting: 2 },
  // 10:12 in Thailand.
  changedAt: '2026-12-15T03:12:00.000Z',
  changedBy: 'สมปอง ทดสอบ',
};
const REASON = 'พิมพ์ชื่อผิดตอนประกาศ';
const CORRECTED = {
  kind: 'correction',
  name: { before: 'น้ำท่วมสมมุติ', after: EVENT_PAGE.name },
  // 07:00 and 06:00 in Thailand.
  startedAt: { before: '2026-12-15T00:00:00.000Z', after: '2026-12-14T23:00:00.000Z' },
  reason: REASON,
  changedAt: '2026-12-15T03:30:00.000Z',
  changedBy: 'สมหญิง ทดสอบ',
};
const HISTORY = [CORRECTED, NARROWED, DECLARED];

/** Serves the event as `state.event` reads now, and answers its changes; everything else is the list's. */
function open(
  session: unknown,
  event: unknown,
  answers: Record<string, (body: unknown) => Response | Promise<Response>> = {},
) {
  const state = { event, sent: [] as [string, unknown][], listed: 0, strips: 0 };
  serve(session, (url) => {
    state.listed += 1;
    return answerWith()(url);
  });
  const others = vi.mocked(globalThis.fetch).getMockImplementation()!;
  vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
    const request = new Request(new URL(String(input), 'https://caremap.test'), init);
    const { pathname } = new URL(request.url);
    const change = pathname.startsWith(`${EVENT_PATH}/`)
      ? pathname.slice(EVENT_PATH.length)
      : undefined;
    const answer = change === undefined ? undefined : answers[change];
    if (change !== undefined && answer) {
      const body: unknown = await request.json();
      state.sent.push([change, body]);
      return answer(body);
    }
    if (pathname === '/api/open-events') state.strips += 1;
    if (pathname === EVENT_PATH) {
      if (state.event instanceof Promise) return (await state.event) as Response;
      return state.event instanceof Response ? state.event.clone() : Response.json(state.event);
    }
    return others(input, init);
  });
  renderAt();
  return state;
}

// jsdom lays nothing out, so it has nothing to scroll.
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

describe("a Flood Event's history", () => {
  const entries = async () => {
    await userEvent.click(await screen.findByText('ประวัติเหตุการณ์ (3)'));
    return within(screen.getByRole('list', { name: 'ประวัติเหตุการณ์' })).getAllByRole('listitem');
  };

  it('keeps every area and correction with what stood before, when and by whom', async () => {
    open(DHO, { ...EVENT_PAGE, history: HISTORY });

    const [corrected, narrowed, declared] = await entries();

    expect(corrected).toHaveTextContent(`แก้ชื่อจาก “น้ำท่วมสมมุติ” เป็น “${EVENT_PAGE.name}”`);
    expect(corrected).toHaveTextContent(
      /แก้เวลาเริ่มจาก 15\s*ธ\.ค\.\s*2569 07:00 น\. เป็น 15\s*ธ\.ค\.\s*2569 06:00 น\./,
    );
    expect(corrected).toHaveTextContent(`เหตุผล: ${REASON}`);
    expect(corrected).toHaveTextContent('สมหญิง ทดสอบ');
    expect(narrowed).toHaveTextContent('ปรับพื้นที่จาก ต.สมมติหนึ่ง ทั้งตำบล เป็น ต.สมมติหนึ่ง ม.1 บ้านสมมติเหนือ');
    expect(narrowed).toHaveTextContent('เข้ารายชื่อ 0 คน · ออกจากรายชื่อ 1,204 คน (กำลังรออพยพ 2 คน)');
    expect(narrowed).toHaveTextContent(/15\s*ธ\.ค\.\s*2569 10:12 น\. · สมปอง ทดสอบ/);
    expect(declared).toHaveTextContent('ประกาศเหตุการณ์ ต.สมมติหนึ่ง ทั้งตำบล');
  });

  it('says whose name is missing, by what they did', async () => {
    const nobody = { changedBy: null };
    open(DHO, {
      ...EVENT_PAGE,
      history: HISTORY.map((entry) => ({ ...entry, ...nobody })),
    });

    const [corrected, narrowed, declared] = await entries();

    expect(corrected).toHaveTextContent('ไม่ทราบชื่อผู้แก้ไข');
    expect(narrowed).toHaveTextContent('ไม่ทราบชื่อผู้แก้ไข');
    expect(declared).toHaveTextContent('ไม่ทราบชื่อผู้ประกาศ');
  });

  it('says nothing of how many moved where the server gives no counts', async () => {
    open(UNIT, { ...EVENT_PAGE, history: [CORRECTED, { ...NARROWED, moved: null }, DECLARED] });

    const [, narrowed] = await entries();

    expect(narrowed).toHaveTextContent('ปรับพื้นที่จาก');
    expect(narrowed).not.toHaveTextContent('คน');
  });

  it('says that it could not be read, and is read again on request', async () => {
    const state = open(
      UNIT,
      failure(500, 'INTERNAL_SERVER_ERROR')(new URL('https://caremap.test')),
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('โหลดประวัติเหตุการณ์ไม่สำเร็จ');
    // Pressed, it stays where the keyboard is until the history is read.
    let answer: (response: Response) => void = () => undefined;
    state.event = new Promise<Response>((resolve) => {
      answer = resolve;
    });
    const again = within(alert).getByRole('button');
    await userEvent.click(again);
    expect(again).toHaveFocus();
    answer(Response.json(EVENT_PAGE));

    expect(await screen.findByText('ประวัติเหตุการณ์ (1)')).toBeVisible();
  });
});

const village = (code: string, villageNumber: number, name: string) => ({
  code,
  villageNumber,
  name,
});
/** What a coordinator reads: the event over the first subdistrict's two villages. */
const COORDINATED = {
  ...EVENT_PAGE,
  coordination: {
    areaVersion: 1,
    correctionVersion: 0,
    villageCodes: ['99010101', '99010102'],
    subdistricts: [
      {
        code: '990101',
        name: 'สมมติหนึ่ง',
        villages: [village('99010101', 1, 'บ้านสมมติเหนือ'), village('99010102', 2, 'บ้านสมมติใต้')],
      },
      { code: '990102', name: 'สมมติสอง', villages: [village('99010201', 1, 'บ้านสมมติทุ่ง')] },
    ],
  },
};
const CHANGED_AT = '2026-12-15T03:12:00.000Z';
const refused = (code: string, status: number, details?: unknown) =>
  Response.json({ error: { code, message: 'x', details } }, { status });
const openPanel = async (button: string, title: string) => {
  await userEvent.click(await screen.findByRole('button', { name: button }));
  return screen.getByRole('dialog', { name: title });
};
const press = (panel: HTMLElement, name: string) =>
  userEvent.click(within(panel).getByRole('button', { name }));

describe('changing an event', () => {
  it('is offered to an Event Coordinator, and on a phone said to be done on a wider screen', async () => {
    open(DHO, COORDINATED);

    expect(await screen.findByRole('button', { name: 'ปรับพื้นที่…' })).toBeVisible();
    expect(screen.getByText(/ได้บนหน้าจอที่กว้างกว่านี้/)).toBeInTheDocument();
  });

  it.each([
    ['District Health Office Staff', DHO],
    ['a unit', UNIT],
  ])(
    'is not offered to %s, to whom the server gives nothing to change it from',
    async (_who, session) => {
      open(session, EVENT_PAGE);

      expect(await screen.findByText('ประวัติเหตุการณ์ (1)')).toBeVisible();
      expect(screen.queryByRole('button', { name: 'ปรับพื้นที่…' })).toBeNull();
      expect(screen.queryByText(/ได้บนหน้าจอที่กว้างกว่านี้/)).toBeNull();
    },
  );
});

describe("adjusting an event's area", () => {
  const PREVIEW = {
    area: 'ต.สมมติหนึ่ง ม.1 บ้านสมมติเหนือ, ต.สมมติสอง ทั้งตำบล',
    joining: 3,
    leaving: 1204,
    leavingAwaiting: 2,
  };
  const SENT = {
    // By its villages even where a subdistrict is chosen whole: only what was on the screen.
    area: { subdistrictCodes: [], villageCodes: ['99010101', '99010201'] },
    version: 1,
  };
  const ADJUSTED = {
    eventId: 'e-1',
    changedAt: CHANGED_AT,
    moved: { joining: 4, leaving: 1204, leavingAwaiting: 2 },
  };
  const AFTER = {
    ...COORDINATED,
    area: PREVIEW.area,
    history: [{ ...NARROWED, area: PREVIEW.area }, DECLARED],
    coordination: {
      ...COORDINATED.coordination,
      areaVersion: 2,
      villageCodes: ['99010101', '99010201'],
    },
  };
  const previewed = () => Response.json(PREVIEW);
  const opened = () => openPanel('ปรับพื้นที่…', 'ปรับพื้นที่เหตุการณ์');
  const tick = (panel: HTMLElement, name: RegExp) =>
    userEvent.click(within(panel).getByRole('checkbox', { name }));
  /** Takes out one village and brings in another subdistrict, as SENT says. */
  async function chosen() {
    const panel = await opened();
    await press(panel, 'เลือกรายหมู่บ้าน ต.สมมติหนึ่ง');
    await tick(panel, /ม\.2 บ้านสมมติใต้/);
    await tick(panel, /ต\.สมมติสอง/);
    return panel;
  }
  const asked = async () => {
    const panel = await chosen();
    await press(panel, 'ดูว่าใครเข้าใครออก');
    return panel;
  };
  const confirmed = async () => {
    const panel = await asked();
    await userEvent.click(await within(panel).findByRole('button', { name: 'ยืนยันปรับพื้นที่' }));
    return panel;
  };

  it('says how many join and leave before it is confirmed, then reads everything it changes again', async () => {
    const state = open(DHO, COORDINATED, {
      '/area/preview': previewed,
      '/area': () => {
        state.event = AFTER;
        return Response.json(ADJUSTED);
      },
    });

    const panel = await asked();

    expect(panel).toHaveTextContent(`${EVENT_PAGE.name} · ตอนนี้: ต.สมมติหนึ่ง ทั้งตำบล`);
    const counts = await within(panel).findByRole('region', { name: 'ถ้าปรับพื้นที่นี้' });
    expect(within(panel).getByRole('heading', { name: 'ถ้าปรับพื้นที่นี้' })).toHaveFocus();
    expect(within(counts).getByText('เพิ่ม ต.สมมติสอง ทั้งตำบล')).toBeVisible();
    expect(within(counts).getByText('นำออก ต.สมมติหนึ่ง ม.2 บ้านสมมติใต้')).toBeVisible();
    expect(counts).toHaveTextContent('เข้ารายชื่อ 3 คน');
    expect(counts).toHaveTextContent('ออกจากรายชื่อ 1,204 คน');
    expect(counts).toHaveTextContent('ในคนที่ออก มี 2 คนกำลังรออพยพ');
    expect(counts).toHaveTextContent('สถานะการอพยพที่บันทึกไว้ยังอยู่ครบ');
    expect(state.sent).toEqual([['/area/preview', SENT]]);

    const { listed, strips } = state;
    await press(panel, 'ยืนยันปรับพื้นที่');

    // As the server counted it when it saved, which may not be as previewed.
    expect(
      await screen.findByText(
        /^ปรับพื้นที่แล้ว: เข้ารายชื่อ 4 คน · ออกจากรายชื่อ 1,204 คน \(กำลังรออพยพ 2 คน\) เมื่อ .*10:12\sน\.$/,
      ),
    ).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(state.sent[1]).toEqual(['/area', SENT]);
    expect(state.listed).toBeGreaterThan(listed);
    expect(state.strips).toBeGreaterThan(strips);
    expect(screen.getByText('ประวัติเหตุการณ์ (2)')).toBeVisible();
  });

  it('is not confirmed by the second press of a double-click on the button before it', async () => {
    const state = open(DHO, COORDINATED, {
      '/area/preview': previewed,
      '/area': () => Response.json(ADJUSTED),
    });
    const panel = await asked();

    fireEvent.click(await within(panel).findByRole('button', { name: 'ยืนยันปรับพื้นที่' }), {
      detail: 2,
    });

    expect(state.sent.map(([to]) => to)).toEqual(['/area/preview']);
    await press(panel, 'ยืนยันปรับพื้นที่');
    await waitFor(() => expect(state.sent.map(([to]) => to)).toEqual(['/area/preview', '/area']));
  });

  it('never lets counts of another area be confirmed', async () => {
    open(DHO, COORDINATED, { '/area/preview': previewed });
    const panel = await asked();
    await within(panel).findByRole('button', { name: 'ยืนยันปรับพื้นที่' });

    await tick(panel, /ต\.สมมติสอง/);

    expect(within(panel).queryByRole('region', { name: 'ถ้าปรับพื้นที่นี้' })).toBeNull();
    expect(within(panel).queryByRole('button', { name: 'ยืนยันปรับพื้นที่' })).toBeNull();
  });

  it('never says that nobody joining means nobody at risk, nor anything of nobody leaving', async () => {
    open(DHO, COORDINATED, {
      '/area/preview': () =>
        Response.json({ ...PREVIEW, joining: 0, leaving: 0, leavingAwaiting: 0 }),
    });
    const panel = await opened();
    await tick(panel, /ต\.สมมติสอง/);
    await press(panel, 'ดูว่าใครเข้าใครออก');

    const counts = await within(panel).findByRole('region', { name: 'ถ้าปรับพื้นที่นี้' });
    expect(counts).toHaveTextContent('ไม่ได้แปลว่าไม่มีคนเสี่ยง');
    expect(counts).not.toHaveTextContent('กำลังรออพยพ');
    expect(counts).not.toHaveTextContent('สถานะการอพยพที่บันทึกไว้');
  });

  it('asks nothing of the server without a change, or with no village left', async () => {
    const state = open(DHO, COORDINATED, { '/area/preview': previewed });
    const panel = await opened();
    const area = within(panel).getByRole('group', { name: 'พื้นที่' });

    await press(panel, 'ดูว่าใครเข้าใครออก');
    expect(area).toHaveAccessibleDescription('พื้นที่ยังเหมือนเดิม เลือกเพิ่มหรือนำออกอย่างน้อย 1 หมู่บ้าน');

    await tick(panel, /ต\.สมมติหนึ่ง/);
    await press(panel, 'ดูว่าใครเข้าใครออก');
    expect(area).toHaveAccessibleDescription('ต้องเหลืออย่างน้อย 1 หมู่บ้าน');
    await waitFor(() =>
      expect(within(panel).getByRole('checkbox', { name: /ต\.สมมติหนึ่ง/ })).toHaveFocus(),
    );
    expect(state.sent).toEqual([]);
  });

  it('names the open event in the way of a preview', async () => {
    open(DHO, COORDINATED, {
      '/area/preview': () => refused('AREA_OVERLAPS', 409, { events: ['น้ำท่วมข้างกัน'] }),
    });

    const panel = await asked();

    const why = await within(panel).findByRole('group', { name: 'ดูว่าใครเข้าใครออกไม่ได้' });
    expect(why).toHaveTextContent('“น้ำท่วมข้างกัน”');
    expect(within(panel).queryByRole('button', { name: 'ยืนยันปรับพื้นที่' })).toBeNull();
  });

  it.each([
    ['as it was being previewed', '/area/preview', 'ดูว่าใครเข้าใครออกไม่ได้'],
    ['as it was being saved', '/area', 'ยังไม่ได้บันทึก'],
  ])('never overwrites a change made meanwhile, %s', async (_when, at, title) => {
    const theirs = {
      ...AFTER,
      area: NARROWED.area,
      history: [NARROWED, DECLARED],
      coordination: { ...AFTER.coordination, villageCodes: ['99010101'] },
    };
    const state = open(DHO, COORDINATED, {
      '/area/preview': previewed,
      [at]: (body) => {
        if ((body as { version: number }).version === 2) return previewed();
        state.event = theirs;
        return refused('AREA_CHANGED', 409);
      },
    });

    const panel = await (at === '/area' ? confirmed() : asked());

    const why = await within(panel).findByRole('group', { name: title });
    expect(why).toHaveTextContent('มีคนปรับพื้นที่ไปก่อนแล้ว');
    expect(why).toHaveTextContent('สมปอง ทดสอบ');
    expect(panel).toHaveTextContent('ตอนนี้: ต.สมมติหนึ่ง ม.1 บ้านสมมติเหนือ');
    // What was chosen is kept, and counted again against the area as it now is.
    expect(within(panel).getByRole('checkbox', { name: /ต\.สมมติสอง/ })).toBeChecked();
    expect(within(panel).queryByRole('button', { name: 'ยืนยันปรับพื้นที่' })).toBeNull();
    await press(panel, 'ดูว่าใครเข้าใครออก');
    const counts = await within(panel).findByRole('region', { name: 'ถ้าปรับพื้นที่นี้' });
    expect(counts).toHaveTextContent('เพิ่ม ต.สมมติสอง ทั้งตำบล');
    expect(counts).not.toHaveTextContent('นำออก');
    expect(state.sent.at(-1)).toEqual(['/area/preview', { ...SENT, version: 2 }]);
  });

  it.each([
    [
      'a colleague already made the same change',
      () => refused('AREA_CHANGED', 409),
      'มีคนปรับเป็นพื้นที่นี้ไปก่อนแล้ว',
    ],
    [
      'only the answer was lost',
      () => {
        throw new TypeError('Failed to fetch');
      },
      'ไม่ได้รับคำตอบตอนบันทึก',
    ],
  ])('says so when %s', async (_what, answer, title) => {
    const state = open(DHO, COORDINATED, {
      '/area/preview': previewed,
      '/area': () => {
        state.event = AFTER;
        return answer();
      },
    });

    await confirmed();

    expect(await screen.findByRole('group', { name: title })).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText(/^ปรับพื้นที่แล้ว/)).toBeNull();
  });

  it('is not sure when no answer came and nothing shows it, and can be confirmed again', async () => {
    let tries = 0;
    const state = open(DHO, COORDINATED, {
      '/area/preview': previewed,
      '/area': () => {
        tries += 1;
        if (tries === 1) throw new TypeError('Failed to fetch');
        return Response.json(ADJUSTED);
      },
    });

    const panel = await confirmed();

    expect(await within(panel).findByRole('group', { name: 'ยังไม่แน่ใจว่าบันทึกแล้ว' })).toBeVisible();
    await press(panel, 'ยืนยันปรับพื้นที่');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(state.sent[2]).toEqual(state.sent[1]);
  });

  it.each([
    ['FORBIDDEN', 403, 'เฉพาะผู้ประสานเหตุการณ์ภัยปรับพื้นที่ได้'],
    ['EVENT_CLOSED', 409, 'เหตุการณ์นี้ปิดแล้ว'],
  ])('never tells anyone to try again what %s cannot let through', async (code, status, why) => {
    open(DHO, COORDINATED, {
      '/area/preview': previewed,
      '/area': () => refused(code, status),
    });

    const panel = await confirmed();

    const said = await within(panel).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(said).toHaveTextContent(why);
    expect(said).not.toHaveTextContent('อีกครั้ง');
  });
});

describe("correcting an event's name or start", () => {
  const NEW_NAME = 'น้ำท่วมสมมติ ลุ่มน้ำยม';
  /** 05:30 in Thailand. */
  const EARLIER = '2026-12-14T22:30:00.000Z';
  const saved = (name: string, startedAt: string) => ({
    ...COORDINATED,
    name,
    startedAt,
    history: [{ ...CORRECTED, changedBy: 'สมปอง ทดสอบ' }, DECLARED],
    coordination: { ...COORDINATED.coordination, correctionVersion: 1 },
  });
  const opened = () => openPanel('แก้ชื่อหรือเวลาเริ่ม…', 'แก้ชื่อหรือเวลาเริ่ม');
  const field = (panel: HTMLElement, name: string) => within(panel).getByRole('textbox', { name });
  const fill = async (panel: HTMLElement, name: string, value: string) => {
    await userEvent.clear(field(panel, name));
    await userEvent.type(field(panel, name), value);
  };
  /** Gives another name and an earlier time with a reason, and saves. */
  const corrected = async () => {
    const panel = await opened();
    await fill(panel, 'ชื่อเหตุการณ์', ` ${NEW_NAME} `);
    await fill(panel, 'เวลา', '05:30');
    await fill(panel, 'เหตุผล', ` ${REASON} `);
    await press(panel, 'บันทึก');
    return panel;
  };
  const SENT = { name: NEW_NAME, startedAt: EARLIER, reason: REASON, version: 0 };

  it('opens on what stands, sends it corrected with the reason, and reads everything again', async () => {
    const state = open(DHO, COORDINATED, {
      '/correction': () => {
        state.event = saved(NEW_NAME, EARLIER);
        return Response.json({ eventId: 'e-1', changedAt: CHANGED_AT });
      },
    });

    const panel = await opened();
    expect(field(panel, 'ชื่อเหตุการณ์')).toHaveValue(EVENT_PAGE.name);
    expect(field(panel, 'วัน')).toHaveValue('15');
    expect(field(panel, 'เวลา')).toHaveValue('06:00');
    await press(panel, 'ยกเลิก');
    const { listed, strips } = state;
    await corrected();

    expect(
      await screen.findByText(
        /^แก้แล้ว: ชื่อเป็น “น้ำท่วมสมมติ ลุ่มน้ำยม” · เวลาเริ่มเป็น 15\sธ\.ค\.\s2569\s05:30\sน\. เมื่อ .*10:12\sน\.$/,
      ),
    ).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(state.sent).toEqual([['/correction', SENT]]);
    expect(state.listed).toBeGreaterThan(listed);
    expect(state.strips).toBeGreaterThan(strips);
  });

  it('sends nothing without a change, a name or a reason, or with a start after it was declared', async () => {
    const state = open(DHO, COORDINATED, { '/correction': () => refused('SAVE_FAILED', 503) });
    const panel = await opened();

    await press(panel, 'บันทึก');
    expect(field(panel, 'ชื่อเหตุการณ์')).toHaveAccessibleDescription(
      'ยังเหมือนเดิม แก้ชื่อหรือเวลาเริ่มอย่างน้อยหนึ่งอย่าง',
    );
    expect(field(panel, 'เหตุผล')).toHaveAccessibleDescription('ระบุเหตุผลที่แก้');
    await waitFor(() => expect(field(panel, 'ชื่อเหตุการณ์')).toHaveFocus());

    await userEvent.clear(field(panel, 'ชื่อเหตุการณ์'));
    await fill(panel, 'เวลา', '08:11');
    await press(panel, 'บันทึก');
    expect(field(panel, 'ชื่อเหตุการณ์')).toHaveAccessibleDescription('ยังไม่ได้กรอก');
    expect(field(panel, 'เวลา')).toHaveAccessibleDescription(
      /^ต้องไม่หลังเวลาที่ประกาศเหตุการณ์ \(15\s*ธ\.ค\.\s*2569\s08:10\sน\.\)$/,
    );
    expect(state.sent).toEqual([]);
  });

  it('names the time in the way when a status was recorded before the new start', async () => {
    open(DHO, COORDINATED, {
      '/correction': () =>
        refused('START_AFTER_STATUS', 422, { earliestStatusAt: '2026-12-14T22:15:00.000Z' }),
    });

    const panel = await corrected();

    const why = await within(panel).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(why).toHaveTextContent(
      /มีสถานะการอพยพที่บันทึกไว้ตั้งแต่ 15\s*ธ\.ค\.\s*2569 05:15 น\. เวลาเริ่มต้องไม่หลังจากนั้น/,
    );
    expect(field(panel, 'เหตุผล')).toHaveValue(` ${REASON} `);
  });

  it('never overwrites a correction made meanwhile, and keeps only what was typed', async () => {
    let tries = 0;
    const state = open(DHO, COORDINATED, {
      '/correction': () => {
        tries += 1;
        if (tries > 1) return Response.json({ eventId: 'e-1', changedAt: CHANGED_AT });
        state.event = saved('น้ำท่วมสมมติ ชื่อของคนอื่น', EVENT_PAGE.startedAt);
        return refused('CHANGED_MEANWHILE', 409);
      },
    });
    const panel = await opened();
    await fill(panel, 'เวลา', '05:30');
    await fill(panel, 'เหตุผล', REASON);
    await press(panel, 'บันทึก');

    const why = await within(panel).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(why).toHaveTextContent('มีคนแก้ข้อมูลเหตุการณ์ไปก่อนแล้ว');
    expect(why).toHaveTextContent('สมปอง ทดสอบ');
    // Theirs stands where nothing was typed over it.
    expect(field(panel, 'ชื่อเหตุการณ์')).toHaveValue('น้ำท่วมสมมติ ชื่อของคนอื่น');
    expect(field(panel, 'เวลา')).toHaveValue('05:30');
    await press(panel, 'บันทึก');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(state.sent[1]).toEqual([
      '/correction',
      { name: 'น้ำท่วมสมมติ ชื่อของคนอื่น', startedAt: EARLIER, reason: REASON, version: 1 },
    ]);
  });

  it.each([
    [
      'a colleague already made the same correction',
      () => refused('CHANGED_MEANWHILE', 409),
      'มีคนแก้เป็นแบบนี้ไปก่อนแล้ว',
    ],
    [
      'only the answer was lost',
      () => {
        throw new TypeError('Failed to fetch');
      },
      'ไม่ได้รับคำตอบตอนบันทึก',
    ],
  ])('says so when %s', async (_what, answer, title) => {
    const state = open(DHO, COORDINATED, {
      '/correction': () => {
        state.event = saved(NEW_NAME, EARLIER);
        return answer();
      },
    });

    await corrected();

    expect(await screen.findByRole('group', { name: title })).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText(/^แก้แล้ว/)).toBeNull();
  });

  it.each([
    ['FORBIDDEN', 403, 'เฉพาะผู้ประสานเหตุการณ์ภัยแก้ข้อมูลเหตุการณ์ได้'],
    ['EVENT_CLOSED', 409, 'เหตุการณ์นี้ปิดแล้ว'],
  ])('never tells anyone to try again what %s cannot let through', async (code, status, why) => {
    open(DHO, COORDINATED, { '/correction': () => refused(code, status) });

    const panel = await corrected();

    const said = await within(panel).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(said).toHaveTextContent(why);
    expect(said).not.toHaveTextContent('อีกครั้ง');
  });
});
