import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { ALIVE, OFFICE, RECORDED, renderAt, serve, UNIT_STAFF } from '@/test/person-screens';

/** What the person page leads with (#112), with the API faked at the fetch boundary. Synthetic Data only. */

const BED_BOUND = {
  ...ALIVE,
  adl: {
    state: 'assessed',
    level: 'bed_bound',
    provisional: true,
    criteriaVersion: 'adl-provisional-1',
    totalScore: 3,
    carriedOutOn: '2026-12-12',
  },
};

/** The head of the person page, once the Person is read. */
const head = async () =>
  (await screen.findByRole('heading', { level: 1, name: ALIVE.fullName })).closest('header')!;

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('the Dependency Level at the head of the person page (#112)', () => {
  it('stands with its score, the day it was assessed and that the criteria are provisional', async () => {
    serve(UNIT_STAFF, () => BED_BOUND);
    renderAt('/person#handle-one');

    expect(await head()).toHaveTextContent(
      'ระดับภาวะพึ่งพิง: ติดเตียง คะแนน ADL 3/20 · เกณฑ์ชั่วคราว · ประเมินเมื่อ 12 ธ.ค. 2569',
    );
  });

  it.each([
    [{ state: 'not_assessed' }, 'ยังไม่ได้ประเมิน'],
    [{ state: 'unknown' }, 'ไม่ทราบผลประเมิน'],
  ])('says %j in the data-quality language, never as a level or a score', async (adl, said) => {
    serve(UNIT_STAFF, () => ({ ...ALIVE, adl }));
    renderAt('/person#handle-one');

    const header = await head();
    expect(within(header).getByText(said)).toHaveClass('text-dq', 'border-dq');
    expect(header).toHaveTextContent(`ระดับภาวะพึ่งพิง: ${said}`);
    expect(header).not.toHaveTextContent(/คะแนน|ติดเตียง|ติดบ้าน|ติดสังคม/);
  });

  it('is not what leads the page of a Deceased Person, whose assessment stays in the health section', async () => {
    serve(OFFICE, () => ({ ...BED_BOUND, vitalStatus: 'deceased' }));
    renderAt('/person#handle-one');

    expect(await head()).not.toHaveTextContent('ระดับภาวะพึ่งพิง');
    expect(screen.getByRole('region', { name: 'สุขภาพ' })).toHaveTextContent('ติดเตียง');
  });
});

describe('the health section below it (#112)', () => {
  it('holds the assessment the level rests on, with its stamp, and says the level no second time', async () => {
    serve(UNIT_STAFF, () => ({ ...BED_BOUND, recorded: { ...ALIVE.recorded, health: RECORDED } }));
    renderAt('/person#handle-one');

    const health = await screen.findByRole('region', { name: 'สุขภาพ' });
    expect(health).toHaveTextContent(
      'การประเมิน ADL: คะแนน 3/20 · ประเมินเมื่อ 12 ธ.ค. 2569 · บันทึก 16 ธ.ค. 2569 โดย สมศรี ทดสอบ',
    );
    expect(health).not.toHaveTextContent('ติดเตียง');
  });

  // Characterization: since #20 and #180 a stamp stands on the line of the fact it dates.
  it('gives a device not recorded no stamp, on its own line or after it', async () => {
    serve(UNIT_STAFF, () => ({ ...BED_BOUND, recorded: { ...ALIVE.recorded, health: RECORDED } }));
    renderAt('/person#handle-one');

    const health = await screen.findByRole('region', { name: 'สุขภาพ' });
    expect(within(health).getByText('ยังไม่บันทึก: อุปกรณ์การแพทย์').closest('p')).not.toHaveTextContent(
      'โดย',
    );
    const [, afterTheGap] = health.textContent!.split('อุปกรณ์การแพทย์ยังไม่บันทึก');
    expect(afterTheGap).toBeDefined();
    expect(afterTheGap).not.toMatch(/โดย|บันทึกเมื่อ|บันทึก \d/);
  });
});

/** Renders the App at the browser's own address, whose fragment holds the Person's handle. */
function renderInBrowserAt(path: string) {
  window.history.replaceState(null, '', path);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>,
  );
}

describe('what is still to complete (#112)', () => {
  it.each([
    ['date_of_birth', 'วันเกิด', 'ตัวตน'],
    ['national_id', 'เลขประจำตัวประชาชน', 'ตัวตน'],
    ['dwelling_location', 'พิกัดที่อยู่', 'ที่อยู่อาศัย'],
    ['caregiver', 'ผู้ดูแล', 'เครือข่ายผู้ดูแล'],
    ['adl', 'การประเมิน ADL', 'สุขภาพ'],
    ['medical_device_dependency', 'อุปกรณ์การแพทย์', 'สุขภาพ'],
    ['responsible_unit', 'หน่วยบริการหลักที่รับผิดชอบ', 'หน่วยรับผิดชอบ'],
  ])(
    'leads from %s to its section, the handle left in the address',
    async (item, name, section) => {
      serve(UNIT_STAFF, () => ({ ...ALIVE, toComplete: [item] }));
      renderInBrowserAt('/person#handle-one');

      const toComplete = within(await screen.findByRole('region', { name: 'ยังต้องเพิ่ม' }));
      await userEvent.click(toComplete.getByRole('link', { name }));

      expect(screen.getByRole('heading', { level: 2, name: section })).toHaveFocus();
      expect(window.location.pathname + window.location.hash).toBe('/person#handle-one');
    },
  );

  it('brings the section to the top, since a tap draws no focus ring to find it by', async () => {
    // jsdom has no scrolling.
    const scrolled = vi.fn<(this: Element, options?: unknown) => void>();
    Element.prototype.scrollIntoView = scrolled;
    serve(UNIT_STAFF, () => ({ ...ALIVE, toComplete: ['caregiver'] }));
    renderInBrowserAt('/person#handle-one');

    const toComplete = within(await screen.findByRole('region', { name: 'ยังต้องเพิ่ม' }));
    await userEvent.click(toComplete.getByRole('link', { name: 'ผู้ดูแล' }));

    expect(scrolled.mock.contexts).toEqual([
      screen.getByRole('heading', { level: 2, name: 'เครือข่ายผู้ดูแล' }),
    ]);
    expect(scrolled).toHaveBeenCalledWith({ block: 'start' });
  });
});
