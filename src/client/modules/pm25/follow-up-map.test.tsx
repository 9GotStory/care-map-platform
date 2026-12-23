import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BARE,
  CONFIRMED,
  DHO,
  EPISODE,
  listing,
  PLACE,
  RECORDED,
  refusal,
  renderEpisode,
  rowOf,
  serve,
  UNIT,
} from '@/test/follow-up-list';

/**
 * The map beside an episode's follow-up list (#46; Spec #3 story 37), with the API faked at the
 * fetch boundary, for presentation rules only. How any map moves, groups its pins and follows
 * whoever is chosen is tested with Flood's (#32). Synthetic Data only (ADR-0018).
 */

beforeEach(() => {
  // The test DOM has no layout to scroll.
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const theMap = () => screen.findByRole('region', { name: 'แผนที่' });
const pin = async (name: RegExp | string) => within(await theMap()).findByRole('button', { name });

describe('the same people and states as the list', () => {
  it('shows each Dwelling once, with the follow-up state of each who lives there, and no number', async () => {
    const people = [
      { personKey: 'm-recorded', state: 'followed_up', page: 1 },
      { personKey: 'm-other', state: 'unreachable', page: 2 },
    ];
    serve(UNIT, () => listing({ map: { places: [{ ...PLACE, people }], unplacedDwellings: 0 } }));
    renderEpisode();

    const shared = await within(await theMap()).findByRole('group', { name: 'บ้านที่มี 2 คน' });
    const pins = within(shared).getAllByRole('button');
    // Only whom the page of the list names is named; nothing in the map's own data does.
    expect(pins.map((each) => each.getAttribute('aria-label'))).toEqual([
      `${RECORDED.fullName} ติดตามแล้ว`,
      'ติดต่อไม่ได้',
    ]);
    // The list is in no order of urgency, so nobody has a number.
    expect(shared).toHaveTextContent('');
  });
});

/** Someone on the second page, some kilometres away. */
const FAR = { ...RECORDED, handle: 'h-far', personKey: 'm-far', fullName: 'นางสมมติ หน้าสอง' };
const FAR_PLACE = {
  placeKey: 'p-far',
  latitude: 0.09,
  longitude: 0.02,
  people: [{ personKey: 'm-far', state: 'unreachable', page: 2 }],
};
const bothPages = (asked: URLSearchParams) => {
  const second = asked.get('page') === '2';
  return listing({
    people: [second ? FAR : RECORDED],
    map: { places: [PLACE, FAR_PLACE], unplacedDwellings: 0 },
    page: second ? 2 : 1,
    total: 51,
  });
};
const showOnMap = async (name: string) =>
  within(await rowOf(name)).getByRole('button', { name: `ดูบนแผนที่ ${name}` });

describe('one selection, in the list and on the map (The One Selection Mark Rule)', () => {
  it('marks on the map whoever is chosen in the list, by name, and lets go when pressed again', async () => {
    serve(UNIT, bothPages);
    renderEpisode();

    const show = await showOnMap(RECORDED.fullName);
    expect(show).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(show);

    const row = await rowOf(RECORDED.fullName);
    expect(show).toHaveAttribute('aria-pressed', 'true');
    expect(row).toHaveAttribute('aria-current', 'true');
    expect(await pin(new RegExp(`^${RECORDED.fullName}`))).toHaveAttribute('aria-pressed', 'true');
    expect(within(await theMap()).getByText(RECORDED.fullName)).toBeVisible();

    await userEvent.click(show);
    expect(row).not.toHaveAttribute('aria-current');
    expect(await pin(new RegExp(`^${RECORDED.fullName}`))).toHaveAttribute('aria-pressed', 'false');
  });

  it('marks in the list whoever is chosen on the map, turning to their page and filtering nothing', async () => {
    const asked = serve(UNIT, bothPages);
    renderEpisode();

    await userEvent.click(await pin('ติดต่อไม่ได้'));

    const row = await rowOf(FAR.fullName);
    expect(row).toHaveAttribute('aria-current', 'true');
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.instances).toContain(row);
    expect(asked.at(-1)).toBe('?page=2&sort=place');
  });

  it('leads from the map back to their row, and the keyboard with it', async () => {
    serve(UNIT, bothPages);
    renderEpisode();

    await userEvent.click(await screen.findByRole('button', { name: 'แผนที่' }));
    await userEvent.click(await pin(new RegExp(`^${RECORDED.fullName}`)));
    await userEvent.click(await pin(`ดู ${RECORDED.fullName} ในรายชื่อ`));

    expect(screen.getByRole('button', { name: 'รายการ' })).toHaveAttribute('aria-pressed', 'true');
    const row = await rowOf(RECORDED.fullName);
    await waitFor(() =>
      expect(within(row).getByRole('link', { name: RECORDED.fullName })).toHaveFocus(),
    );
  });
});

describe('what the map could not place', () => {
  it('counts Dwellings with no coordinates and people with no recorded address apart, all still listed', async () => {
    serve(DHO, () =>
      listing({
        people: [
          { ...RECORDED, residence: { ...RECORDED.residence, locationState: 'none' } },
          BARE,
        ],
        map: { places: [], unplacedDwellings: 3 },
        withoutResidence: 2,
      }),
    );
    renderEpisode();

    const map = await theMap();
    expect(await within(map).findByText('แผนที่ · 0 จาก 3 หลัง')).toBeVisible();
    expect(within(map).getByText('3 หลังไม่มีพิกัด')).toBeVisible();
    expect(within(map).getByText('2 คนไม่ได้บันทึกที่อยู่หลัก')).toBeVisible();
    expect(map).toHaveTextContent('ยังอยู่ในรายชื่อ แต่วางบนแผนที่ไม่ได้');
    const row = await rowOf(RECORDED.fullName);
    expect(within(row).getByText('ไม่มีพิกัด')).toBeVisible();
    // Neither has a way to a place there is none of.
    expect(screen.queryByRole('button', { name: /^ดูบนแผนที่/ })).toBeNull();
    // With no address at all, that is the gap to name, and not the coordinates.
    expect(within(await rowOf(BARE.fullName)).queryByText('ไม่มีพิกัด')).toBeNull();
  });

  it('says a position nobody confirmed is not confirmed, and nothing of one that is', async () => {
    const other = {
      ...FAR,
      residence: { ...RECORDED.residence, locationState: 'unverified' },
    };
    serve(UNIT, () => listing({ people: [RECORDED, other] }));
    renderEpisode();

    expect(within(await rowOf(FAR.fullName)).getByText('พิกัดยังไม่ยืนยัน')).toBeVisible();
    expect(await rowOf(RECORDED.fullName)).not.toHaveTextContent(/พิกัด/);
    expect(await theMap()).not.toHaveTextContent(/ไม่มีพิกัด|ไม่ได้บันทึก/);
  });

  it('is not there while nobody is recorded as living in the area', async () => {
    serve(DHO, () =>
      listing({
        people: [BARE],
        map: { places: [], unplacedDwellings: 0 },
        total: 0,
        withoutResidence: 1,
      }),
    );
    renderEpisode();

    expect(await rowOf(BARE.fullName)).toBeVisible();
    expect(screen.queryByRole('region', { name: 'แผนที่' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'แสดงเป็น' })).toBeNull();
  });
});

describe('the map as follow-ups are saved, and when it cannot be shown', () => {
  it('shows a state just saved, without the list being read again', async () => {
    const recorded = {
      effectiveAt: '2026-12-16T05:40:00.000Z',
      enteredAt: '2026-12-16T05:40:00.000Z',
      by: 'สมชาย ทดสอบ',
      organization: { kind: 'unit', name: 'รพ.สต.สมมติเอ' },
    };
    const asked = serve(UNIT, undefined, CONFIRMED, {
      '/api/modules/pm25/follow-up-options': () => ({
        lists: { version: 'l-1', synthetic: true },
        advice: [],
        measures: [],
        referralOutcomes: [],
        destinations: [],
        screening: null,
      }),
      [`${EPISODE}/follow-ups`]: () => ({
        followUp: {
          state: 'unreachable',
          last: { result: 'unreachable', channel: 'phone', recorded },
        },
      }),
    });
    renderEpisode();

    expect(await pin(`${RECORDED.fullName} ยังไม่ได้ติดตาม`)).toBeVisible();
    await userEvent.click(await screen.findByRole('button', { name: /^บันทึกการติดตามของ/ }));
    const panel = await screen.findByRole('dialog');
    await userEvent.click(await within(panel).findByRole('radio', { name: 'โทรศัพท์' }));
    await userEvent.click(within(panel).getByRole('radio', { name: 'ติดต่อไม่ได้' }));
    await userEvent.click(within(panel).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await pin(`${RECORDED.fullName} ติดต่อไม่ได้`)).toBeVisible();
    expect(asked).toHaveLength(1);
  });

  it('says so, and the list goes on working', async () => {
    serve(UNIT, undefined, CONFIRMED, {
      '/api/modules/registry/boundaries': () => refusal('INTERNAL_SERVER_ERROR', 500),
    });
    renderEpisode();

    const map = await theMap();
    expect(await within(map).findByText('แสดงแผนที่ไม่ได้ตอนนี้')).toBeVisible();
    expect(map).toHaveTextContent('รายชื่อยังใช้งานได้ตามปกติ');
    expect(await rowOf(RECORDED.fullName)).toBeVisible();
  });
});

describe('the selection as the list is kept to another unit, or read again (code review, 2026-12-22)', () => {
  const OTHER_UNIT = { kind: 'unit', serviceUnitId: 'SU-SYN-02', name: 'รพ.สต.สมมติบี' };
  const none = { not_followed_up: 0, referral_pending: 0, followed_up: 0, unreachable: 0 };
  const progress = [
    {
      unit: RECORDED.responsibleUnit,
      inArea: { ...none, not_followed_up: 2 },
      withoutResidence: 0,
    },
    { unit: OTHER_UNIT, inArea: { ...none, unreachable: 1 }, withoutResidence: 0 },
  ];
  /** So near the first of them that the map goes close to tell the two apart. */
  const NEIGHBOUR = {
    ...PLACE,
    placeKey: 'p-near',
    longitude: 0.06264,
    people: [{ personKey: 'm-near', state: 'followed_up', page: 1 }],
  };
  const byUnit = (asked: URLSearchParams) =>
    asked.has('unit')
      ? listing({
          people: [{ ...FAR, responsibleUnit: OTHER_UNIT }],
          map: {
            places: [{ ...FAR_PLACE, people: [{ ...FAR_PLACE.people[0], page: 1 }] }],
            unplacedDwellings: 0,
          },
          progress,
        })
      : listing({
          map: { places: [PLACE, NEIGHBOUR, FAR_PLACE], unplacedDwellings: 0 },
          total: 3,
          progress,
        });

  it('opens on the people of another unit, and lets go of whoever is not among them', async () => {
    serve(DHO, byUnit);
    renderEpisode();

    await userEvent.click(await showOnMap(RECORDED.fullName));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'หน่วย' }), OTHER_UNIT.name);

    expect(await rowOf(FAR.fullName)).not.toHaveAttribute('aria-current');
    expect(await pin(`${FAR.fullName} ติดต่อไม่ได้`)).toHaveAttribute('aria-pressed', 'false');
    expect(await theMap()).not.toHaveTextContent('นอกกรอบ');
  });

  it('keeps whoever is chosen when the list is sorted another way', async () => {
    serve(UNIT, (asked) =>
      asked.get('sort') === 'place' ? listing() : listing({ people: [FAR, RECORDED] }),
    );
    renderEpisode();

    await userEvent.click(await showOnMap(RECORDED.fullName));
    await userEvent.click(
      within(screen.getByRole('columnheader', { name: /ติดตามล่าสุด/ })).getByRole('button'),
    );

    await rowOf(FAR.fullName);
    expect(await rowOf(RECORDED.fullName)).toHaveAttribute('aria-current', 'true');
  });

  it('shows the list when the map goes while it stood in its place', async () => {
    let gone = false;
    serve(DHO, () =>
      gone
        ? listing({
            people: [BARE],
            map: { places: [], unplacedDwellings: 0 },
            total: 0,
            withoutResidence: 1,
          })
        : listing(),
    );
    renderEpisode();

    await userEvent.click(await screen.findByRole('button', { name: 'แผนที่' }));
    gone = true;
    await userEvent.click(screen.getByRole('button', { name: 'โหลดใหม่' }));

    const row = await rowOf(BARE.fullName);
    expect(screen.queryByRole('region', { name: 'แผนที่' })).toBeNull();
    // Nothing hides the list on a narrow screen once there is no map to give way to.
    expect(row.closest('.max-beside\\:hidden')).toBeNull();
  });
});

it('is one press away for the keyboard, past the whole list', async () => {
  serve(UNIT);
  renderEpisode();

  await userEvent.click(await screen.findByRole('button', { name: 'ข้ามไปแผนที่' }));
  const map = await theMap();
  await waitFor(() => expect(map).toHaveFocus());
});
