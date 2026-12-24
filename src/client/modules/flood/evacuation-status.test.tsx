import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { onlineManager } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  answerWith,
  cellOf,
  EVENT,
  failure,
  listing,
  RECORDED,
  renderAt,
  serve,
  UNIT,
  type SaveAnswer,
} from '@/test/flood-list';
import { DISTRICT_HEALTH_OFFICE } from '@/test/district-health-office';

/**
 * Reading and recording an Evacuation Status from a Flood Event's list (#29; Spec #2
 * stories 39–52), with the API faked at the fetch boundary. Synthetic Data only (ADR-0018).
 */

const stamped = (over: object = {}) => ({
  version: 1,
  recorded: {
    // 10:12 in Thailand.
    effectiveAt: '2026-12-15T03:12:00.000Z',
    enteredAt: '2026-12-15T03:20:00.000Z',
    by: 'สมหญิง ทดสอบ',
    organization: { kind: 'unit', name: 'รพ.สต.สมมติ' },
    ...over,
  },
});
const AWAITING = { status: 'awaiting', ...stamped() };
const withStatus = (evacuationStatus: object) =>
  answerWith({ people: [{ ...RECORDED, evacuationStatus }] });

const stampOf = async (name: string) =>
  within(await cellOf(name, 'สถานะการอพยพ')).getByRole('button');

beforeEach(() => {
  // 11:00 in Thailand on 15 December.
  vi.useFakeTimers({ now: Date.parse('2026-12-15T04:00:00.000Z'), toFake: ['Date'] });
  // The test DOM has no layout to scroll. A browser may answer with a Promise, which no effect may return.
  Element.prototype.scrollIntoView = vi.fn(() => Promise.resolve()) as () => void;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the stamp', () => {
  it.each([
    ['ยังไม่ได้ติดต่อ', { status: 'not_contacted', ...stamped() }],
    ['รออพยพ', AWAITING],
    [
      'อพยพแล้ว',
      { status: 'evacuated', destination: { kind: 'location', name: 'วัดสมมติ' }, ...stamped() },
    ],
    ['อยู่ที่เดิม', { status: 'staying_in_place', reason: 'refused_to_move', ...stamped() }],
    ['ติดต่อไม่ได้', { status: 'unreachable', note: null, ...stamped() }],
  ])('says %s, when it took effect and who recorded it', async (word, status) => {
    serve(UNIT, withStatus(status));
    renderAt();

    const stamp = await stampOf(RECORDED.fullName);
    expect(stamp).toHaveTextContent(new RegExp(`${word}\\s*10:12 · รพ\\.สต\\.สมมติ`));
    expect(stamp).toHaveAccessibleName(
      `อัปเดตสถานะของ ${RECORDED.fullName} ตอนนี้: ${word} 10:12 · รพ.สต.สมมติ`,
    );
  });

  it('says so when nothing is recorded', async () => {
    serve(UNIT, answerWith());
    renderAt();

    const stamp = await stampOf(RECORDED.fullName);
    expect(stamp).toHaveTextContent(/ยังไม่ได้ติดต่อ\s*ยังไม่มีบันทึก/);
    expect(stamp).toHaveAccessibleName(
      `อัปเดตสถานะของ ${RECORDED.fullName} ตอนนี้: ยังไม่ได้ติดต่อ ยังไม่มีบันทึก`,
    );
  });

  it('gives the day of a status from another day, and names the District Health Office', async () => {
    serve(
      UNIT,
      withStatus({
        status: 'awaiting',
        ...stamped({
          effectiveAt: '2026-12-14T15:30:00.000Z',
          organization: { kind: 'district_health_office' },
        }),
      }),
    );
    renderAt();

    expect(await stampOf(RECORDED.fullName)).toHaveTextContent(/14.ธ\.ค\. 22:30 · สสอ\.สมมติ/);
  });
});

const PANEL = 'อัปเดตสถานะการอพยพ';
const panel = () => screen.getByRole('dialog', { name: PANEL });
const choose = (name: string | RegExp) => within(panel()).getByRole('radio', { name });
const saveButton = () => within(panel()).getByRole('button', { name: 'บันทึก' });

