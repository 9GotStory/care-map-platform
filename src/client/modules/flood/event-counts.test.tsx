import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  answerWith,
  DHO,
  LIST,
  listing,
  NOBODY,
  RECORDED,
  renderAt,
  rowOf,
  serve,
  UNIT,
} from '@/test/flood-list';

/**
 * The counts, the filters and the district overview of a Flood Event's page (#30; Spec #2
 * stories 26, 27 and 33–38), with the API faked at the fetch boundary, for presentation
 * rules only. Synthetic Data only (ADR-0018).
 */

beforeEach(() => {
  // The test DOM has no layout to scroll.
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const STATUS_COUNTS = {
  ...NOBODY,
  unreachable: 2,
  evacuated: 14,
  awaiting: 6,
  staying_in_place: 3,
  not_contacted: 9,
};
const cells = (list: HTMLElement) =>
  within(list)
    .getAllByRole('listitem')
    .map((cell) => cell.textContent);

describe('the counts', () => {
  it('stand in one fixed order, not yet contacted first and on its own, then the total', async () => {
    serve(UNIT, answerWith({ total: 34, statusCounts: STATUS_COUNTS }));
    renderAt();

    expect(cells(await screen.findByRole('list', { name: 'จำนวนคนตามสถานะการอพยพ' }))).toEqual([
      'ยังไม่ได้ติดต่อ 9 คน',
      'รออพยพ 6 คน',
      'อพยพแล้ว 14 คน',
      'อยู่ที่เดิม 3 คน',
      'ติดต่อไม่ได้ 2 คน',
      'รวม 34 คน',
    ]);
  });

  const GAPS = { name: 'จำนวนที่ยังไม่รู้' };

  it('give what is not known a group of its own, Unassigned among it for the district', async () => {
    serve(
      DHO,
      answerWith({ total: 34, peopleNotAssessed: 34, dwellingsNotAssessed: 20, unassigned: 1 }),
    );
    renderAt();

    expect(cells(await screen.findByRole('list', GAPS))).toEqual([
      'คนที่บ้านยังไม่ประเมิน 34 คน',
      'บ้านยังไม่ประเมิน 20 หลัง',
      'ไม่มีหน่วยรับผิดชอบ 1 คน',
    ]);
  });

  it('never tell a unit that nobody is Unassigned, which it cannot see', async () => {
    serve(UNIT, answerWith({ unassigned: null }));
    renderAt();

    expect(await screen.findByRole('list', GAPS)).not.toHaveTextContent('ไม่มีหน่วยรับผิดชอบ');
  });

  it('are not drawn as a row of noughts where nobody is listed', async () => {
    serve(UNIT, answerWith({ people: [], total: 0 }));
    renderAt();

    await screen.findByRole('region', { name: 'ยังไม่มีคนในรายชื่อนี้' });
    expect(screen.queryByRole('list', { name: 'จำนวนคนตามสถานะการอพยพ' })).toBeNull();
    expect(screen.queryByRole('list', GAPS)).toBeNull();
  });
});

describe('the filters', () => {
  const status = () => screen.findByRole('combobox', { name: 'สถานะ' });
  const devices = () => screen.findByRole('checkbox', { name: 'พึ่งอุปกรณ์การแพทย์' });
  /** What the list was last asked for. */
  const lastAsked = (asked: string[]) =>
    new URLSearchParams(asked.findLast((address) => address.startsWith(LIST))?.split('?')[1]);

  it('keep the list to a status and to those who rely on a device, in the address', async () => {
    const user = userEvent.setup();
    const asked = serve(UNIT, answerWith({ total: 2 }));
    renderAt('/flood/events/e-1?page=2');

    await user.selectOptions(await status(), 'ติดต่อไม่ได้');
    await user.click(await devices());

    // From the first page of what is asked now; kept so that back and reload return to it.
    expect(screen.getByTestId('address')).toHaveTextContent(
      '/flood/events/e-1?status=unreachable&device=dependent',
    );
    await waitFor(() =>
      expect(Object.fromEntries(lastAsked(asked))).toEqual({
        page: '1',
        status: 'unreachable',
        device: 'dependent',
      }),
    );
  });

  it('say that nobody matching does not mean everyone is safe, and clear at once', async () => {
    const user = userEvent.setup();
    serve(UNIT, (url) =>
      url.searchParams.has('status')
        ? Response.json(listing({ people: [], total: 0, statusCounts: STATUS_COUNTS }))
        : Response.json(listing({ statusCounts: STATUS_COUNTS })),
    );
    renderAt('/flood/events/e-1?status=unreachable&device=dependent');

    const nobody = await screen.findByRole('region', { name: 'ไม่มีคนตรงกับตัวกรองนี้' });
    expect(nobody).toHaveTextContent('การไม่มีรายชื่อไม่ได้แปลว่าทุกคนปลอดภัย');
    expect(screen.queryByRole('region', { name: 'ยังไม่มีคนในรายชื่อนี้' })).toBeNull();
    // The picture stays: the counts follow no status and no device.
    expect(screen.getByRole('list', { name: 'จำนวนคนตามสถานะการอพยพ' })).toHaveTextContent(
      'รวม 34 คน',
    );
    await user.click(within(nobody).getByRole('button', { name: 'ล้างตัวกรอง' }));

    expect(await rowOf(RECORDED.fullName)).toBeVisible();
    expect(screen.getByTestId('address')).toHaveTextContent(/e-1$/);
    expect(await status()).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'ล้างตัวกรอง' })).toBeNull();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'รายชื่อ' })).toHaveFocus());
  });

  it('say of how many it is not recorded whether they rely on a device', async () => {
    serve(UNIT, answerWith({ devicesNotRecorded: 5 }));
    renderAt('/flood/events/e-1?device=dependent');

    expect(await screen.findByText('อีก 5 คนยังไม่บันทึกอุปกรณ์ จึงไม่อยู่ในรายชื่อนี้')).toBeVisible();
  });

  it('never put the list read before under the filter just chosen', async () => {
    const user = userEvent.setup();
    let answer: (response: Response) => void = () => {};
    serve(DHO, (url) =>
      url.searchParams.has('unit')
        ? new Promise<Response>((resolve) => (answer = resolve))
        : Response.json(
            listing({
              total: 34,
              statusCounts: STATUS_COUNTS,
              unassigned: 1,
              unassignedNotListed: 2,
              overview: {
                units: [
                  { unit: RECORDED.responsibleUnit, statusCounts: NOBODY, lastSavedAt: null },
                ],
                villages: [],
              },
            }),
          ),
    );
    renderAt();

    await user.selectOptions(await screen.findByRole('combobox', { name: 'หน่วย' }), 'รพ.สต.สมมติ');

    // The figures and people of the whole district are not this unit's.
    const counts = screen.getByRole('list', { name: 'จำนวนคนตามสถานะการอพยพ' });
    expect(counts).not.toHaveTextContent(/\d/);
    expect(screen.getByRole('list', { name: 'จำนวนที่ยังไม่รู้' })).not.toHaveTextContent(/\d/);
    expect(screen.queryByText(/ไม่อยู่ในรายชื่อนี้/)).toBeNull();
    expect(screen.queryByText(/34 คน/)).toBeNull();
    expect(screen.queryByRole('table', { name: 'รายชื่อคนในเหตุการณ์' })).toBeNull();
    // The keyboard stays where the choice was made.
    expect(screen.getByRole('combobox', { name: 'หน่วย' })).toHaveFocus();

    answer(Response.json(listing({ total: 2 })));
    expect(await rowOf(RECORDED.fullName)).toBeVisible();
    expect(counts).toHaveTextContent('รวม 2 คน');
  });

  it('say how many homes are not assessed where a unit has nobody listed', async () => {
    serve(DHO, answerWith({ people: [], total: 0, dwellingsNotAssessed: 12 }));
    renderAt('/flood/events/e-1?unit=SU-SYN-02');

    expect(await screen.findByRole('region', { name: 'ไม่มีคนตรงกับตัวกรองนี้' })).toHaveTextContent(
      'บ้านที่ยังไม่ประเมิน 12 หลัง',
    );
  });

  it('can still be cleared when the list they ask for cannot be read', async () => {
    const user = userEvent.setup();
    serve(UNIT, (url) =>
      url.searchParams.has('status')
        ? Response.json({ error: { code: 'INTERNAL_ERROR', message: 'x' } }, { status: 500 })
        : Response.json(listing()),
    );
    renderAt('/flood/events/e-1?status=unreachable');

    await user.click(await screen.findByRole('button', { name: 'ล้างตัวกรอง' }));

    expect(await rowOf(RECORDED.fullName)).toBeVisible();
  });

  it('offer a unit no units or villages, whatever an address it was given asks for', async () => {
    const asked = serve(UNIT, answerWith());
    renderAt('/flood/events/e-1?unit=SU-SYN-02&village=99010101');

    await rowOf(RECORDED.fullName);
    expect(screen.queryByRole('combobox', { name: 'หน่วย' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'หมู่บ้าน' })).toBeNull();
    expect([...lastAsked(asked).keys()]).toEqual(['page']);
  });
});

