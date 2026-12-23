import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  answerWith,
  BARE,
  cellOf,
  LIST,
  listing,
  RECORDED,
  renderAt,
  serve,
  UNIT,
  type SaveAnswer,
} from '@/test/flood-list';

/**
 * Evacuation Priority and Priority Override on a Flood Event's list (#31; Spec #2 stories 18,
 * 29 and 53–59), with the API faked at the fetch boundary, for presentation rules only.
 * Synthetic Data only (ADR-0018).
 */

const CRITERIA = {
  version: 'synthetic-1',
  inputs: ['devices'],
  statement: 'เกณฑ์สมมติ',
  approval: 'provisional',
};
const HIGH = { state: 'calculated', level: 'high', criteriaVersion: 'synthetic-1' };
const MID = { state: 'calculated', level: 'mid', criteriaVersion: 'synthetic-1' };

beforeEach(() => {
  // The test DOM has no layout to scroll.
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('order numbers', () => {
  it('numbers each person by the order the server gave, while criteria are in force', async () => {
    serve(
      UNIT,
      answerWith({
        priorityCriteria: CRITERIA,
        people: [
          { ...RECORDED, orderNumber: 1, priority: HIGH },
          { ...BARE, orderNumber: 2, priority: MID },
        ],
        total: 2,
      }),
    );
    renderAt();

    expect(await cellOf(RECORDED.fullName, 'ลำดับ')).toHaveTextContent('1');
    expect(await cellOf(BARE.fullName, 'ลำดับ')).toHaveTextContent('2');
  });

  it('gives no order number while no criteria are in force: the order is not one of urgency', async () => {
    serve(UNIT, answerWith());
    renderAt();

    await cellOf(RECORDED.fullName, 'ความสำคัญ');
    expect(screen.queryByRole('columnheader', { name: 'ลำดับ' })).toBeNull();
    expect(within(await cellOf(RECORDED.fullName, 'ชื่อและที่อยู่')).queryByText(/ลำดับ/)).toBeNull();
  });
});

const OVERRIDE = {
  level: 'high',
  reason: 'ติดเตียง น้ำขึ้นเร็ว',
  recorded: {
    // 09:40 in Thailand.
    effectiveAt: '2026-12-15T02:40:00.000Z',
    enteredAt: '2026-12-15T02:40:00.000Z',
    by: 'สมหญิง ทดสอบ',
    organization: { kind: 'district_health_office' },
  },
};

describe('a Priority Override in the list', () => {
  it('shows the level in force, who made it, and the calculated value unchanged beside it', async () => {
    serve(
      UNIT,
      answerWith({
        priorityCriteria: CRITERIA,
        people: [{ ...RECORDED, orderNumber: 1, priority: MID, priorityOverride: OVERRIDE }],
      }),
    );
    renderAt();

    expect(await cellOf(RECORDED.fullName, 'ความสำคัญ')).toHaveTextContent(
      /สูง\s*ปรับโดย สสอ\.สมมติ · คำนวณได้ กลาง$/,
    );
  });

  it('keeps saying the calculated value cannot be worked out, never that it is low', async () => {
    serve(
      UNIT,
      answerWith({
        priorityCriteria: CRITERIA,
        people: [
          {
            ...BARE,
            orderNumber: 1,
            priority: {
              state: 'not_calculable',
              reasons: ['adl_not_assessed'],
              criteriaVersion: 'synthetic-1',
            },
            priorityOverride: { ...OVERRIDE, level: 'mid' },
          },
        ],
      }),
    );
    renderAt();

    const cell = await cellOf(BARE.fullName, 'ความสำคัญ');
    expect(cell).toHaveTextContent(/กลาง\s*ปรับโดย สสอ\.สมมติ · คำนวณได้: ยังคำนวณไม่ได้$/);
    expect(cell).not.toHaveTextContent('ต่ำ');
  });
});

describe('sorting the list', () => {
  const sorted = (heading: string) =>
    screen.getByRole('columnheader', { name: heading }).getAttribute('aria-sort');

  it('sorts by name or status on asking, each person keeping their order number', async () => {
    const user = userEvent.setup();
    const asked = serve(
      UNIT,
      answerWith({
        priorityCriteria: CRITERIA,
        people: [{ ...RECORDED, orderNumber: 7, priority: HIGH }],
      }),
    );
    renderAt();
    expect(await cellOf(RECORDED.fullName, 'ลำดับ')).toHaveTextContent('7');
    expect(sorted('ลำดับ')).toBe('ascending');

    await user.click(screen.getByRole('button', { name: 'ชื่อและที่อยู่' }));
    await waitFor(() => expect(asked).toContain(`${LIST}?page=1&sort=name`));
    expect(
      await screen.findByText('เรียงตามชื่อ · เลขลำดับยังเป็นลำดับชั่วคราว (เกณฑ์ยังรออนุมัติ)'),
    ).toBeVisible();
    expect(sorted('ชื่อและที่อยู่')).toBe('ascending');
    expect(sorted('ลำดับ')).toBeNull();
    expect(await cellOf(RECORDED.fullName, 'ลำดับ')).toHaveTextContent('7');

    await user.click(screen.getByRole('button', { name: 'สถานะการอพยพ' }));
    await waitFor(() => expect(asked).toContain(`${LIST}?page=1&sort=status`));
    expect(
      await screen.findByText('เรียงตามสถานะการอพยพ · เลขลำดับยังเป็นลำดับชั่วคราว (เกณฑ์ยังรออนุมัติ)'),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'เรียงตามลำดับความสำคัญ' }));
    expect(await screen.findByText(/^เรียงตามความสำคัญ/)).toBeVisible();
    expect(screen.getByTestId('address')).toHaveTextContent(/^\/flood\/events\/e-1$/);
    expect(sorted('ลำดับ')).toBe('ascending');
  });

  it('still says the order numbers are provisional while sorted by another column', async () => {
    serve(
      UNIT,
      answerWith({
        priorityCriteria: CRITERIA,
        people: [{ ...RECORDED, orderNumber: 1, priority: MID }],
      }),
    );
    renderAt('/flood/events/e-1?sort=status');

    expect(
      await screen.findByText('เรียงตามสถานะการอพยพ · เลขลำดับยังเป็นลำดับชั่วคราว (เกณฑ์ยังรออนุมัติ)'),
    ).toBeVisible();
  });

  it('leads back to the order by place while no criteria are in force', async () => {
    const user = userEvent.setup();
    serve(UNIT, answerWith());
    renderAt('/flood/events/e-1?sort=name');

    expect(await screen.findByText('เรียงตามชื่อ')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'เรียงตามหมู่บ้านและบ้านเลขที่' }));
    expect(await screen.findByText(/ยังไม่ได้เรียงตามความเร่งด่วน/)).toBeVisible();
    expect(screen.getByTestId('address')).toHaveTextContent(/^\/flood\/events\/e-1$/);
  });
});