/** Opens the panel on the one person listed; keeps what is sent, answered one answer after another. */
async function opened(status: object, ...answers: SaveAnswer[]) {
  const user = userEvent.setup();
  const sent: Record<string, unknown>[] = [];
  serve(UNIT, withStatus(status), [], (update) => {
    sent.push(update);
    const answer = answers.shift();
    if (!answer) throw new Error('One save more than was expected');
    return answer(update);
  });
  renderAt();
  await user.click(await stampOf(RECORDED.fullName));
  return { user, sent };
}
const NOTHING = RECORDED.evacuationStatus;
const saved =
  (current: object, becameCurrent = true): SaveAnswer =>
  () =>
    Response.json({ becameCurrent, current }, { status: 201 });

describe('the update panel', () => {
  it('names the person and how they stand, and offers the five statuses, none chosen', async () => {
    await opened({
      status: 'evacuated',
      destination: { kind: 'elsewhere', note: 'บ้านญาติสมมติ' },
      ...stamped(),
    });

    expect(panel()).toHaveTextContent(`${RECORDED.fullName} · ม.1 บ้านสมมติเหนือ`);
    expect(panel()).toHaveTextContent('ตอนนี้: อพยพแล้ว ไปที่ บ้านญาติสมมติ');
    expect(panel()).toHaveTextContent('10:12 · รพ.สต.สมมติ บันทึกโดย สมหญิง ทดสอบ');
    const options = within(screen.getByRole('group', { name: 'สถานะใหม่' })).getAllByRole('radio');
    expect(options.map((option) => option.closest('label')?.textContent)).toEqual([
      'ยังไม่ได้ติดต่อ',
      'รออพยพ',
      'อพยพแล้ว',
      'อยู่ที่เดิม',
      'ติดต่อไม่ได้',
    ]);
    for (const option of options) expect(option).not.toBeChecked();
  });

  it('keeps the Synthetic Data label in view over the page it covers (DESIGN.md)', async () => {
    await opened(NOTHING);
    expect(within(panel()).getByText('ข้อมูลสมมติ')).toBeVisible();
  });

  it('gives the day of a status from yesterday, though the list was read before midnight', async () => {
    // 00:05 in Thailand on 16 December; the list says it was read at 10:00 on the 15th.
    vi.setSystemTime(Date.parse('2026-12-15T17:05:00.000Z'));
    await opened(AWAITING);
    expect(panel()).toHaveTextContent(/15 ธ\.ค\. 10:12 · รพ\.สต\.สมมติ/);
  });

  it.each([
    [{ status: 'evacuated', destination: { kind: 'location', name: null } }, 'ไม่ทราบจุดอพยพ'],
    [{ status: 'staying_in_place', reason: null }, 'ไม่ทราบเหตุผล'],
  ])('names what a record cannot say as missing: %o', async (status, said) => {
    await opened({ ...status, ...stamped({ organization: { kind: 'unit', name: null } }) });
    expect(panel()).toHaveTextContent(said);
    expect(panel()).toHaveTextContent('ไม่ทราบชื่อหน่วย');
  });

  it('saves in a few taps, closes, and says the status and the time', async () => {
    const { user, sent } = await opened(NOTHING, saved(AWAITING));

    await user.click(choose('รออพยพ'));
    await user.click(saveButton());

    // Nobody changed the time, so the server's clock gives it.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toEqual([{ person: 'h-recorded', seenVersion: 0, status: 'awaiting' }]);
    const stamp = await stampOf(RECORDED.fullName);
    expect(stamp).toHaveTextContent(/รออพยพ\s*10:12 · รพ\.สต\.สมมติ/);
    await waitFor(() => expect(stamp).toHaveFocus());
    expect(await cellOf(RECORDED.fullName, 'สถานะการอพยพ')).toHaveTextContent(
      'บันทึกแล้ว: รออพยพ เมื่อ 10:12 น.',
    );
    expect(screen.getByText(`${RECORDED.fullName} บันทึกแล้ว: รออพยพ เมื่อ 10:12 น.`)).toHaveAttribute(
      'role',
      'status',
    );
  });

  it('opens again after a save, for the next person, without the last message', async () => {
    const { user } = await opened(NOTHING, saved(AWAITING));
    await user.click(choose('รออพยพ'));
    await user.click(saveButton());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(await stampOf(RECORDED.fullName));

    expect(panel()).toBeVisible();
    expect(choose('รออพยพ')).not.toBeChecked();
    expect(await cellOf(RECORDED.fullName, 'สถานะการอพยพ')).not.toHaveTextContent('บันทึกแล้ว');
  });

  it('says so when a late entry joined the history and another status stays current', async () => {
    const { user } = await opened(AWAITING, saved({ ...AWAITING, version: 2 }, false));

    await user.click(choose('ยังไม่ได้ติดต่อ'));
    await user.click(saveButton());

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const cell = await cellOf(RECORDED.fullName, 'สถานะการอพยพ');
    expect(cell).toHaveTextContent(
      'บันทึก ยังไม่ได้ติดต่อ ลงประวัติแล้ว สถานะปัจจุบันยังเป็น รออพยพ เมื่อ 10:12 น. เพราะเกิดขึ้นทีหลัง',
    );
  });

  it.each([
    [
      'ยกเลิก',
      (user: ReturnType<typeof userEvent.setup>) =>
        user.click(within(panel()).getByRole('button', { name: 'ยกเลิก' })),
    ],
    ['Escape', (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
  ])('records nothing when left by %s, and gives the keyboard back', async (_by, leave) => {
    const { user, sent } = await opened(NOTHING);
    await user.click(choose('รออพยพ'));

    await leave(user);

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toEqual([]);
    const stamp = await stampOf(RECORDED.fullName);
    await waitFor(() => expect(stamp).toHaveFocus());
  });

  it('sends once however often it is pressed, and cannot be left until it is answered', async () => {
    let arrive = () => {};
    const arrived = new Promise<void>((resolve) => (arrive = resolve));
    const { user, sent } = await opened(NOTHING, async (update) => {
      await arrived;
      return saved(AWAITING)(update);
    });
    await user.click(choose('รออพยพ'));
    await user.click(saveButton());

    const saving = await within(panel()).findByRole('button', { name: 'กำลังบันทึก…' });
    await user.click(saving);
    await user.keyboard('{Escape}');
    await user.click(within(panel()).getByRole('button', { name: 'ยกเลิก' }));
    expect(panel()).toBeVisible();

    arrive();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toHaveLength(1);
  });
});

describe('what a status needs before it is saved', () => {
  const location = () => within(panel()).getByLabelText('จุดอพยพ');

  it('sends an Evacuation Location of the list for evacuated, and none is chosen unasked', async () => {
    const { user, sent } = await opened(NOTHING, saved(AWAITING));
    await user.click(choose('อพยพแล้ว'));
    expect(location()).toHaveValue('');
    await user.click(saveButton());

    expect(location()).toHaveAccessibleDescription('ยังไม่ได้เลือก');
    expect(location()).toHaveFocus();
    expect(sent).toEqual([]);

    await user.selectOptions(location(), 'วัดสมมติ (ม.1 บ้านสมมติเหนือ)');
    expect(location()).not.toHaveAccessibleDescription();
    await user.click(saveButton());
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      status: 'evacuated',
      destination: { kind: 'location', locationId: 'el-temple' },
    });
  });

  it('takes a place off the list only with a short note of where', async () => {
    const { user, sent } = await opened(NOTHING, saved(AWAITING));
    await user.click(choose('อพยพแล้ว'));
    await user.selectOptions(location(), 'ที่อื่นนอกรายการ');
    await user.click(saveButton());

    const where = within(panel()).getByLabelText('ไปที่ไหน');
    expect(where).toHaveAccessibleDescription('ยังไม่ได้กรอก');
    expect(where).toHaveFocus();
    expect(sent).toEqual([]);

    await user.type(where, ' บ้านญาติสมมติ ');
    await user.click(saveButton());
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ destination: { kind: 'elsewhere', note: 'บ้านญาติสมมติ' } });
  });

  it('comes with the planned place chosen, once there is a plan', async () => {
    const user = userEvent.setup();
    const planned = { ...RECORDED, plannedEvacuationLocation: { locationId: 'el-school' } };
    serve(UNIT, answerWith({ people: [planned] }));
    renderAt();
    await user.click(await stampOf(RECORDED.fullName));

    await user.click(choose('อพยพแล้ว'));

    expect(location()).toHaveDisplayValue('โรงเรียนสมมติ');
  });

  it('needs one of two reasons for staying in place', async () => {
    const { user, sent } = await opened(NOTHING, saved(AWAITING));
    await user.click(choose('อยู่ที่เดิม'));
    await user.click(saveButton());

    const reasons = within(panel()).getByRole('group', { name: 'เหตุผลที่อยู่ที่เดิม' });
    expect(reasons).toHaveAccessibleDescription('ยังไม่ได้เลือก');
    expect(within(reasons).getAllByRole('radio')).toHaveLength(2);
    expect(choose('ไม่ยอมย้าย')).toHaveFocus();
    expect(sent).toEqual([]);

    await user.click(choose('ประเมินแล้วว่าปลอดภัย'));
    await user.click(saveButton());
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ status: 'staying_in_place', reason: 'judged_safe' });
  });

  it.each([
    ['without a note', '', {}],
    ['with a note', 'โทร 2 ครั้ง', { note: 'โทร 2 ครั้ง' }],
  ])('takes unreachable %s', async (_label, typed, note) => {
    const { user, sent } = await opened(NOTHING, saved(AWAITING));
    await user.click(choose('ติดต่อไม่ได้'));
    if (typed) await user.type(within(panel()).getByLabelText(/ลองติดต่ออย่างไรแล้ว/), typed);
    await user.click(saveButton());

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({
      person: 'h-recorded',
      seenVersion: 0,
      status: 'unreachable',
      ...note,
    });
  });

  it('asks for a status when none is chosen', async () => {
    const { user, sent } = await opened(NOTHING);
    await user.click(saveButton());

    expect(screen.getByRole('group', { name: 'สถานะใหม่' })).toHaveAccessibleDescription(
      'ยังไม่ได้เลือก',
    );
    expect(choose('ยังไม่ได้ติดต่อ')).toHaveFocus();
    expect(sent).toEqual([]);
  });
});

