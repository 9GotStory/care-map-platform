import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DHO,
  UNIT,
  CONFIRMED,
  UNIT_A,
  UNASSIGNED,
  RECORDED,
  BARE,
  followedUp,
  counts,
  listing,
  refusal,
  people,
  rowOf,
  cellOf,
  address,
  serve,
  renderEpisode,
} from '@/test/follow-up-list';

/**
 * A PM2.5 Episode's follow-up list (#45; Spec #3 stories 29–36 and 38), with the API faked at
 * the fetch boundary, for presentation rules only. Synthetic Data only (ADR-0018).
 */

beforeEach(() => {
  // The test DOM has no layout to scroll.
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("a row of an episode's follow-up list", () => {
  it('shows what it takes to judge whom to contact next (story 33)', async () => {
    const person = {
      ...RECORDED,
      followUp: followedUp('followed_up'),
      dataQualityReviews: ['registry.village_location_mismatch'],
    };
    serve(UNIT, () => listing({ people: [person] }));
    renderEpisode();

    const name = await cellOf(RECORDED.fullName, 'ชื่อและที่อยู่');
    expect(name).toHaveTextContent('82 ปี');
    expect(name).toHaveTextContent('ม.1 บ้านสมมติเหนือ ต.สมมติหนึ่ง');
    expect(name).toHaveTextContent('พิกัดไม่ตรงตำบล รอ สสอ. ทบทวน');
    expect(await cellOf(RECORDED.fullName, 'อุปกรณ์การแพทย์')).toHaveTextContent('เครื่องผลิตออกซิเจน');
    const last = await cellOf(RECORDED.fullName, 'ติดตามล่าสุด');
    expect(last).toHaveTextContent('10:12 รพ.สต.สมมติเอ');
    expect(last).toHaveTextContent('โทรศัพท์ ติดต่อได้');
  });

  it("gives the person's own numbers before the Primary Caregiver's", async () => {
    serve(UNIT);
    renderEpisode();

    const contact = await cellOf(RECORDED.fullName, 'ติดต่อ');
    const links = within(contact).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'tel:0810000145',
      'tel:0810000101',
    ]);
    expect(links[0]).toHaveAccessibleName('081-000-0145 โทรหานางบัวเรียน สมมุติ');
    expect(links[1]).toHaveAccessibleName('081-000-0101 โทรหาผู้ดูแลของนางบัวเรียน สมมุติ');
    expect(contact).toHaveTextContent('บุตร');
  });

  it('names each thing that is not recorded', async () => {
    serve(DHO, () => listing({ people: [BARE], total: 0, withoutResidence: 1 }));
    renderEpisode();

    const name = await cellOf(BARE.fullName, 'ชื่อและที่อยู่');
    for (const gap of ['ไม่ทราบอายุ', 'ไม่มีหน่วยรับผิดชอบ', 'ที่อยู่หลักยังไม่บันทึก']) {
      expect(within(name).getByText(gap)).toBeVisible();
    }
    expect(await cellOf(BARE.fullName, 'อุปกรณ์การแพทย์')).toHaveTextContent('อุปกรณ์ยังไม่บันทึก');
    const contact = await cellOf(BARE.fullName, 'ติดต่อ');
    expect(contact).toHaveTextContent('เจ้าตัว เบอร์ยังไม่บันทึก');
    expect(contact).toHaveTextContent('ผู้ดูแลยังไม่บันทึก');
    expect(await cellOf(BARE.fullName, 'ติดตามล่าสุด')).toHaveTextContent('ยังไม่มีบันทึก');
  });

  it.each([
    ['not_followed_up', 'ยังไม่ได้ติดตาม'],
    ['referral_pending', 'ส่งต่อแล้ว รอผล'],
    ['followed_up', 'ติดตามแล้ว'],
    ['unreachable', 'ติดต่อไม่ได้'],
  ])('names the person and the state on the stamp of %s (story 34)', async (state, word) => {
    const followUp = state === 'not_followed_up' ? RECORDED.followUp : followedUp(state);
    serve(UNIT, () => listing({ people: [{ ...RECORDED, followUp }] }));
    renderEpisode();

    const row = await rowOf(RECORDED.fullName);
    // The stamp is the button that records the next follow-up (#47).
    expect(
      within(row).getByRole('button', {
        name: `บันทึกการติดตามของนางบัวเรียน สมมุติ ตอนนี้: ${word}`,
      }),
    ).toBeVisible();
    expect(screen.getByRole('main')).not.toHaveTextContent(/เกินกำหนด|ครบกำหนด|เลยกำหนด/);
  });

  it('opens the person page by a session handle, which the address never sends', async () => {
    const asked = serve(UNIT);
    renderEpisode();

    const row = within(await rowOf(RECORDED.fullName));
    expect(row.getByRole('link', { name: RECORDED.fullName })).toHaveAttribute(
      'href',
      '/person#h-recorded',
    );
    expect(decodeURIComponent(asked.join('\n'))).not.toMatch(/h-recorded|บัวเรียน/);
  });

  it('says whose each person is to the district, not to their own unit', async () => {
    serve(DHO);
    renderEpisode();
    expect(await cellOf(RECORDED.fullName, 'ชื่อและที่อยู่')).toHaveTextContent('รพ.สต.สมมติเอ');
    cleanup();

    serve(UNIT);
    renderEpisode();
    const name = await cellOf(RECORDED.fullName, 'ชื่อและที่อยู่');
    expect(name).not.toHaveTextContent('รพ.สต.สมมติเอ');
    // Nothing about them waits for review, and nothing says it does.
    expect(name).not.toHaveTextContent('ทบทวน');
  });

  it('says the day of a follow-up made on another day', async () => {
    const followUp = followedUp('followed_up', {
      channel: 'home_visit',
      recorded: {
        effectiveAt: '2026-12-15T03:12:00.000Z',
        enteredAt: '2026-12-15T03:20:00.000Z',
        by: null,
        organization: { kind: 'district_health_office' },
      },
    });
    serve(UNIT, () => listing({ people: [{ ...RECORDED, followUp }] }));
    renderEpisode();

    const last = await cellOf(RECORDED.fullName, 'ติดตามล่าสุด');
    expect(last).toHaveTextContent(/เยี่ยมบ้าน ติดต่อได้ 15\s*ธ\.ค\. 10:12 สสอ\.สมมติ/);
  });
});