const OVERRIDING = { ...UNIT, roles: [{ role: 'district_health_office_staff' }] };
const ORDERED = { ...RECORDED, orderNumber: 1, priority: MID };
const overrideButton = (name: string) =>
  screen.queryByRole('button', { name: `ปรับความสำคัญของ ${name}` });

describe('who is offered an override', () => {
  it('offers it to whoever holds the permission while criteria are in force', async () => {
    serve(
      OVERRIDING,
      answerWith({ priorityCriteria: CRITERIA, mayOverridePriority: true, people: [ORDERED] }),
    );
    renderAt();

    await cellOf(RECORDED.fullName, 'ความสำคัญ');
    expect(overrideButton(RECORDED.fullName)).toBeVisible();
  });

  it('offers nothing without the permission', async () => {
    serve(UNIT, answerWith({ priorityCriteria: CRITERIA, people: [ORDERED] }));
    renderAt();

    await cellOf(RECORDED.fullName, 'ความสำคัญ');
    expect(overrideButton(RECORDED.fullName)).toBeNull();
  });

  it('offers nothing while no criteria are in force, since none gives a level', async () => {
    serve(OVERRIDING, answerWith({ mayOverridePriority: true }));
    renderAt();

    await cellOf(RECORDED.fullName, 'ความสำคัญ');
    expect(overrideButton(RECORDED.fullName)).toBeNull();
  });
});

