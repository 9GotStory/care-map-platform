import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { focusManager } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  comeBack,
  ELIGIBLE,
  ENDED,
  ENROLLED,
  NOTHING_ISSUED,
  openForm,
  readSection,
  refusal,
  renderPage,
  serve,
  textOf,
} from '@/test/monitoring-section';

/**
 * Equipment issued to a Dwelling, in the PM2.5 section of the person page (#50; Spec #3 stories
 * 71 and 72), with the API faked at the fetch boundary, for presentation rules only. Synthetic
 * Data only (ADR-0018).
 */

const OPEN = {
  open: true,
  dwelling: {
    handle: 'dwelling-one',
    houseNumber: '50/1',
    villageNumber: 3,
    villageName: 'บ้านเครื่องหนึ่ง',
  },
};
const PURIFIER = {
  handle: 'equipment-one',
  mark: 'mark-one',
  kind: 'air_purifier',
  label: 'เครื่องฟอกอากาศ',
  atFormerDwelling: false,
  issued: {
    effectiveAt: '2026-12-11T17:00:00.000Z',
    enteredAt: '2026-12-13T03:00:00.000Z',
    by: 'สมหญิง ทดสอบ',
    organization: { kind: 'unit', name: 'รพ.สต.ทดสอบหนึ่ง' },
  },
};
const CAME_BACK = {
  ...PURIFIER,
  returned: {
    effectiveAt: '2026-12-14T17:00:00.000Z',
    enteredAt: '2026-12-15T03:00:00.000Z',
    by: 'สมชาย ทดสอบ',
    organization: { kind: 'district_health_office' },
  },
};
/** The section of someone enrolled, with this of its equipment. */
const withEquipment = (over: object = {}) => ({
  ...ENROLLED,
  equipment: { ...NOTHING_ISSUED, issuing: OPEN, ...over },
});

const TERM = 'อุปกรณ์ที่ให้บ้านยืม';

/** The part of the section that is about equipment, once read. */
async function equipmentPart() {
  const term = within(await readSection()).getByText(TERM);
  return term.parentElement as HTMLElement;
}

afterEach(() => {
  vi.restoreAllMocks();
  act(() => focusManager.setFocused(undefined));
});

describe('what it says of the equipment', () => {
  it('shows what is still out, since when and who recorded it, apart from what came back', async () => {
    serve(() => withEquipment({ out: [PURIFIER], returned: [CAME_BACK] }));
    renderPage();

    const part = await equipmentPart();
    const out = textOf(within(part).getByRole('list', { name: TERM }));
    expect(out).toContain('เครื่องฟอกอากาศ ให้ยืมตั้งแต่ 12 ธ.ค. 2569');
    expect(out).toContain('บันทึก 13 ธ.ค. 2569 โดย สมหญิง ทดสอบ (รพ.สต.ทดสอบหนึ่ง)');
    expect(out).not.toContain('บ้านหลังก่อน');

    await userEvent.click(within(part).getByText('อุปกรณ์ที่คืนแล้ว (1)'));
    const back = textOf(within(part).getByRole('list', { name: 'อุปกรณ์ที่คืนแล้ว' }));
    expect(back).toContain('12 ธ.ค. 2569 – 15 ธ.ค. 2569 · เครื่องฟอกอากาศ');
    expect(back).toContain('ให้ยืม: บันทึก 13 ธ.ค. 2569 โดย สมหญิง ทดสอบ (รพ.สต.ทดสอบหนึ่ง)');
    expect(back).toContain('รับคืน: บันทึก 15 ธ.ค. 2569 โดย สมชาย ทดสอบ (สสอ.สมมติ)');
  });

  it('says when it is at a house they have moved from', async () => {
    serve(() => withEquipment({ out: [{ ...PURIFIER, atFormerDwelling: true }] }));
    renderPage();
    expect(textOf(await equipmentPart())).toContain('ให้ยืมไว้ที่บ้านหลังก่อน');
  });

  it('says that none is recorded, not that there is none, for someone monitored', async () => {
    serve(() => withEquipment());
    renderPage();
    expect(textOf(await equipmentPart())).toContain('ยังไม่มีบันทึกการให้ยืม');
  });

  it('says that nothing is still out once everything came back', async () => {
    serve(() => withEquipment({ returned: [CAME_BACK] }));
    renderPage();
    const said = textOf(await equipmentPart());
    expect(said).toContain('คืนครบแล้ว');
    expect(said).not.toContain('ยังไม่มีบันทึกการให้ยืม');
  });

  it('is left out for someone never monitored, and kept once their monitoring has ended', async () => {
    serve(() => ELIGIBLE);
    const { unmount } = renderPage();
    expect(within(await readSection()).queryByText(TERM)).not.toBeInTheDocument();
    unmount();

    serve(() => ({ ...ENDED, equipment: { ...NOTHING_ISSUED, out: [PURIFIER] } }));
    renderPage();
    expect(textOf(await equipmentPart())).toContain('เครื่องฟอกอากาศ ให้ยืมตั้งแต่');
  });

  it.each([
    ['person_not_active', 'ให้ยืมไม่ได้ เพราะสถานะของคนนี้ไม่ใช่ “อยู่ในทะเบียน”'],
    ['person_deceased', 'ให้ยืมไม่ได้ เพราะบันทึกว่าเสียชีวิตแล้ว'],
    ['no_primary_residence', 'ยังไม่บันทึกที่อยู่ จึงให้ยืมอุปกรณ์ไม่ได้'],
  ])('says why nothing can be issued to someone enrolled (%s)', async (because, why) => {
    serve(() => withEquipment({ issuing: { open: false, because } }));
    renderPage();
    const part = await equipmentPart();
    expect(textOf(part)).toContain(why);
    expect(within(part).queryByRole('button', { name: /ให้ยืม/ })).not.toBeInTheDocument();
  });
});

