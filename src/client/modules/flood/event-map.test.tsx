import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { onlineManager } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  answerWith,
  BARE,
  cellOf,
  failure,
  LIST,
  PLACE,
  RECORDED,
  renderAt,
  rowOf,
  serve,
  listing,
  UNIT,
  type Answer,
} from '@/test/flood-list';
import { SELECTED_NAME } from '@/features/map/placement';

/**
 * The map beside a Flood Event's list (#32; Spec #2 stories 60–66), with the API faked at the
 * fetch boundary, for presentation rules only. Synthetic Data only (ADR-0018).
 */

beforeEach(() => {
  // The test DOM has no layout to scroll.
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const theMap = () => screen.findByRole('region', { name: 'แผนที่' });

describe('what the map could place, and what it could not (story 63)', () => {
  it('says how many Dwellings it placed, and that the others are still on the list', async () => {
    serve(
      UNIT,
      answerWith({
        map: { places: [PLACE], unplaced: { dwellings: 2, orderNumbers: [4, 18, 27] } },
      }),
    );
    renderAt();

    const map = await theMap();
    expect(await within(map).findByText('แผนที่ · 1 จาก 3 หลัง')).toBeVisible();
    expect(map).toHaveTextContent('2 หลังไม่มีพิกัด (ลำดับ 4, 18, 27)');
    expect(map).toHaveTextContent('ยังอยู่ในรายชื่อ แต่วางบนแผนที่ไม่ได้');
  });

  it('writes order numbers that follow each other as one run', async () => {
    serve(
      UNIT,
      answerWith({
        map: { places: [], unplaced: { dwellings: 6, orderNumbers: [1, 2, 4, 5, 6, 9] } },
      }),
    );
    renderAt();

    expect(await screen.findByText(/หลังไม่มีพิกัด/)).toBeVisible();
    expect(await theMap()).toHaveTextContent('(ลำดับ 1, 2, 4–6, 9)');
  });

  it('says nothing is missing when every Dwelling was placed', async () => {
    serve(UNIT, answerWith());
    renderAt();

    const map = await theMap();
    expect(await within(map).findByText('แผนที่ · 1 จาก 1 หลัง')).toBeVisible();
    expect(map).not.toHaveTextContent('ไม่มีพิกัด');
  });
});

describe('when the map cannot be shown (story 65)', () => {
  it('says so, keeps the list working, and tries again when asked', async () => {
    let up = false;
    const boundaries: Answer = (url) =>
      up
        ? Response.json({ subdistricts: [] })
        : (failure(500, 'INTERNAL_SERVER_ERROR')(url) as Response);
    serve(UNIT, answerWith(), [], undefined, {}, boundaries);
    renderAt();

    const map = await theMap();
    expect(await within(map).findByText('แสดงแผนที่ไม่ได้ตอนนี้')).toBeVisible();
    expect(map).toHaveTextContent('รายชื่อยังใช้งานได้ตามปกติ');
    expect(await rowOf(RECORDED.fullName)).toBeVisible();

    up = true;
    await userEvent.click(within(map).getByRole('button', { name: 'ลองอีกครั้ง' }));
    expect(await within(map).findByText('แผนที่ · 1 จาก 1 หลัง')).toBeVisible();
  });

  it('says so too when what it is drawn on turns out broken', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const boundary = [[[[0, 0], null, [0.1, 0.1]]]];
    serve(UNIT, answerWith(), [], undefined, {}, () =>
      Response.json({ subdistricts: [{ code: '990101', name: 'สมมติหนึ่ง', boundary }] }),
    );
    renderAt();

    expect(await within(await theMap()).findByText('แสดงแผนที่ไม่ได้ตอนนี้')).toBeVisible();
    expect(await rowOf(RECORDED.fullName)).toBeVisible();
  });
});

const SYNTHETIC = {
  version: 'synthetic-1',
  inputs: ['devices'],
  statement: 'เกณฑ์สมมติ',
  approval: 'provisional',
};
const CALCULATED = { state: 'calculated', level: 'mid', criteriaVersion: 'synthetic-1' };
const AT = { state: 'verified', latitude: 0.05, longitude: 0.0625, accuracyMeters: 8 };
const FIRST = { ...RECORDED, orderNumber: 1, priority: CALCULATED, location: AT };
const SECOND = { ...BARE, orderNumber: 2, priority: CALCULATED, location: AT };
/** The two of them in one Dwelling, and someone on the next page some kilometres away. */
const SHARED = {
  ...PLACE,
  people: [
    { personKey: 'm-recorded', orderNumber: 1, status: 'not_contacted', page: 1 },
    { personKey: 'm-bare', orderNumber: 2, status: 'awaiting', page: 1 },
  ],
};
const FAR = {
  placeKey: 'p-far',
  latitude: 0.09,
  longitude: 0.02,
  people: [{ personKey: 'm-far', orderNumber: 51, status: 'unreachable', page: 2 }],
};
const FAR_PERSON = {
  ...SECOND,
  handle: 'h-far',
  personKey: 'm-far',
  fullName: 'นางสมมติ หน้าสอง',
  orderNumber: 51,
};
const bothPages: Answer = (url) => {
  const second = url.searchParams.get('page') === '2';
  return Response.json(
    listing({
      priorityCriteria: SYNTHETIC,
      people: second ? [FAR_PERSON] : [FIRST, SECOND],
      map: { places: [SHARED, FAR], unplaced: { dwellings: 0, orderNumbers: [] } },
      page: second ? 2 : 1,
      total: 51,
    }),
  );
};
const theGround = async () =>
  within(await theMap()).findByRole('group', { name: 'เลื่อนแผนที่ด้วยปุ่มลูกศร' });
const pin = async (name: RegExp) => within(await theMap()).findByRole('button', { name });

describe('one selection, in the list and on the map (story 61; The One Selection Mark Rule)', () => {
  it('shows a Dwelling once, with the order number and status of each who lives there', async () => {
    serve(UNIT, bothPages);
    renderAt();

    const shared = await within(await theMap()).findByRole('group', { name: 'บ้านที่มี 2 คน' });
    expect(
      within(shared)
        .getAllByRole('button')
        .map((each) => each.textContent),
    ).toEqual(['1', '2']);
    expect(within(shared).getByRole('button', { name: /^ลำดับ 1 .* ยังไม่ได้ติดต่อ$/ })).toBeVisible();
    expect(within(shared).getByRole('button', { name: /^ลำดับ 2 .* รออพยพ$/ })).toBeVisible();
  });

  it('marks on the map whoever is chosen in the list, by name, and lets go when pressed again', async () => {
    serve(UNIT, bothPages);
    renderAt();

    const row = await rowOf(RECORDED.fullName);
    const show = within(row).getByRole('button', { name: `ดูบนแผนที่ ${RECORDED.fullName}` });
    expect(show).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(show);

    expect(show).toHaveAttribute('aria-pressed', 'true');
    // Where the map takes the list's place, the keyboard goes with it: here nothing is laid out.
    const map = await theMap();
    await waitFor(() => expect(map).toHaveFocus());
    expect(row).toHaveAttribute('aria-current', 'true');
    expect(await rowOf(BARE.fullName)).not.toHaveAttribute('aria-current');
    expect(await pin(/^ลำดับ 1 /)).toHaveAttribute('aria-pressed', 'true');
    expect(await pin(/^ลำดับ 2 /)).toHaveAttribute('aria-pressed', 'false');
    // The name comes from the list: the map's own data names nobody (story 66).
    expect(within(await theMap()).getByText(RECORDED.fullName)).toBeVisible();

    await userEvent.click(show);
    expect(row).not.toHaveAttribute('aria-current');
    expect(await pin(/^ลำดับ 1 /)).toHaveAttribute('aria-pressed', 'false');
  });

  it('marks in the list whoever is chosen on the map, turning to the page they are on', async () => {
    const asked = serve(UNIT, bothPages);
    renderAt();

    await userEvent.click(await pin(/^ลำดับ 51 /));

    const row = await rowOf(FAR_PERSON.fullName);
    expect(row).toHaveAttribute('aria-current', 'true');
    expect(await pin(/^ลำดับ 51 /)).toHaveAttribute('aria-pressed', 'true');
    // The list is turned to them, never kept to them: a press on the map filters nothing (story 64).
    expect(asked.filter((url) => url.startsWith(LIST)).at(-1)).toBe(`${LIST}?page=2`);
  });

  it('leads from the map back to their row, and the keyboard with it', async () => {
    serve(UNIT, bothPages);
    renderAt();

    await userEvent.click(await screen.findByRole('button', { name: 'แผนที่' }));
    await userEvent.click(await pin(/^ลำดับ 2 /));
    await userEvent.click(
      within(await theMap()).getByRole('button', { name: `ดู ${BARE.fullName} ในรายชื่อ` }),
    );

    expect(screen.getByRole('button', { name: 'รายการ' })).toHaveAttribute('aria-pressed', 'true');
    const row = await rowOf(BARE.fullName);
    await waitFor(() =>
      expect(within(row).getByRole('link', { name: BARE.fullName })).toHaveFocus(),
    );
  });

  it('offers no way to the map to whoever has no coordinates', async () => {
    serve(
      UNIT,
      answerWith({
        people: [{ ...RECORDED, location: { state: 'none' } }],
        map: { places: [], unplaced: { dwellings: 1, orderNumbers: [] } },
      }),
    );
    renderAt();

    const row = await rowOf(RECORDED.fullName);
    expect(within(row).queryByRole('button', { name: /^ดูบนแผนที่/ })).toBeNull();
  });

  it('draws the order pin of whoever has no coordinates dotted, unlike any pin on the map', async () => {
    serve(
      UNIT,
      answerWith({
        priorityCriteria: SYNTHETIC,
        people: [FIRST, { ...SECOND, location: { state: 'none' } }],
        map: { places: [SHARED], unplaced: { dwellings: 1, orderNumbers: [2] } },
      }),
    );
    renderAt();

    const orderPin = async (name: string) =>
      within(await rowOf(name)).getByText('ลำดับ', { exact: false }).parentElement;
    expect(await orderPin(BARE.fullName)).toHaveClass('border-dotted');
    expect(await orderPin(RECORDED.fullName)).not.toHaveClass('border-dotted');
  });
});

describe('the map as statuses are saved and criteria are not in force', () => {
  it('shows a status glyph and no number while no criteria are in force', async () => {
    serve(UNIT, answerWith());
    renderAt();

    const only = await pin(/ยังไม่ได้ติดต่อ$/);
    expect(only).toHaveAccessibleName(`${RECORDED.fullName} ยังไม่ได้ติดต่อ`);
    expect(only).toHaveTextContent('');
  });

  it('shows a status just saved, without the list being read again', async () => {
    const asked = serve(UNIT, bothPages, [], () =>
      Response.json(
        {
          becameCurrent: true,
          current: {
            status: 'awaiting',
            recorded: {
              effectiveAt: '2026-12-15T03:00:00.000Z',
              enteredAt: '2026-12-15T03:00:00.000Z',
              organization: { kind: 'unit', name: 'รพ.สต.สมมติ' },
              by: 'ผู้ใช้สมมติ',
            },
          },
        },
        { status: 201 },
      ),
    );
    renderAt();

    expect(await pin(/^ลำดับ 1 /)).toHaveAccessibleName(/ยังไม่ได้ติดต่อ$/);
    await userEvent.click(
      within(await cellOf(RECORDED.fullName, 'สถานะการอพยพ')).getByRole('button'),
    );
    const panel = await screen.findByRole('dialog');
    await userEvent.click(within(panel).getByRole('radio', { name: /รออพยพ/ }));
    await userEvent.click(within(panel).getByRole('button', { name: /บันทึก/ }));

    expect(await pin(/^ลำดับ 1 .*รออพยพ$/)).toBeVisible();
    expect(asked.filter((url) => url.startsWith(LIST))).toHaveLength(1);
  });
});

/** Three Dwellings: two some 15 metres apart, or at one position, and one some kilometres away. */
const neighbours = (apart = 0.00014) => {
  const near = (personKey: string, orderNumber: number, longitude: number) => ({
    placeKey: `p-${orderNumber}`,
    latitude: 0.05,
    longitude,
    people: [{ personKey, orderNumber, status: 'not_contacted', page: 1 }],
  });
  return answerWith({
    priorityCriteria: SYNTHETIC,
    people: [FIRST, SECOND],
    map: {
      places: [near('m-recorded', 1, 0.0625), near('m-bare', 2, 0.0625 + apart), FAR],
      unplaced: { dwellings: 0, orderNumbers: [] },
    },
    total: 3,
  });
};
const onMap = async () =>
  within(await theMap())
    .queryAllByRole('button', { name: /^ลำดับ/ })
    .map((each) => each.textContent);

describe('Dwellings too close to tell apart (the map as approved, 2026-12-21)', () => {
  it.each([
    ['near each other', 0.00014],
    ['at one position', 0],
  ])('counts those %s as one group, and shows each when it is pressed', async (_, apart) => {
    serve(UNIT, neighbours(apart));
    renderAt();

    const group = await pin(/^2 หลัง/);
    expect(await onMap()).toEqual(['51']);
    await userEvent.click(group);

    expect(await onMap()).toEqual(['1', '2']);
    const [one, two] = [await pin(/^ลำดับ 1 /), await pin(/^ลำดับ 2 /)];
    expect(placeOf(one)).not.toEqual(placeOf(two));
    // What was pressed is gone, so the keyboard goes on from the map, before its pins.
    const ground = await theGround();
    await waitFor(() => expect(ground).toHaveFocus());
  });

  it('says what is shown once a group is pressed, until the map is moved again (9GotStory/care-map#274)', async () => {
    serve(UNIT, neighbours());
    renderAt();

    const map = await theMap();
    const said = () =>
      within(map)
        .getAllByRole('status')
        .map((each) => each.textContent)
        .join(' ');
    await userEvent.click(await pin(/^2 หลัง/));
    expect(said()).toContain('แสดง 2 หลัง');

    await userEvent.click(await pin(/^ย่อแผนที่$/));
    expect(said()).not.toContain('แสดง');
  });

  it('says too how many groups are left, once a pressed one parts into more (9GotStory/care-map#274)', async () => {
    const at = (key: string, longitude: number) => ({
      placeKey: `p-${key}`,
      latitude: 0.05,
      longitude,
      people: [{ personKey: `m-${key}`, orderNumber: null, status: 'not_contacted', page: 1 }],
    });
    serve(
      UNIT,
      answerWith({
        // Two at one position and a third a few hundred metres on, with others far off.
        map: {
          places: [at('a', 0.0625), at('b', 0.0625), at('c', 0.066), at('d', -0.1), at('e', 0.2)],
          unplaced: { dwellings: 0, orderNumbers: [] },
        },
        total: 5,
      }),
    );
    renderAt();

    await userEvent.click(await pin(/^3 หลัง/));

    expect(await theMap()).toHaveTextContent('แสดง 1 หลัง และ 1 กลุ่ม');
  });

  it('goes in to whoever is chosen until their pin is clear of others, and marks their group from afar', async () => {
    serve(UNIT, neighbours());
    renderAt();

    const row = await rowOf(BARE.fullName);
    await pin(/^2 หลัง/);
    await userEvent.click(within(row).getByRole('button', { name: /^ดูบนแผนที่/ }));

    expect(await pin(/^ลำดับ 2 /)).toHaveAttribute('aria-pressed', 'true');
    const zoomOut = await pin(/^ย่อแผนที่$/);
    for (let press = 0; press < 20; press += 1) await userEvent.click(zoomOut);
    expect(await pin(/^2 หลัง/)).toHaveAccessibleName(/รวมคนที่เลือก/);
  });
});

/** Where the test DOM was told to put the pin of this button. */
const placeOf = (button: HTMLElement) => {
  const { left, top } = button.closest<HTMLElement>('[style*="left"]')!.style;
  return { x: parseFloat(left), y: parseFloat(top) };
};

describe('moving about the map', () => {
  it('zooms in until neighbours part, and out again to the whole area', async () => {
    serve(UNIT, neighbours());
    renderAt();

    await pin(/^2 หลัง/);
    const zoomIn = await pin(/^ขยายแผนที่$/);
    for (let press = 0; press < 20; press += 1) await userEvent.click(zoomIn);
    // As close as it goes, it says so and keeps the keyboard.
    expect(zoomIn).toHaveAttribute('aria-disabled', 'true');
    expect(zoomIn).toHaveFocus();
    const zoomOut = await pin(/^ย่อแผนที่$/);
    for (let press = 0; press < 20; press += 1) await userEvent.click(zoomOut);
    expect(zoomOut).toHaveAttribute('aria-disabled', 'true');
    expect(await onMap()).toEqual(['51']);
    expect(await pin(/^2 หลัง/)).toBeVisible();
  });

  it('brings whoever is chosen in the list into view', async () => {
    serve(UNIT, neighbours(0.01));
    renderAt();

    await userEvent.click(await pin(/^ลำดับ 51 /));
    const zoomIn = await pin(/^ขยายแผนที่$/);
    for (let press = 0; press < 6; press += 1) await userEvent.click(zoomIn);
    const row = await rowOf(RECORDED.fullName);
    await userEvent.click(within(row).getByRole('button', { name: /^ดูบนแผนที่/ }));

    expect(placeOf(await pin(/^ลำดับ 1 /))).toEqual({ x: 143, y: 176 });
  });

  it('moves as it is dragged, and never keeps the list to anything (story 64)', async () => {
    const asked = serve(UNIT, neighbours());
    renderAt();

    const before = placeOf(await pin(/^ลำดับ 51 /));
    const ground = within(await theMap()).getByText('ต.สมมติหนึ่ง');
    fireEvent.pointerDown(ground, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(ground, { clientX: 130, clientY: 90 });
    fireEvent.pointerUp(ground, { clientX: 130, clientY: 90 });
    fireEvent.click(ground);

    const after = placeOf(await pin(/^ลำดับ 51 /));
    expect(after.x - before.x).toBeCloseTo(30);
    expect(after.y - before.y).toBeCloseTo(-10);
    expect(asked.filter((url) => url.startsWith(LIST))).toEqual([`${LIST}?page=1`]);
  });

  it('draws the subdistricts beneath as names and outlines that cannot be pressed', async () => {
    serve(UNIT, neighbours());
    renderAt();

    const map = await theMap();
    expect(await within(map).findByText('ต.สมมติหนึ่ง')).toBeInTheDocument();
    expect(within(map).queryByRole('button', { name: /สมมติหนึ่ง/ })).toBeNull();
    expect(within(map).queryByRole('link')).toBeNull();
  });
});

describe('never losing track of whoever is chosen (story 61)', () => {
  const turnTo = async (name: string) =>
    userEvent.click(await screen.findByRole('button', { name }));

  it('leads back to them once the list is turned to another page', async () => {
    serve(UNIT, bothPages);
    renderAt();

    await userEvent.click(await pin(/^ลำดับ 51 /));
    await rowOf(FAR_PERSON.fullName);
    await turnTo('หน้าก่อน');
    await rowOf(RECORDED.fullName);

    expect(await pin(/^ลำดับ 51 /)).toHaveAttribute('aria-pressed', 'true');
    const back = await pin(/^ดู คนที่เลือก ในรายชื่อ$/);
    // Wide enough for both, it is there only while their row is not.
    expect(back.closest('.beside\\:hidden')).toBeNull();
    await userEvent.click(back);

    expect(await rowOf(FAR_PERSON.fullName)).toHaveAttribute('aria-current', 'true');
    expect((await pin(/ในรายชื่อ$/)).closest('.beside\\:hidden')).not.toBeNull();
  });

  it('comes back to a Dwelling it was moved away from, for another who lives there', async () => {
    serve(UNIT, bothPages);
    renderAt();

    const show = async (name: string) =>
      userEvent.click(within(await rowOf(name)).getByRole('button', { name: /^ดูบนแผนที่/ }));
    await show(RECORDED.fullName);
    const zoomIn = await pin(/^ขยายแผนที่$/);
    for (let press = 0; press < 3; press += 1) await userEvent.click(zoomIn);
    const ground = within(await theMap()).getByText('ต.สมมติหนึ่ง');
    fireEvent.pointerDown(ground, { button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(ground, { clientX: 400, clientY: 0 });
    fireEvent.pointerUp(ground);
    expect(await onMap()).not.toContain('2');
    await show(BARE.fullName);

    expect(await pin(/^ลำดับ 2 /)).toHaveAttribute('aria-pressed', 'true');
  });

  it('lets go of someone who has left the list, and does not take them up again', async () => {
    let gone = false;
    const list: Answer = (url) =>
      gone
        ? (answerWith({
            priorityCriteria: SYNTHETIC,
            people: [SECOND],
            map: {
              places: [{ ...SHARED, people: SHARED.people.slice(1) }],
              unplaced: { dwellings: 0, orderNumbers: [] },
            },
          })(url) as Response)
        : bothPages(url);
    serve(UNIT, list);
    renderAt();

    await userEvent.click(await pin(/^ลำดับ 1 /));
    gone = true;
    await userEvent.click(screen.getByRole('button', { name: 'โหลดใหม่' }));
    await waitFor(() => expect(screen.queryByRole('row', { name: /บัวเรียน/ })).toBeNull());
    gone = false;
    await userEvent.click(screen.getByRole('button', { name: 'โหลดใหม่' }));

    expect(await rowOf(RECORDED.fullName)).not.toHaveAttribute('aria-current');
  });

  it('stays, with everyone on it, beside a page that no longer holds anybody', async () => {
    serve(
      UNIT,
      answerWith({
        people: [],
        page: 3,
        total: 1,
        map: { places: [PLACE], unplaced: { dwellings: 0, orderNumbers: [] } },
      }),
    );
    renderAt('/flood/events/e-1?page=3');

    expect(await screen.findByText('หน้านี้ไม่มีรายชื่อแล้ว')).toBeVisible();
    expect(await within(await theMap()).findByText('แผนที่ · 1 จาก 1 หลัง')).toBeVisible();
  });
});

describe('the selection while the list is read again (code review, 2026-12-22)', () => {
  it('keeps them marked, and the map where it was, while the list turns to another page', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    serve(UNIT, async (url) => {
      if (url.searchParams.get('page') === '2') await held;
      return bothPages(url);
    });
    renderAt();

    await userEvent.click(await pin(/^ลำดับ 1 /));
    const where = placeOf(await pin(/^ลำดับ 1 /));
    await userEvent.click(await screen.findByRole('button', { name: 'หน้าถัดไป' }));

    expect(await pin(/^ลำดับ 1 /)).toHaveAttribute('aria-pressed', 'true');
    expect(placeOf(await pin(/^ลำดับ 1 /))).toEqual(where);
    expect(await pin(/ในรายชื่อ$/)).toBeInTheDocument();
    release();
    await rowOf(FAR_PERSON.fullName);
    expect(await pin(/^ลำดับ 1 /)).toHaveAttribute('aria-pressed', 'true');
    expect(placeOf(await pin(/^ลำดับ 1 /))).toEqual(where);
  });

  it('stays on the list when the map is already beside it', async () => {
    serve(UNIT, bothPages);
    renderAt();

    // The test DOM lays nothing out: here the map is shown, as it is beside the list.
    vi.spyOn(await theMap(), 'getClientRects').mockReturnValue([
      new DOMRect(0, 0, 288, 400),
    ] as unknown as DOMRectList);
    const button = within(await rowOf(RECORDED.fullName)).getByRole('button', {
      name: /^ดูบนแผนที่/,
    });
    await userEvent.click(button);

    expect(screen.getByRole('button', { name: 'รายการ' })).toHaveAttribute('aria-pressed', 'true');
    expect(button).toHaveFocus();
  });

  it('never draws a neighbour under the chosen name, however far out the map goes', async () => {
    const at = (personKey: string, orderNumber: number, latitude: number) => ({
      placeKey: `p-${orderNumber}`,
      latitude,
      longitude: 0.0625,
      people: [{ personKey, orderNumber, status: 'not_contacted', page: 1 }],
    });
    serve(
      UNIT,
      answerWith({
        priorityCriteria: SYNTHETIC,
        people: [FIRST, SECOND],
        // The first lives just south of the second, where the second's name is written.
        map: {
          places: [at('m-recorded', 1, 0.0496), at('m-bare', 2, 0.05), FAR],
          unplaced: { dwellings: 0, orderNumbers: [] },
        },
        total: 3,
      }),
    );
    renderAt();

    const row = await rowOf(BARE.fullName);
    await userEvent.click(within(row).getByRole('button', { name: /^ดูบนแผนที่/ }));
    const zoomOut = await pin(/^ย่อแผนที่$/);
    for (let press = 0; press < 8; press += 1) {
      if ((await onMap()).includes('1')) {
        const [one, two] = [placeOf(await pin(/^ลำดับ 1 /)), placeOf(await pin(/^ลำดับ 2 /))];
        const underName =
          Math.abs(one.x - two.x) < SELECTED_NAME.width / 2 &&
          one.y > two.y &&
          // A pin is 30px tall, and the name starts 6px below it.
          one.y - two.y < 15 + 6 + SELECTED_NAME.height + 15;
        expect(underName, `after ${press} presses`).toBe(false);
      }
      await userEvent.click(zoomOut);
    }
  });
});

describe('a signal that comes and goes', () => {
  afterEach(() => onlineManager.setOnline(true));

  it('says the map cannot be shown when the signal is lost before it is read', async () => {
    let lost = false;
    serve(UNIT, (url) => {
      if (!lost) onlineManager.setOnline(false);
      lost = true;
      return answerWith()(url);
    });
    renderAt();

    expect(await rowOf(RECORDED.fullName)).toBeVisible();
    expect(await within(await theMap()).findByText('แสดงแผนที่ไม่ได้ตอนนี้')).toBeVisible();
  });

  it('keeps the keyboard on the way to try again while it tries', async () => {
    let answer: (response: Response) => void = () => {};
    let tries = 0;
    serve(UNIT, answerWith(), [], undefined, {}, (url) => {
      tries += 1;
      if (tries === 1) return failure(500, 'INTERNAL_SERVER_ERROR')(url);
      return new Promise((resolve) => (answer = resolve));
    });
    renderAt();

    const again = await pin(/^ลองอีกครั้ง$/);
    await userEvent.click(again);
    expect(again).toBeInTheDocument();
    expect(again).toHaveFocus();
    answer(Response.json({ subdistricts: [] }));

    expect(await within(await theMap()).findByText('แผนที่ · 1 จาก 1 หลัง')).toBeVisible();
    const map = await theMap();
    await waitFor(() => expect(map).toHaveFocus());
  });
});

describe('finding the way about the map (design check, 2026-12-21)', () => {
  const drag = async (by: { x: number; y: number }, pointerId = 1) => {
    const ground = within(await theMap()).getByText('ต.สมมติหนึ่ง');
    fireEvent.pointerDown(ground, { button: 0, pointerId, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(ground, { pointerId, clientX: by.x, clientY: by.y });
    return ground;
  };

  it('says how many Dwellings are out of sight, and shows them all again at one press', async () => {
    serve(UNIT, bothPages);
    renderAt();

    const map = await theMap();
    const opening = placeOf(await pin(/^ลำดับ 51 /));
    expect(map).not.toHaveTextContent('นอกกรอบ');
    const zoomIn = await pin(/^ขยายแผนที่$/);
    for (let press = 0; press < 4; press += 1) await userEvent.click(zoomIn);
    expect(await onMap()).toEqual([]);
    expect(within(map).getByText('อีก 2 หลังอยู่นอกกรอบ')).toBeVisible();
    await userEvent.click(await pin(/^ดูทั้งหมด$/));

    expect(placeOf(await pin(/^ลำดับ 51 /))).toEqual(opening);
    expect(map).not.toHaveTextContent('นอกกรอบ');
    const ground = await theGround();
    await waitFor(() => expect(ground).toHaveFocus());
  });

  it('moves with the arrow keys once it has the keyboard, and not from what is on it', async () => {
    serve(UNIT, bothPages);
    renderAt();

    const before = placeOf(await pin(/^ลำดับ 51 /));
    (await theGround()).focus();
    await userEvent.keyboard('{ArrowLeft}');
    const after = placeOf(await pin(/^ลำดับ 51 /));
    expect(after.x).toBeGreaterThan(before.x);
    expect(after.y).toBeCloseTo(before.y);

    (await pin(/^ลำดับ 51 /)).focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(placeOf(await pin(/^ลำดับ 51 /))).toEqual(after);
  });

  it('stays where it is when a second finger comes down', async () => {
    serve(UNIT, bothPages);
    renderAt();

    await pin(/^ลำดับ 51 /);
    const ground = await drag({ x: 10, y: 0 });
    const held = placeOf(await pin(/^ลำดับ 51 /));
    fireEvent.pointerDown(ground, { button: 0, pointerId: 2, clientX: 200, clientY: 200 });
    fireEvent.pointerMove(ground, { pointerId: 1, clientX: 60, clientY: 0 });
    fireEvent.pointerMove(ground, { pointerId: 2, clientX: 90, clientY: 90 });

    expect(placeOf(await pin(/^ลำดับ 51 /))).toEqual(held);
  });

  it('is one press away for the keyboard, past the whole list', async () => {
    serve(UNIT, bothPages);
    renderAt();

    await userEvent.click(await screen.findByRole('button', { name: 'ข้ามไปแผนที่' }));
    const map = await theMap();
    await waitFor(() => expect(map).toHaveFocus());
  });

  it('brings whoever is chosen back into view when the list is shown again', async () => {
    serve(UNIT, bothPages);
    renderAt();

    await userEvent.click(await pin(/^ลำดับ 2 /));
    await userEvent.click(screen.getByRole('button', { name: 'แผนที่' }));
    vi.mocked(Element.prototype.scrollIntoView).mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'รายการ' }));

    expect(vi.mocked(Element.prototype.scrollIntoView).mock.instances).toEqual([
      await rowOf(BARE.fullName),
    ]);
  });
});