const OVERRIDE_PATH = '/api/modules/flood/events/e-1/priority-override';
const WITHDRAW_PATH = `${OVERRIDE_PATH}/withdrawal`;
const PANEL = 'ปรับความสำคัญ';
const panel = () => screen.getByRole('dialog', { name: PANEL });
const withdrawalPanel = () => screen.getByRole('dialog', { name: 'ถอนการปรับความสำคัญ' });

/** The list as an overriding reader sees it, first as `before`, then as `after` once anything is saved. */
async function openPanel(
  before: object,
  answers: { override?: SaveAnswer; withdrawal?: SaveAnswer; after?: object } = {},
) {
  const user = userEvent.setup();
  const sent: { path: string; body: Record<string, unknown> }[] = [];
  let person = before;
  const kept =
    (path: string, answer: SaveAnswer | undefined): SaveAnswer =>
    (body) => {
      sent.push({ path, body });
      if (!answer) throw new Error(`Nothing was to be sent to ${path}`);
      person = answers.after ?? person;
      return answer(body);
    };
  serve(
    OVERRIDING,
    () =>
      Response.json(
        listing({ priorityCriteria: CRITERIA, mayOverridePriority: true, people: [person] }),
      ),
    [],
    undefined,
    {
      [OVERRIDE_PATH]: kept(OVERRIDE_PATH, answers.override),
      [WITHDRAW_PATH]: kept(WITHDRAW_PATH, answers.withdrawal),
    },
  );
  renderAt();
  await user.click(await screen.findByRole('button', { name: /^ปรับความสำคัญของ/ }));
  return { user, sent };
}
const saved = (kind: string) => () => Response.json({ saved: kind }, { status: 201 });
const refused =
  (status: number, code: string): SaveAnswer =>
  () =>
    Response.json({ error: { code, message: 'x' } }, { status });