const ISSUE = 'บันทึกให้ยืมอุปกรณ์…';
const EQUIPMENT = '/api/modules/pm25/people/handle-one/equipment';
const openIssue = () => openForm(ISSUE, 'บันทึกให้ยืมอุปกรณ์');
const today = () => new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
const posted = (calls: ReturnType<typeof serve>) => calls.filter(({ method }) => method === 'POST');

describe('recording that it was issued', () => {
  it('names the house, starts from the only kind and today, and says it is saved', async () => {
    let issued = false;
    const calls = serve(
      () => withEquipment(issued ? { out: [PURIFIER] } : {}),
      () => {
        issued = true;
        return Response.json({ issued: true }, { status: 201 });
      },
    );
    renderPage();

    const form = await openIssue();
    const kind = within(form).getByLabelText('อุปกรณ์');
    expect(kind).toHaveFocus();
    expect(kind).toHaveValue('air_purifier');
    expect(textOf(form)).toContain('ให้บ้านเลขที่ 50/1 บ้านเครื่องหนึ่ง ม.3 · บันทึกแล้วแก้ไขไม่ได้');
    await userEvent.click(within(form).getByRole('button', { name: 'บันทึกให้ยืม' }));

    const notice = (await screen.findByText('บันทึกให้ยืมเครื่องฟอกอากาศแล้ว')).closest('[role="status"]');
    await waitFor(() => expect(notice).toHaveFocus());
    expect(textOf(notice as HTMLElement)).toContain('ตั้งแต่วันที่');
    expect(posted(calls)).toEqual([
      {
        method: 'POST',
        path: EQUIPMENT,
        body: {
          record: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
          kind: 'air_purifier',
          dwelling: 'dwelling-one',
          effectiveDate: today(),
        },
      },
    ]);
    expect(textOf(await equipmentPart())).toContain('เครื่องฟอกอากาศ ให้ยืมตั้งแต่ 12 ธ.ค. 2569');
  });

  it('sends the same item again when no answer came, and another once the form is opened anew', async () => {
    const calls = serve(
      () => withEquipment(),
      () => Promise.reject(new TypeError('no answer')),
    );
    renderPage();

    const form = await openIssue();
    const save = within(form).getByRole('button', { name: 'บันทึกให้ยืม' });
    await userEvent.click(save);
    expect(await within(form).findByRole('group', { name: 'ยังไม่แน่ใจว่าบันทึกแล้ว' })).toBeVisible();
    await userEvent.click(save);
    await waitFor(() => expect(posted(calls)).toHaveLength(2));
    await userEvent.click(within(form).getByRole('button', { name: 'ยกเลิก' }));
    await userEvent.click(within(await openIssue()).getByRole('button', { name: 'บันทึกให้ยืม' }));
    await waitFor(() => expect(posted(calls)).toHaveLength(3));

    const [first, again, anew] = posted(calls).map(
      ({ body }) => (body as { record: string }).record,
    );
    expect(again).toBe(first);
    expect(anew).not.toBe(first);
  });

  it('says that the earlier press was saved, and never to save this form again', async () => {
    serve(
      () => withEquipment({ out: [PURIFIER] }),
      () => refusal('RECORD_ID_TAKEN', 409),
    );
    renderPage();
    const form = await openIssue();
    await userEvent.click(within(form).getByRole('button', { name: 'บันทึกให้ยืม' }));

    const told = await within(form).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(told).toHaveTextContent('การกดครั้งก่อนบันทึกไปแล้ว');
    expect(told).toHaveTextContent('ถ้าจะให้ยืมอีกเครื่อง ยกเลิกแล้วเปิดฟอร์มใหม่');
    expect(told).not.toHaveTextContent('บันทึกอีกครั้งได้');
  });

  it('sends nothing dated before the enrolment began', async () => {
    const calls = serve(() => withEquipment());
    renderPage();
    const form = await openIssue();
    const year = within(form).getByLabelText('ปี (พ.ศ.)');
    await userEvent.clear(year);
    await userEvent.type(year, '2568');
    await userEvent.click(within(form).getByRole('button', { name: 'บันทึกให้ยืม' }));
    expect(textOf(form)).toContain('ต้องไม่ก่อน 10 ธ.ค. 2569 ซึ่งเป็นวันที่เริ่มติดตาม');
    expect(posted(calls)).toEqual([]);
  });
});