describe('who is on the list', () => {
  it('keeps those with no recorded address in a group of their own, counted apart (story 38)', async () => {
    serve(UNIT, () => listing({ people: [RECORDED, BARE], total: 1, withoutResidence: 1 }));
    renderEpisode();

    const group = within(await people()).getByRole('rowheader', {
      name: /ไม่ได้บันทึกที่อยู่หลัก 1 คน/,
    });
    const rows = within(await people()).getAllByRole('row');
    const at = (text: string) => rows.findIndex((row) => row.textContent.includes(text));
    expect(at(RECORDED.fullName)).toBeLessThan(rows.indexOf(group.closest('tr')!));
    expect(rows.indexOf(group.closest('tr')!)).toBeLessThan(at(BARE.fullName));
    expect(screen.getByText('1 คนในพื้นที่')).toBeVisible();
  });

  it('says to the district that nobody monitored lives there, and that area protection still applies', async () => {
    serve(DHO, () => listing({ people: [], total: 0, progress: [] }));
    renderEpisode();

    expect(await screen.findByText('ไม่มีคนที่อยู่ในการติดตามรายบุคคลในพื้นที่นี้')).toBeVisible();
    expect(screen.getByText(/มาตรการป้องกันระดับพื้นที่ยังใช้อยู่/)).toBeVisible();
    expect(screen.queryByRole('table', { name: 'รายชื่อคนที่ติดตาม' })).not.toBeInTheDocument();
  });

  it('tells a unit only of its own people', async () => {
    serve(UNIT, () => listing({ people: [], total: 0, progress: [] }));
    renderEpisode();

    expect(await screen.findByText('หน่วยของคุณไม่มีคนที่อยู่ในการติดตามรายบุคคลในพื้นที่นี้')).toBeVisible();
    expect(screen.getByText(/มาตรการป้องกันระดับพื้นที่ยังใช้อยู่/)).toBeVisible();
  });

  it('says so too when the only ones who may live there have no recorded address', async () => {
    serve(DHO, () =>
      listing({
        people: [BARE],
        total: 0,
        withoutResidence: 1,
        progress: [{ unit: UNASSIGNED, inArea: counts(0, 0, 0, 0), withoutResidence: 1 }],
      }),
    );
    renderEpisode();

    expect(await screen.findByText('ยังไม่พบคนที่บันทึกว่าอยู่ในพื้นที่นี้และอยู่ในการติดตามรายบุคคล')).toBeVisible();
    expect(screen.getByText(/มาตรการป้องกันระดับพื้นที่ยังใช้อยู่/)).toBeVisible();
    expect(await rowOf(BARE.fullName)).toBeVisible();
  });

  it('says the whole area has nobody, whichever unit is chosen', async () => {
    serve(DHO, () => listing({ people: [], total: 0, progress: [] }));
    renderEpisode('?unit=SU-SYN-01');

    expect(await screen.findByText('ไม่มีคนที่อยู่ในการติดตามรายบุคคลในพื้นที่นี้')).toBeVisible();
    expect(screen.queryByText('ไม่มีคนของหน่วยที่เลือกในรายชื่อนี้')).not.toBeInTheDocument();
  });

  it('never asks for another unit on behalf of a unit', async () => {
    const asked = serve(UNIT);
    renderEpisode('?unit=SU-SYN-09');

    await people();
    expect(asked).toEqual(['?page=1&sort=place']);
  });

  it.each(['proposed', 'dismissed', 'closed'])('is not read for a %s episode', async (status) => {
    const asked = serve(DHO, undefined, { ...CONFIRMED, status });
    renderEpisode();

    expect(await screen.findByRole('heading', { level: 1, name: CONFIRMED.name })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'รายชื่อติดตามรายบุคคล' })).not.toBeInTheDocument();
    expect(asked).toEqual([]);
  });

  it('keeps the episode on the page when the list cannot be read, and reads it again when asked', async () => {
    let up = false;
    serve(UNIT, () => (up ? listing() : refusal('INTERNAL_SERVER_ERROR', 500)));
    renderEpisode();

    expect(await screen.findByText('โหลดรายชื่อติดตามไม่สำเร็จ')).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: CONFIRMED.name })).toBeVisible();
    up = true;
    await userEvent.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    expect(await rowOf(RECORDED.fullName)).toBeVisible();
  });

  it('keeps a list that could not be read again, and says when it was read', async () => {
    let up = true;
    serve(UNIT, () => (up ? listing() : refusal('INTERNAL_SERVER_ERROR', 500)));
    renderEpisode();
    await people();

    up = false;
    await userEvent.click(screen.getByRole('button', { name: 'โหลดใหม่' }));

    expect(await screen.findByText(/รายชื่อนี้อ่านเมื่อ .* อาจมีคนหรือข้อมูลเปลี่ยนไปแล้ว/)).toBeVisible();
    expect(await rowOf(RECORDED.fullName)).toBeVisible();
  });

  it('takes the list away once reading it is refused', async () => {
    let allowed = true;
    serve(UNIT, () => (allowed ? listing() : refusal('FORBIDDEN', 403)));
    renderEpisode();
    await people();

    allowed = false;
    await userEvent.click(screen.getByRole('button', { name: 'โหลดใหม่' }));

    expect(await screen.findByText('บัญชีนี้ไม่มีสิทธิ์ดูรายชื่อติดตาม')).toBeVisible();
    expect(screen.queryByText(RECORDED.fullName)).not.toBeInTheDocument();
  });

  it('says why there is none, once the episode was closed', async () => {
    serve(UNIT, () => refusal('EPISODE_NOT_OPEN', 409));
    renderEpisode();

    expect(await screen.findByText('เหตุการณ์นี้ไม่ได้เปิดอยู่แล้ว จึงไม่มีรายชื่อให้ติดตาม')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'ลองใหม่' })).not.toBeInTheDocument();
  });
});