describe('the Effective Time', () => {
  const time = () => within(panel()).getByLabelText('เวลา');
  const day = () => within(panel()).getByLabelText('วัน');
  async function setTo(user: ReturnType<typeof userEvent.setup>, field: HTMLElement, to: string) {
    await user.clear(field);
    await user.type(field, to);
  }

  it('is now unless changed, and may be earlier', async () => {
    const { user, sent } = await opened(NOTHING, saved(AWAITING));
    const when = screen.getByRole('group', { name: 'วันที่เกิดขึ้นจริง' });
    expect(within(when).getByLabelText('วัน')).toHaveValue('15');
    expect(time()).toHaveValue('11:00');

    await user.click(choose('รออพยพ'));
    await setTo(user, time(), '1012');
    await user.click(saveButton());

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ effectiveAt: '2026-12-15T03:12:00.000Z' });
  });

  it.each([
    ['later today', '11:01', '15', 'เวลา', 'ต้องไม่เลยเวลานี้'],
    ['tomorrow', '08:00', '16', 'วัน', 'ต้องไม่เลยวันนี้'],
    ['no time at all', '25:00', '15', 'เวลา', 'กรอกเป็นเวลา 24 ชั่วโมง เช่น 20:30'],
    ['before the event began', '05:59', '15', 'เวลา', 'ต้องไม่ก่อนเหตุการณ์เริ่ม 06:00 น.'],
    ['the day before', '08:00', '14', 'วัน', 'ต้องไม่ก่อนเหตุการณ์เริ่ม 06:00 น.'],
  ])('is never %s', async (_label, at, on, field, said) => {
    const { user, sent } = await opened(NOTHING);
    await user.click(choose('รออพยพ'));
    await setTo(user, day(), on);
    await setTo(user, time(), at);
    await user.click(saveButton());

    expect(within(panel()).getByText(said)).toBeVisible();
    expect(within(panel()).getByLabelText(field)).toHaveFocus();
    expect(sent).toEqual([]);
  });
});