/** The item it is about, its date held together by no-break spaces. */
const TAKE_BACK = /^บันทึกรับคืน เครื่องฟอกอากาศ ที่ให้ยืม 12\sธ\.ค\.\s2569/;
const openReturn = () => openForm(TAKE_BACK, TAKE_BACK);

describe('recording that it came back', () => {
  it('names the item, dates it today, and says it is saved', async () => {
    let back = false;
    const calls = serve(
      () => withEquipment(back ? { returned: [CAME_BACK] } : { out: [PURIFIER] }),
      () => {
        back = true;
        return Response.json({ returned: true });
      },
    );
    renderPage();

    const form = await openReturn();
    expect(textOf(form)).toContain('บันทึกแล้วแก้ไขไม่ได้');
    await userEvent.click(within(form).getByRole('button', { name: 'บันทึกรับคืน' }));

    const notice = (await screen.findByText('บันทึกรับคืนเครื่องฟอกอากาศแล้ว')).closest('[role="status"]');
    await waitFor(() => expect(notice).toHaveFocus());
    expect(posted(calls)).toEqual([
      {
        method: 'POST',
        path: `${EQUIPMENT}/return`,
        body: { equipment: 'equipment-one', effectiveDate: today() },
      },
    ]);
    expect(textOf(await equipmentPart())).toContain('อุปกรณ์ที่คืนแล้ว (1)');
  });

  it('is offered once monitoring has ended, where nothing more is issued', async () => {
    serve(() => ({ ...ENDED, equipment: { ...NOTHING_ISSUED, out: [PURIFIER] } }));
    renderPage();
    const part = await equipmentPart();
    expect(within(part).getByRole('button', { name: /^บันทึกรับคืน/ })).toBeVisible();
    expect(within(part).queryByRole('button', { name: ISSUE })).not.toBeInTheDocument();
  });

  it('sends nothing dated before it was issued', async () => {
    const calls = serve(() => withEquipment({ out: [PURIFIER] }));
    renderPage();
    const form = await openReturn();
    const year = within(form).getByLabelText('ปี (พ.ศ.)');
    await userEvent.clear(year);
    await userEvent.type(year, '2568');
    await userEvent.click(within(form).getByRole('button', { name: 'บันทึกรับคืน' }));
    expect(textOf(form)).toContain('ต้องไม่ก่อน 12 ธ.ค. 2569 ซึ่งเป็นวันที่ให้ยืม');
    expect(posted(calls)).toEqual([]);
  });

  it('keeps an open form with its item when the page is read again', async () => {
    let read = 0;
    serve(() => withEquipment({ out: [{ ...PURIFIER, handle: `equipment-${(read += 1)}` }] }));
    renderPage();
    const form = await openReturn();
    const before = read;
    comeBack();
    await waitFor(() => expect(read).toBeGreaterThan(before));
    expect(form).toBeInTheDocument();
  });

  it('says so when a colleague recorded it meanwhile, and shows theirs', async () => {
    let back = false;
    serve(
      () => withEquipment(back ? { returned: [CAME_BACK] } : { out: [PURIFIER] }),
      () => {
        back = true;
        return refusal('ALREADY_RETURNED', 409);
      },
    );
    renderPage();
    const form = await openReturn();
    await userEvent.click(within(form).getByRole('button', { name: 'บันทึกรับคืน' }));

    await waitFor(() => expect(form).not.toBeInTheDocument());
    const told = screen.getByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(told).toHaveTextContent('เครื่องนี้บันทึกรับคืนไปแล้ว');
  });
});