describe('making an override', () => {
  it('names the person and the calculated value, and saves the level chosen with its reason', async () => {
    const { user, sent } = await openPanel(ORDERED, {
      override: saved('override'),
      after: { ...ORDERED, priorityOverride: OVERRIDE },
    });

    expect(panel()).toHaveTextContent(`ลำดับ 1 · ${RECORDED.fullName} · ม.1 บ้านสมมติเหนือ`);
    expect(panel()).toHaveTextContent('คำนวณได้ กลาง (เกณฑ์ synthetic-1)');
    await user.click(within(panel()).getByRole('radio', { name: 'สูง' }));
    await user.type(within(panel()).getByLabelText('เหตุผล'), 'ติดเตียง น้ำขึ้นเร็ว');
    await user.click(within(panel()).getByRole('button', { name: 'บันทึก' }));

    expect(sent).toEqual([
      {
        path: OVERRIDE_PATH,
        body: { person: RECORDED.handle, level: 'high', reason: 'ติดเตียง น้ำขึ้นเร็ว' },
      },
    ]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText(`ปรับความสำคัญของ ${RECORDED.fullName} เป็น สูง แล้ว`)).toBeVisible();
    expect(await cellOf(RECORDED.fullName, 'ความสำคัญ')).toHaveTextContent(
      /สูง\s*ปรับโดย สสอ\.สมมติ · คำนวณได้ กลาง/,
    );
  });

  it('sends nothing without a level and a reason, and says what is missing', async () => {
    const { user, sent } = await openPanel(ORDERED);

    await user.click(within(panel()).getByRole('button', { name: 'บันทึก' }));

    expect(sent).toEqual([]);
    expect(panel()).toHaveTextContent('เลือกระดับความสำคัญ');
    expect(panel()).toHaveTextContent('ระบุเหตุผลที่ปรับ');
    await user.type(within(panel()).getByLabelText('เหตุผล'), '   ');
    await user.click(within(panel()).getByRole('radio', { name: 'ต่ำ' }));
    await user.click(within(panel()).getByRole('button', { name: 'บันทึก' }));
    expect(sent).toEqual([]);
    expect(panel()).toHaveTextContent('ระบุเหตุผลที่ปรับ');
  });

  it.each([
    ['sorted another way', () => screen.getByRole('button', { name: 'ชื่อและที่อยู่' })],
    ['filtered', () => screen.getByRole('checkbox', { name: 'พึ่งอุปกรณ์การแพทย์' })],
  ])('lets the saved message go once the list is %s', async (_, change) => {
    const { user } = await openPanel(ORDERED, {
      override: saved('override'),
      after: { ...ORDERED, priorityOverride: OVERRIDE },
    });
    await user.click(within(panel()).getByRole('radio', { name: 'สูง' }));
    await user.type(within(panel()).getByLabelText('เหตุผล'), 'ติดเตียง');
    await user.click(within(panel()).getByRole('button', { name: 'บันทึก' }));
    const notice = `ปรับความสำคัญของ ${RECORDED.fullName} เป็น สูง แล้ว`;
    expect(await screen.findByText(notice)).toBeVisible();

    await user.click(change());

    expect(screen.queryByText(notice)).toBeNull();
  });

  it('marks the calculated level as the one in force while nothing overrides it', async () => {
    await openPanel(ORDERED);

    expect(within(panel()).getByRole('radio', { name: 'กลาง' })).toHaveAccessibleDescription(
      'ระดับตอนนี้ · ค่าที่คำนวณได้',
    );
  });

  it('clears only what was put right, so what is still missing stays said', async () => {
    const { user } = await openPanel(ORDERED);

    await user.click(within(panel()).getByRole('button', { name: 'บันทึก' }));
    await user.click(within(panel()).getByRole('radio', { name: 'สูง' }));

    expect(panel()).not.toHaveTextContent('เลือกระดับความสำคัญ');
    expect(panel()).toHaveTextContent('ระบุเหตุผลที่ปรับ');
    await user.type(within(panel()).getByLabelText('เหตุผล'), 'ติดเตียง');
    expect(panel()).not.toHaveTextContent('ระบุเหตุผลที่ปรับ');
  });

  it('says why the server refused, and keeps what was chosen', async () => {
    const { user } = await openPanel(ORDERED, { override: refused(403, 'FORBIDDEN') });

    await user.click(within(panel()).getByRole('radio', { name: 'สูง' }));
    await user.type(within(panel()).getByLabelText('เหตุผล'), 'ติดเตียง');
    await user.click(within(panel()).getByRole('button', { name: 'บันทึก' }));

    expect(await within(panel()).findByText(/ยังไม่ได้บันทึก/)).toBeVisible();
    expect(panel()).toHaveTextContent('บัญชีนี้ไม่มีสิทธิ์ปรับความสำคัญ');
    expect(within(panel()).getByRole('radio', { name: 'สูง' })).toBeChecked();
    expect(within(panel()).getByLabelText('เหตุผล')).toHaveValue('ติดเตียง');
  });
});