describe('the district overview', () => {
  const UNIT_ONE = { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.สมมติ' };
  const OVERVIEW = {
    units: [
      {
        unit: UNIT_ONE,
        statusCounts: { ...NOBODY, not_contacted: 5, evacuated: 2 },
        // 09:12 in Thailand.
        lastSavedAt: '2026-12-15T02:12:00.000Z',
      },
      {
        unit: { kind: 'unit', serviceUnitId: 'SU-SYN-02', name: 'รพ.สต.ทดสอบ' },
        statusCounts: { ...NOBODY, not_contacted: 3 },
        lastSavedAt: null,
      },
      {
        unit: { kind: 'unassigned' },
        statusCounts: { ...NOBODY, not_contacted: 1 },
        lastSavedAt: null,
      },
    ],
    villages: [
      {
        village: { code: '99010101', villageNumber: 1, name: 'บ้านสมมติเหนือ' },
        subdistrictName: 'สมมติหนึ่ง',
        statusCounts: { ...NOBODY, not_contacted: 9, evacuated: 2 },
      },
      {
        village: { code: '99010102', villageNumber: 2, name: 'บ้านสมมติใต้' },
        subdistrictName: 'สมมติหนึ่ง',
        statusCounts: NOBODY,
      },
    ],
  };
  const district = (over: Parameters<typeof listing>[0] = {}) =>
    answerWith({
      total: 11,
      statusCounts: { ...NOBODY, not_contacted: 9, evacuated: 2 },
      unassigned: 1,
      unassignedNotListed: 0,
      overview: OVERVIEW,
      ...over,
    });
  const table = (name: string) => screen.findByRole('table', { name });
  const rowIn = async (name: string, row: RegExp) =>
    within(await table(name)).getByRole('row', { name: row });
  const BY_UNIT = 'ภาพรวมรายหน่วย';
  const BY_VILLAGE = 'ภาพรวมรายหมู่บ้าน';

  it('shows each unit by status, not yet contacted first, with when it last saved one', async () => {
    serve(DHO, district());
    renderAt();

    const headings = within(await table(BY_UNIT)).getAllByRole('columnheader');
    expect(headings.map((heading) => heading.textContent)).toEqual([
      'หน่วย',
      'ยังไม่ได้ติดต่อ',
      'รออพยพ',
      'อพยพแล้ว',
      'อยู่ที่เดิม',
      'ติดต่อไม่ได้',
      'รวม',
      'บันทึกล่าสุด',
    ]);
    const one = await rowIn(BY_UNIT, /รพ\.สต\.สมมติ/);
    expect(
      within(one)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['5', '0', '2', '0', '0', '7', '09:12\u00a0น.']);
    // A unit that has saved nothing is said so, not left blank.
    expect(await rowIn(BY_UNIT, /รพ\.สต\.ทดสอบ/)).toHaveTextContent('ยังไม่เคยบันทึก');
  });

  it('opens the list behind a figure of a unit, and goes there', async () => {
    const user = userEvent.setup();
    const asked = serve(DHO, district());
    renderAt('/flood/events/e-1?device=dependent');

    const one = await rowIn(BY_UNIT, /รพ\.สต\.สมมติ/);
    await user.click(within(one).getByRole('link', { name: 'รพ.สต.สมมติ อพยพแล้ว 2 คน' }));

    // Only what the figure counts: what the list was kept to before would show fewer.
    expect(screen.getByTestId('address')).toHaveTextContent(
      '/flood/events/e-1?unit=SU-SYN-01&status=evacuated',
    );
    await waitFor(() => expect(asked).toContain(`${LIST}?page=1&unit=SU-SYN-01&status=evacuated`));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'รายชื่อ' })).toHaveFocus());
    expect(screen.getByRole('combobox', { name: 'หน่วย' })).toHaveDisplayValue('รพ.สต.สมมติ');
    await user.click(
      within(await rowIn(BY_UNIT, /รพ\.สต\.ทดสอบ/)).getByRole('link', { name: /รวม 3 คน/ }),
    );
    expect(screen.getByTestId('address')).toHaveTextContent(/e-1\?unit=SU-SYN-02$/);
  });

  it('shows the same by village, one with nobody listed said so and never as noughts', async () => {
    const user = userEvent.setup();
    serve(DHO, district());
    renderAt();

    await user.click(await screen.findByRole('button', { name: 'รายหมู่บ้าน' }));

    expect(screen.queryByRole('table', { name: BY_UNIT })).toBeNull();
    const empty = await rowIn(BY_VILLAGE, /บ้านสมมติใต้/);
    expect(empty).toHaveTextContent('ยังไม่มีคนในรายชื่อ');
    expect(empty).not.toHaveTextContent('0');
    const north = await rowIn(BY_VILLAGE, /บ้านสมมติเหนือ/);
    expect(north).toHaveTextContent('ต.สมมติหนึ่ง');
    await user.click(within(north).getByRole('link', { name: /ยังไม่ได้ติดต่อ 9 คน/ }));
    expect(screen.getByTestId('address')).toHaveTextContent(
      '/flood/events/e-1?village=99010101&status=not_contacted',
    );
    expect(screen.getByRole('combobox', { name: 'หมู่บ้าน' })).toHaveDisplayValue('ม.1 บ้านสมมติเหนือ');
  });

  it('keeps the list to a unit, a village or those Unassigned by the filters too', async () => {
    const user = userEvent.setup();
    serve(DHO, district());
    renderAt();

    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'หน่วย' }),
      'ไม่มีหน่วยรับผิดชอบ',
    );
    await user.selectOptions(screen.getByRole('combobox', { name: 'หมู่บ้าน' }), 'ม.2 บ้านสมมติใต้');

    expect(screen.getByTestId('address')).toHaveTextContent('?unit=unassigned&village=99010102');
  });

  it('leads from the Unassigned people to each of them, and to the queue where a unit is assigned', async () => {
    const user = userEvent.setup();
    serve(DHO, district({ unassignedNotListed: 2 }));
    renderAt();

    expect(
      within(await rowIn(BY_UNIT, /ไม่มีหน่วยรับผิดชอบ/)).getByRole('link', { name: 'ไปกำหนดหน่วย' }),
    ).toHaveAttribute('href', '/district-work?tab=unassigned');
    const gaps = screen.getByRole('list', { name: 'จำนวนที่ยังไม่รู้' });
    expect(screen.getByText(/อีก 2 คนในพื้นที่ไม่มีหน่วยรับผิดชอบและไม่อยู่ในรายชื่อนี้/)).toBeVisible();
    await user.click(within(gaps).getByRole('link', { name: 'ไม่มีหน่วยรับผิดชอบ 1 คน' }));

    expect(screen.getByTestId('address')).toHaveTextContent('/flood/events/e-1?unit=unassigned');
    // Beside the people themselves, for whoever has the overview closed.
    expect(await screen.findByRole('link', { name: 'ไปกำหนดหน่วยให้คนเหล่านี้' })).toHaveAttribute(
      'href',
      '/district-work?tab=unassigned',
    );
  });

  it('is not shown to a unit', async () => {
    serve(UNIT, answerWith());
    renderAt();

    await rowOf(RECORDED.fullName);
    expect(screen.queryByRole('heading', { name: 'ภาพรวม' })).toBeNull();
  });

  it('opens and closes by the button a phone has for it', async () => {
    const user = userEvent.setup();
    serve(DHO, district());
    renderAt();

    const button = await screen.findByRole('button', { name: 'ดูภาพรวมรายหน่วยและหมู่บ้าน' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await user.click(button);

    expect(screen.getByRole('button', { name: 'ซ่อนภาพรวม' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });
});

describe('a status saved from the list', () => {
  const UNREACHABLE = {
    status: 'unreachable',
    note: null,
    version: 1,
    recorded: {
      effectiveAt: '2026-12-15T03:00:00.000Z',
      enteredAt: '2026-12-15T03:00:00.000Z',
      by: 'สมชาย ทดสอบ',
      organization: { kind: 'district_health_office' },
    },
  };
  const saves = () => Response.json({ becameCurrent: true, current: UNREACHABLE }, { status: 201 });

  it('is counted at once, in the counts and in the overview', async () => {
    const user = userEvent.setup();
    const row = {
      ...RECORDED,
      evacuationStatus: { status: 'awaiting', version: 1, recorded: UNREACHABLE.recorded },
    };
    const statusCounts = { ...NOBODY, not_contacted: 4, awaiting: 1 };
    const overview = {
      units: [
        { unit: RECORDED.responsibleUnit, statusCounts, lastSavedAt: null },
        {
          unit: { kind: 'unassigned' },
          statusCounts: { ...NOBODY, awaiting: 1 },
          lastSavedAt: null,
        },
      ],
      villages: [{ village: RECORDED.village, subdistrictName: 'สมมติหนึ่ง', statusCounts }],
    };
    const before = { ...NOBODY, not_contacted: 4, awaiting: 2 };
    serve(DHO, answerWith({ people: [row], total: 6, statusCounts: before, overview }), [], saves);
    renderAt();

    await user.click(await screen.findByRole('button', { name: /อัปเดตสถานะของ/ }));
    await user.click(screen.getByRole('radio', { name: /ติดต่อไม่ได้/ }));
    await user.click(screen.getByRole('button', { name: 'บันทึก' }));

    await waitFor(() =>
      expect(cells(screen.getByRole('list', { name: 'จำนวนคนตามสถานะการอพยพ' }))).toEqual([
        'ยังไม่ได้ติดต่อ 4 คน',
        'รออพยพ 1 คน',
        'อพยพแล้ว 0 คน',
        'อยู่ที่เดิม 0 คน',
        'ติดต่อไม่ได้ 1 คน',
        'รวม 6 คน',
      ]),
    );
    const table = screen.getByRole('table', { name: 'ภาพรวมรายหน่วย' });
    expect(within(table).getByRole('link', { name: 'รพ.สต.สมมติ ติดต่อไม่ได้ 1 คน' })).toBeVisible();
    expect(within(table).getByRole('link', { name: 'รพ.สต.สมมติ รออพยพ 0 คน' })).toBeVisible();
    expect(within(table).getByRole('link', { name: 'ไม่มีหน่วยรับผิดชอบ รออพยพ 1 คน' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'รายหมู่บ้าน' }));
    expect(screen.getByRole('link', { name: 'ม.1 บ้านสมมติเหนือ ติดต่อไม่ได้ 1 คน' })).toBeVisible();
  });

  it('shows a colleague’s unit has saved one, once an update comes upon it', async () => {
    const user = userEvent.setup();
    const recorded = {
      ...UNREACHABLE.recorded,
      organization: { kind: 'unit', name: 'รพ.สต.สมมติ' },
    };
    serve(
      DHO,
      answerWith({
        overview: {
          units: [
            {
              unit: RECORDED.responsibleUnit,
              statusCounts: { ...NOBODY, not_contacted: 1 },
              lastSavedAt: null,
            },
          ],
          villages: [],
        },
      }),
      [],
      () =>
        Response.json(
          {
            error: {
              code: 'STATUS_CHANGED',
              message: 'x',
              details: { current: { ...UNREACHABLE, recorded } },
            },
          },
          { status: 409 },
        ),
    );
    renderAt();
    await user.click(await screen.findByRole('button', { name: /อัปเดตสถานะของ/ }));
    await user.click(screen.getByRole('radio', { name: /รออพยพ/ }));
    await user.click(screen.getByRole('button', { name: 'บันทึก' }));
    await screen.findByText('ยังไม่ได้บันทึก มีคนบันทึกสถานะใหม่กว่าแล้ว');
    await user.click(screen.getByRole('button', { name: 'ยกเลิก' }));

    const unit = within(screen.getByRole('table', { name: 'ภาพรวมรายหน่วย' })).getByRole('row', {
      name: /รพ\.สต\.สมมติ/,
    });
    expect(unit).toHaveTextContent('10:00');
    expect(unit).not.toHaveTextContent('ยังไม่เคยบันทึก');
  });

  it('leaves the list behind a figure when that figure is opened again', async () => {
    const user = userEvent.setup();
    const awaiting = { status: 'awaiting', version: 1, recorded: UNREACHABLE.recorded };
    let saved = false;
    const overview = (awaitingCount: number) => ({
      units: [
        {
          unit: RECORDED.responsibleUnit,
          statusCounts: { ...NOBODY, awaiting: awaitingCount, not_contacted: 1 },
          lastSavedAt: null,
        },
      ],
      villages: [],
    });
    serve(
      DHO,
      () =>
        Response.json(
          saved
            ? listing({ people: [], total: 0, overview: overview(0) })
            : listing({
                people: [{ ...RECORDED, evacuationStatus: awaiting }],
                statusCounts: { ...NOBODY, awaiting: 1, not_contacted: 1 },
                overview: overview(1),
              }),
        ),
      [],
      () => {
        saved = true;
        return saves();
      },
    );
    renderAt('/flood/events/e-1?unit=SU-SYN-01&status=awaiting');
    await user.click(await screen.findByRole('button', { name: /อัปเดตสถานะของ/ }));
    await user.click(screen.getByRole('radio', { name: /ติดต่อไม่ได้/ }));
    await user.click(screen.getByRole('button', { name: 'บันทึก' }));

    await user.click(await screen.findByRole('link', { name: 'รพ.สต.สมมติ รออพยพ 0 คน' }));

    expect(await screen.findByRole('region', { name: 'ไม่มีคนตรงกับตัวกรองนี้' })).toBeVisible();
  });

  it('is never missing from a list read before it, under another filter', async () => {
    const user = userEvent.setup();
    const unreachable = { ...RECORDED, evacuationStatus: UNREACHABLE };
    let saved = false;
    serve(
      UNIT,
      (url) =>
        Response.json(
          !url.searchParams.has('status')
            ? listing()
            : saved
              ? listing({ people: [unreachable] })
              : listing({ people: [], total: 0, statusCounts: { ...NOBODY, not_contacted: 1 } }),
        ),
      [],
      () => {
        saved = true;
        return saves();
      },
    );
    // As the application keeps what it has read, for a while.
    renderAt('/flood/events/e-1?status=unreachable').setDefaultOptions({
      queries: { retry: false, staleTime: 30_000 },
    });
    await screen.findByRole('region', { name: 'ไม่มีคนตรงกับตัวกรองนี้' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'สถานะ' }), '');

    await user.click(await screen.findByRole('button', { name: /อัปเดตสถานะของ/ }));
    await user.click(screen.getByRole('radio', { name: /ติดต่อไม่ได้/ }));
    await user.click(screen.getByRole('button', { name: 'บันทึก' }));
    await screen.findAllByText(/บันทึกแล้ว/);
    await user.selectOptions(screen.getByRole('combobox', { name: 'สถานะ' }), 'ติดต่อไม่ได้');

    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'ไม่มีคนตรงกับตัวกรองนี้' })).toBeNull(),
    );
    expect(await rowOf(RECORDED.fullName)).toBeVisible();
  });
});