describe("the health officer's guidance (story 36)", () => {
  it('is shown in its own words, and said to be made up where it is', async () => {
    const text = 'ข้อความแนะนำสมมติ';
    serve(UNIT, () => listing({ guidance: { version: 'g-1', synthetic: true, text } }));
    renderEpisode();

    const guidance = await screen.findByRole('region', { name: 'คำแนะนำการติดตาม' });
    expect(guidance).toHaveTextContent(text);
    expect(guidance).toHaveTextContent('คำแนะนำสมมติ ใช้กับข้อมูลจำลองเท่านั้น');
  });

  it("is not said to be made up where it is the health officer's own", async () => {
    const text = 'ข้อความแนะนำ';
    serve(UNIT, () => listing({ guidance: { version: 'g-1', synthetic: false, text } }));
    renderEpisode();

    const guidance = await screen.findByRole('region', { name: 'คำแนะนำการติดตาม' });
    expect(guidance).toHaveTextContent(text);
    expect(guidance).not.toHaveTextContent('สมมติ');
  });

  it('leaves no room for it while none is approved', async () => {
    serve(UNIT);
    renderEpisode();

    await people();
    expect(screen.queryByRole('region', { name: 'คำแนะนำการติดตาม' })).not.toBeInTheDocument();
  });
});