describe('withdrawing an override', () => {
  const OVERRIDDEN = { ...ORDERED, priorityOverride: OVERRIDE };
  beforeEach(() => {
    // 11:00 in Thailand on 15 December, the day the override was made.
    vi.useFakeTimers({ now: Date.parse('2026-12-15T04:00:00.000Z'), toFake: ['Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the override in force, and withdraws it with a reason, the calculated value standing alone', async () => {
    const { user, sent } = await openPanel(OVERRIDDEN, {
      withdrawal: saved('withdrawal'),
      after: ORDERED,
    });

    expect(panel()).toHaveTextContent('ตอนนี้: สูง ปรับโดย สสอ.สมมติ 09:40 บันทึกโดย สมหญิง ทดสอบ');
    expect(panel()).toHaveTextContent('เหตุผล: ติดเตียง น้ำขึ้นเร็ว');
    await user.type(within(panel()).getByLabelText('เหตุผล'), 'เหตุผลของการปรับ');
    await user.click(within(panel()).getByRole('button', { name: 'ถอนการปรับ…' }));
    const withdrawal = withdrawalPanel();
    expect(within(withdrawal).queryByRole('radio')).toBeNull();
    expect(withdrawal).toHaveTextContent('ความสำคัญจะกลับเป็น กลาง ตามที่คำนวณได้ และลำดับอาจเปลี่ยน');
    // A reason written for another change is never sent as this one's.
    expect(within(withdrawal).getByLabelText('เหตุผล')).toHaveValue('');
    expect(within(withdrawal).getByLabelText('เหตุผล')).toHaveFocus();
    // Where the keyboard lands, what the withdrawal does is heard.
    expect(within(withdrawal).getByLabelText('เหตุผล')).toHaveAccessibleDescription(
      'ความสำคัญจะกลับเป็น กลาง ตามที่คำนวณได้ และลำดับอาจเปลี่ยน',
    );
    await user.click(within(withdrawal).getByRole('button', { name: 'ถอนการปรับ' }));
    expect(sent).toEqual([]);
    expect(withdrawal).toHaveTextContent('ระบุเหตุผลที่ถอนการปรับ');

    await user.type(within(withdrawal).getByLabelText('เหตุผล'), 'ย้ายไปอยู่บ้านญาติแล้ว');
    await user.click(within(withdrawal).getByRole('button', { name: 'ถอนการปรับ' }));

    expect(sent).toEqual([
      { path: WITHDRAW_PATH, body: { person: RECORDED.handle, reason: 'ย้ายไปอยู่บ้านญาติแล้ว' } },
    ]);
    expect(await screen.findByText(`ถอนการปรับความสำคัญของ ${RECORDED.fullName} แล้ว`)).toBeVisible();
    const cell = await cellOf(RECORDED.fullName, 'ความสำคัญ');
    await waitFor(() => expect(cell).not.toHaveTextContent('ปรับโดย'));
    expect(cell).toHaveTextContent('กลาง');
  });

  it('leads back from the withdrawal to the levels, sending nothing', async () => {
    const { user, sent } = await openPanel(OVERRIDDEN);

    await user.click(within(panel()).getByRole('radio', { name: 'ต่ำ' }));
    await user.click(within(panel()).getByRole('button', { name: 'ถอนการปรับ…' }));
    await user.type(within(withdrawalPanel()).getByLabelText('เหตุผล'), 'ย้ายไปแล้ว');
    await user.click(within(withdrawalPanel()).getByRole('button', { name: 'กลับไปปรับระดับ' }));

    // The keyboard goes back to the level that was chosen.
    expect(within(panel()).getByRole('radio', { name: 'ต่ำ' })).toHaveFocus();
    expect(within(panel()).getByLabelText('เหตุผล')).toHaveValue('');
    expect(sent).toEqual([]);
  });

  it('marks which level is in force and which was calculated', async () => {
    await openPanel(OVERRIDDEN);

    const level = (name: string) => within(panel()).getByRole('radio', { name });
    expect(level('สูง')).toHaveAccessibleDescription('ระดับตอนนี้');
    expect(level('กลาง')).toHaveAccessibleDescription('ค่าที่คำนวณได้');
    expect(level('ต่ำ')).toHaveAccessibleDescription('');
  });

  it('says a withdrawal leaves a priority it cannot work out, and why, never a level', async () => {
    const { user } = await openPanel({
      ...OVERRIDDEN,
      priority: {
        state: 'not_calculable',
        reasons: ['adl_not_assessed'],
        criteriaVersion: 'synthetic-1',
      },
    });

    await user.click(within(panel()).getByRole('button', { name: 'ถอนการปรับ…' }));

    expect(withdrawalPanel()).toHaveTextContent(
      'ความสำคัญจะกลับเป็นยังคำนวณไม่ได้ เพราะยังไม่ประเมิน ADL และลำดับอาจเปลี่ยน',
    );
  });

  it('offers no withdrawal while no override is in force', async () => {
    await openPanel(ORDERED);

    expect(within(panel()).queryByRole('button', { name: /ถอนการปรับ/ })).toBeNull();
    expect(panel()).not.toHaveTextContent('ตอนนี้:');
  });
});