describe('a save that did not happen', () => {
  const refusal =
    (status: number, code: string, details?: object): SaveAnswer =>
    () =>
      Response.json({ error: { code, message: 'x', details } }, { status });
  /** The choice is still there, the stamp has not moved, and pressing again saves it. */
  async function keepsTheChoice(user: ReturnType<typeof userEvent.setup>) {
    expect(choose('รออพยพ')).toBeChecked();
    expect(await stampOf(RECORDED.fullName)).toHaveTextContent('ยังไม่ได้ติดต่อ');
    await user.click(saveButton());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await stampOf(RECORDED.fullName)).toHaveTextContent('รออพยพ');
  }

  it('says exactly so when the Audit Log cannot be written', async () => {
    const { user } = await opened(NOTHING, refusal(503, 'AUDIT_UNAVAILABLE'), saved(AWAITING));
    await user.click(choose('รออพยพ'));
    await user.click(saveButton());

    const said = await within(panel()).findByText(
      'บันทึกไม่สำเร็จ: ระบบบันทึกประวัติการใช้งานไม่ได้ สถานะยังเป็นค่าเดิม กรุณาลองอีกครั้ง',
    );
    await waitFor(() => expect(said.closest('[role=group]')).toHaveFocus());
    await keepsTheChoice(user);
  });

  it.each([
    ['the server failed', refusal(503, 'SAVE_FAILED'), 'ระบบขัดข้องชั่วคราว'],
    ['the event closed meanwhile', refusal(409, 'EVENT_CLOSED'), 'เหตุการณ์นี้ปิดแล้ว จึงบันทึกสถานะไม่ได้'],
    [
      'they are no longer on the list',
      refusal(409, 'PERSON_NOT_ON_LIST'),
      'คนนี้ไม่อยู่ในรายชื่อของเหตุการณ์แล้ว',
    ],
    [
      'the clock of the phone is ahead',
      refusal(422, 'EFFECTIVE_IN_FUTURE'),
      'เวลาที่กรอกเลยเวลาปัจจุบันของระบบ',
    ],
  ])('keeps the choice when %s', async (_label, answer, said) => {
    const { user } = await opened(NOTHING, answer, saved(AWAITING));
    await user.click(choose('รออพยพ'));
    await user.click(saveButton());

    expect(await within(panel()).findByText('ยังไม่ได้บันทึก')).toBeVisible();
    expect(within(panel()).getByText(said)).toBeVisible();
    await keepsTheChoice(user);
  });

  it.each([
    ['the signal is lost', true],
    ['the phone knows it has none', false],
  ])('says it is not sure when %s, and that saving again is safe', async (_label, online) => {
    const lost: SaveAnswer = () => {
      throw new TypeError('Failed to fetch');
    };
    const { user } = await opened(NOTHING, lost, saved(AWAITING));
    await user.click(choose('รออพยพ'));
    onlineManager.setOnline(online);
    try {
      await user.click(saveButton());

      expect(await within(panel()).findByText('ยังไม่แน่ใจว่าบันทึกแล้ว')).toBeVisible();
      expect(panel()).toHaveTextContent('กดบันทึกอีกครั้งได้ ถ้าบันทึกไปแล้วจะไม่ซ้ำ');
      await keepsTheChoice(user);
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it('shows the newer status when a colleague was first, and saves over it only when pressed again', async () => {
    const newer = {
      status: 'evacuated',
      destination: { kind: 'location', name: 'วัดสมมติ' },
      ...stamped({ by: 'สมศักดิ์ ทดสอบ' }),
    };
    const { user, sent } = await opened(
      NOTHING,
      refusal(409, 'STATUS_CHANGED', { current: newer }),
      saved({ ...AWAITING, version: 2 }),
    );
    await user.click(choose('รออพยพ'));
    await user.click(saveButton());

    expect(await within(panel()).findByText('ยังไม่ได้บันทึก มีคนบันทึกสถานะใหม่กว่าแล้ว')).toBeVisible();
    expect(panel()).toHaveTextContent('ตอนนี้: อพยพแล้ว ไปที่ วัดสมมติ');
    expect(panel()).toHaveTextContent('บันทึกโดย สมศักดิ์ ทดสอบ');
    // The list behind shows it too, whatever is decided here.
    expect(await stampOf(RECORDED.fullName)).toHaveTextContent('อพยพแล้ว');
    expect(choose('รออพยพ')).toBeChecked();
    expect(sent).toHaveLength(1);

    await user.click(saveButton());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent[1]).toMatchObject({ status: 'awaiting', seenVersion: 1 });
  });

  it('says it was a late entry, and not a newer status, that came between', async () => {
    const { user } = await opened(
      AWAITING,
      refusal(409, 'STATUS_CHANGED', { current: { ...AWAITING, version: 2 } }),
    );
    await user.click(choose('ติดต่อไม่ได้'));
    await user.click(saveButton());

    expect(await within(panel()).findByText('ยังไม่ได้บันทึก มีคนเพิ่มบันทึกย้อนหลังของคนนี้')).toBeVisible();
    expect(panel()).toHaveTextContent('สถานะปัจจุบันยังเป็น รออพยพ');
    expect(panel()).not.toHaveTextContent('สถานะใหม่กว่า');
  });

  it('finishes turning the page when a save comes first', async () => {
    const user = userEvent.setup();
    let arrive = () => {};
    const arrived = new Promise<void>((resolve) => (arrive = resolve));
    const second = { ...RECORDED, handle: 'h-51', fullName: 'นายสมมติ หน้าสอง' };
    serve(
      UNIT,
      async (url) => {
        if (url.searchParams.get('page') === '1') return Response.json(listing({ total: 51 }));
        await arrived;
        return Response.json(listing({ people: [second], page: 2, total: 51 }));
      },
      [],
      saved(AWAITING),
    );
    renderAt();
    await stampOf(RECORDED.fullName);
    await user.click(screen.getByRole('button', { name: 'หน้าถัดไป' }));
    await user.click(await stampOf(RECORDED.fullName));
    await user.click(choose('รออพยพ'));
    await user.click(saveButton());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    arrive();

    expect(await stampOf(second.fullName)).toBeVisible();
  });

  it.each([
    ['has expired', 401, 'SESSION_EXPIRED', undefined, 'การเข้าสู่ระบบหมดอายุแล้ว'],
    [
      'is no longer approved',
      403,
      'NOT_APPROVED',
      {
        signInReference: 'SYN-0001',
        syntheticDataLabel: true,
        districtHealthOffice: DISTRICT_HEALTH_OFFICE,
      },
      'บัญชีนี้ยังใช้ Care Map ไม่ได้',
    ],
  ])(
    'says the status was not saved when the sign-in %s',
    async (_l, status, code, details, title) => {
      const { user } = await opened(NOTHING, refusal(status, code, details));
      await user.click(choose('รออพยพ'));
      await user.click(saveButton());

      expect(await screen.findByRole('heading', { name: title })).toBeVisible();
      expect(screen.getByText(/สิ่งที่เพิ่งกดบันทึกยังไม่ได้บันทึก/)).toBeVisible();
      expect(screen.queryByText(RECORDED.fullName)).toBeNull();
    },
  );

  it('reads the list again when it was read anew while the panel was open', async () => {
    const user = userEvent.setup();
    const rows = [
      { ...RECORDED },
      // Every reading gives new handles, so the row of the panel's person is no longer found.
      { ...RECORDED, handle: 'h-second' },
      { ...RECORDED, handle: 'h-third', evacuationStatus: AWAITING },
    ];
    serve(UNIT, () => Response.json(listing({ people: [rows.shift()] })), [], saved(AWAITING));
    const queryClient = renderAt();
    await user.click(await stampOf(RECORDED.fullName));
    await queryClient.refetchQueries({ queryKey: ['flood', 'event-list'] });

    await user.click(choose('รออพยพ'));
    await user.click(saveButton());

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(async () => expect(await stampOf(RECORDED.fullName)).toHaveTextContent('รออพยพ'));
    await waitFor(() => expect(document.body).not.toHaveFocus());
    // No row is known to be theirs now, so it is said above the list, for everyone to see.
    const said = screen.getByText(`${RECORDED.fullName} บันทึกแล้ว: รออพยพ เมื่อ 10:12 น.`);
    expect(said).not.toHaveClass('sr-only');
  });

  it('goes with the list once that is refused', async () => {
    const user = userEvent.setup();
    const answers = [answerWith(), failure(409, 'EVENT_CLOSED')];
    serve(UNIT, (url) => answers.shift()!(url));
    const queryClient = renderAt();
    await user.click(await stampOf(RECORDED.fullName));

    await queryClient.refetchQueries({ queryKey: ['flood', 'event-list'] });

    expect(await screen.findByText(/เหตุการณ์นี้ปิดแล้ว/)).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText(EVENT.name)).toBeNull();
  });
});