describe('progress (stories 29 and 30)', () => {
  const progress = [
    { unit: UNIT_A, inArea: counts(4, 1, 2, 0), withoutResidence: 1 },
    { unit: UNASSIGNED, inArea: counts(3, 0, 0, 0), withoutResidence: 0 },
  ];
  const figuresOf = (row: HTMLElement) =>
    within(row)
      .getAllByRole('cell')
      .map(({ textContent }) => textContent);

  it('is told the district unit by unit, not yet followed up first, those Unassigned marked', async () => {
    serve(DHO, () => listing({ progress }));
    renderEpisode();

    const table = await screen.findByRole('table', { name: 'ความคืบหน้ารายหน่วย' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map(({ textContent }) => textContent),
    ).toEqual(['หน่วย', 'ยังไม่ได้ติดตาม', 'ส่งต่อแล้ว รอผล', 'ติดตามแล้ว', 'ติดต่อไม่ได้', 'รวม']);
    const unit = within(table).getByRole('row', { name: /รพ\.สต\.สมมติเอ/ });
    expect(figuresOf(unit)).toEqual(['4', '1', '2', '0', '7']);
    expect(unit).toHaveTextContent('ไม่ได้บันทึกที่อยู่หลักอีก 1 คน');
    const unassigned = within(table).getByRole('row', { name: /ไม่มีหน่วยรับผิดชอบ/ });
    expect(figuresOf(unassigned)).toEqual(['3', '0', '0', '0', '3']);
  });

  it('adds up the whole reach, not yet followed up first and on its own', async () => {
    serve(DHO, () => listing({ progress }));
    renderEpisode();

    const sums = await screen.findByRole('list', { name: 'ความคืบหน้ารวม' });
    expect(
      within(sums)
        .getAllByRole('listitem')
        .map(({ textContent }) => textContent),
    ).toEqual([
      'ยังไม่ได้ติดตาม 7 คน',
      'ส่งต่อแล้ว รอผล 1 คน',
      'ติดตามแล้ว 2 คน',
      'ติดต่อไม่ได้ 0 คน',
      'รวม 10 คน',
    ]);
  });

  it('is only its own to a unit, with no table of units and no filter', async () => {
    serve(UNIT, () => listing({ progress: [progress[0]] }));
    renderEpisode();

    const sums = await screen.findByRole('list', { name: 'ความคืบหน้ารวม' });
    expect(sums).toHaveTextContent('ยังไม่ได้ติดตาม 4 คน');
    expect(screen.queryByRole('table', { name: 'ความคืบหน้ารายหน่วย' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'หน่วย' })).not.toBeInTheDocument();
  });

  it('keeps to one unit when asked, from the first page (story 32)', async () => {
    const asked = serve(DHO, () => listing({ progress }));
    renderEpisode('?page=2');

    const filter = await screen.findByRole('combobox', { name: 'หน่วย' });
    expect(
      within(filter)
        .getAllByRole('option')
        .map(({ textContent }) => textContent),
    ).toEqual(['ทุกหน่วย', 'รพ.สต.สมมติเอ', 'ไม่มีหน่วยรับผิดชอบ']);
    await userEvent.selectOptions(filter, 'ไม่มีหน่วยรับผิดชอบ');

    await waitFor(() => expect(address()).toBe('/pm25/episodes/ep-1?unit=unassigned'));
    expect(asked.at(-1)).toContain('unit=unassigned');
    expect(asked.at(-1)).toContain('page=1');
  });

  it('offers the district no filter while one unit has everyone', async () => {
    serve(DHO);
    renderEpisode();
    await people();
    expect(screen.queryByRole('combobox', { name: 'หน่วย' })).not.toBeInTheDocument();
  });

  it('never says nobody lives there while the list of every unit is still being read', async () => {
    let arrive: (response: Response) => void = () => undefined;
    serve(DHO, (asked) =>
      asked.has('unit')
        ? listing({ people: [], total: 0, progress })
        : new Promise<Response>((resolve) => (arrive = resolve)),
    );
    renderEpisode('?unit=SU-SYN-09');

    await userEvent.click(await screen.findByRole('button', { name: 'ดูทุกหน่วย' }));

    expect(screen.queryByText(/ไม่มีคน/)).not.toBeInTheDocument();
    arrive(Response.json(listing({ progress })));
    expect(await rowOf(RECORDED.fullName)).toBeVisible();
  });

  it('never says nobody lives there when only the chosen unit has nobody', async () => {
    serve(DHO, (asked) =>
      asked.has('unit') ? listing({ people: [], total: 0, progress }) : listing({ progress }),
    );
    renderEpisode('?unit=SU-SYN-09');

    expect(await screen.findByText('ไม่มีคนของหน่วยที่เลือกในรายชื่อนี้')).toBeVisible();
    expect(screen.queryByText(/ไม่มีคนที่อยู่ในการติดตามรายบุคคล/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'ดูทุกหน่วย' }));
    expect(await rowOf(RECORDED.fullName)).toBeVisible();
    expect(address()).toBe('/pm25/episodes/ep-1');
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'รายชื่อติดตามรายบุคคล' })).toHaveFocus(),
    );
  });
});

describe('the order of the list', () => {
  it('is by place and said to be no order of urgency, until sorted by last follow-up', async () => {
    const asked = serve(UNIT);
    renderEpisode();

    expect(await screen.findByText(/เรียงตามตำบล หมู่บ้าน และชื่อ ไม่ใช่ลำดับความเร่งด่วน/)).toBeVisible();
    const column = () => screen.getByRole('columnheader', { name: /ติดตามล่าสุด/ });
    expect(column()).not.toHaveAttribute('aria-sort');

    await userEvent.click(within(column()).getByRole('button'));
    await waitFor(() => expect(column()).toHaveAttribute('aria-sort', 'ascending'));
    expect(asked.at(-1)).toContain('sort=longest_ago');
    expect(address()).toBe('/pm25/episodes/ep-1?sort=longest_ago');
    expect(await screen.findByText(/คนที่ยังไม่ได้ติดตามก่อน .* ไม่ใช่ลำดับความเร่งด่วน/)).toBeVisible();

    await userEvent.click(within(column()).getByRole('button'));
    await waitFor(() => expect(column()).toHaveAttribute('aria-sort', 'descending'));
    expect(asked.at(-1)).toContain('sort=latest');

    await userEvent.click(screen.getByRole('button', { name: 'เรียงตามที่อยู่' }));
    await waitFor(() => expect(address()).toBe('/pm25/episodes/ep-1'));
    // The button goes with the order it undid, so the keyboard goes on from the list's heading.
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'รายชื่อติดตามรายบุคคล' })).toHaveFocus(),
    );
  });

  it('is the ordinary one when the address asks for one there is not', async () => {
    const asked = serve(DHO);
    renderEpisode('?sort=urgent&unit=x%20y');

    await people();
    expect(asked).toEqual(['?page=1&sort=place']);
  });

  it('turns pages, counting those with no recorded address among them', async () => {
    const asked = serve(UNIT, (query) =>
      listing({ page: Number(query.get('page')), total: 60, withoutResidence: 2 }),
    );
    renderEpisode();

    expect(await screen.findByText('แสดง 1–1 จาก 62 คน')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'หน้าถัดไป' }));
    await waitFor(() => expect(asked.at(-1)).toContain('page=2'));
    expect(address()).toBe('/pm25/episodes/ep-1?page=2');
    await waitFor(async () => expect(await people()).toHaveFocus());
  });

  it('leads back from a page that has nobody left on it', async () => {
    serve(UNIT, (query) =>
      query.get('page') === '1' ? listing() : listing({ page: 4, people: [] }),
    );
    renderEpisode('?page=4');

    await userEvent.click(await screen.findByRole('button', { name: 'ไปหน้าแรกของรายชื่อ' }));
    expect(await rowOf(RECORDED.fullName)).toBeVisible();
  });
});
