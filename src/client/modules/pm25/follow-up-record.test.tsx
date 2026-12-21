import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';

/**
 * Recording a follow-up from an episode's follow-up list (#47; Spec #3 stories 40 and 44–55),
 * with the API faked at the fetch boundary, for presentation rules only. Synthetic Data only
 * (ADR-0018).
 */

const EPISODE = '/api/modules/pm25/episodes/ep-1';
const LIST = `${EPISODE}/people`;
const RECORD = `${EPISODE}/follow-ups`;
const OPTIONS = '/api/modules/pm25/follow-up-options';

const UNIT = {
  user: { userId: 'u-follow-up', displayName: 'สมชาย ทดสอบ' },
  roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['registry', 'pm25'],
};

const CONFIRMED = {
  episodeId: 'ep-1',
  status: 'confirmed',
  name: 'ฝุ่นสมมติ ธันวาคม',
  area: 'ต.สมมติหนึ่ง',
  subdistrictCodes: ['990101'],
  proposedAt: '2026-12-15T03:05:00.000Z',
  decidedAt: '2026-12-15T04:30:00.000Z',
  decidedBy: 'สมหญิง ทดสอบ',
  dismissalReason: null,
  triggers: [],
  rules: {
    version: 'episode-rules-synthetic-1',
    synthetic: true,
    startStatement: 'ค่าเฉลี่ย 1 ชั่วโมงล่าสุดถึง 33.3 มคก./ลบ.ม.',
    endStatement: 'ยังไม่ประเมิน',
  },
  decision: null,
};

const UNIT_A = { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.สมมติเอ' };
const FULL_NAME = 'นางบัวเรียน สมมุติ';

const PERSON = {
  handle: 'h-person',
  fullName: FULL_NAME,
  age: { years: 82, basis: 'date' },
  residence: {
    village: { code: '99010101', villageNumber: 1, name: 'บ้านสมมติเหนือ' },
    subdistrictName: 'สมมติหนึ่ง',
  },
  responsibleUnit: UNIT_A,
  medicalDeviceDependency: { state: 'recorded', devices: ['oxygen_concentrator'] },
  contactNumbers: ['0810000145'],
  caregiver: { state: 'not_recorded' },
  followUp: { state: 'not_followed_up', last: null },
  dataQualityReviews: [],
};

const counts = (notFollowedUp: number, pending: number, followed: number, unreachable: number) => ({
  not_followed_up: notFollowedUp,
  referral_pending: pending,
  followed_up: followed,
  unreachable,
});

const listing = (over: object = {}) => ({
  episode: { episodeId: 'ep-1', name: CONFIRMED.name, area: CONFIRMED.area },
  guidance: null,
  people: [PERSON],
  page: 1,
  pageSize: 50,
  total: 1,
  withoutResidence: 0,
  progress: [{ unit: UNIT_A, inArea: counts(1, 0, 0, 0), withoutResidence: 0 }],
  loadedAt: '2026-12-16T05:00:00.000Z',
  ...over,
});

const OFFERED = {
  lists: { version: 'follow-up-lists-synthetic-1', synthetic: true },
  advice: [
    { code: 'stay_indoors', label: 'อยู่ในอาคาร ปิดประตูหน้าต่าง' },
    { code: 'wear_mask', label: 'สวมหน้ากากเมื่อออกนอกอาคาร' },
  ],
  measures: [{ code: 'masks', label: 'แจกหน้ากาก' }],
  referralOutcomes: [{ code: 'attended', label: 'ได้รับบริการแล้ว' }],
  destinations: [
    { serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.สมมติเอ' },
    { serviceUnitId: 'SU-SYN-H', name: 'รพ.สมมติ' },
  ],
  screening: null,
};

/** The stamp the server answers with: the follow-up just saved, made at 12:40 Thai time. */
const standing = (state: string, result: string, channel = 'phone') => ({
  followUp: {
    state,
    last: {
      result,
      channel,
      recorded: {
        effectiveAt: '2026-12-16T05:40:00.000Z',
        enteredAt: '2026-12-16T05:40:00.000Z',
        by: 'สมชาย ทดสอบ',
        organization: { kind: 'unit', name: 'รพ.สต.สมมติเอ' },
      },
    },
  },
});

const refusal = (code: string, status: number) =>
  Response.json({ error: { code, message: 'x' } }, { status });

/** Fakes the API, and keeps every follow-up sent to be recorded. */
function serve({
  options = OFFERED,
  record = (): unknown => standing('unreachable', 'unreachable'),
}: { options?: unknown; record?: (body: Record<string, unknown>) => unknown } = {}) {
  const sent: Record<string, unknown>[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = input instanceof Request ? input : undefined;
    const url = new URL(request?.url ?? String(input), 'https://caremap.test');
    const method = request?.method ?? init?.method ?? 'GET';
    const read = async () =>
      JSON.parse(request ? await request.text() : String(init?.body)) as Record<string, unknown>;
    const answer = async () => {
      if (url.pathname === '/api/me') return UNIT;
      if (url.pathname === '/api/open-events') return { entries: [], incomplete: false };
      if (url.pathname === EPISODE) return CONFIRMED;
      if (url.pathname === LIST) return listing();
      if (url.pathname === OPTIONS) return options;
      if (url.pathname === RECORD && method === 'POST') {
        const body = await read();
        sent.push(body);
        return record(body);
      }
      return refusal('NOT_FOUND', 404);
    };
    const body = await answer();
    return body instanceof Response ? body : Response.json(body, { status: 201 });
  });
  return sent;
}

function renderEpisode() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/pm25/episodes/ep-1']}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const stampOf = (name = FULL_NAME) =>
  screen.findByRole('button', { name: new RegExp(`^บันทึกการติดตามของ${name}`) });
const panel = () => screen.findByRole('dialog', { name: 'บันทึกการติดตาม' });

beforeEach(() => {
  // The test DOM has no layout to scroll.
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('recording a follow-up from the list (Spec #3 stories 44 and 45)', () => {
  it('records an unreachable attempt in three taps, and the stamp and the counts follow it', async () => {
    const sent = serve();
    const user = userEvent.setup();
    renderEpisode();

    const stamp = await stampOf();
    expect(stamp).toHaveAccessibleName(`บันทึกการติดตามของ${FULL_NAME} (ตอนนี้: ยังไม่ได้ติดตาม)`);
    await user.click(stamp);
    const sheet = await panel();
    expect(within(sheet).getByText(`${FULL_NAME} · ม.1 บ้านสมมติเหนือ`)).toBeVisible();
    expect(within(sheet).getByText('ข้อมูลสมมติ')).toBeVisible();
    await user.click(within(sheet).getByRole('radio', { name: 'โทรศัพท์' }));
    await user.click(within(sheet).getByRole('radio', { name: 'ติดต่อไม่ได้' }));
    // An attempt that reached nobody gave nobody advice.
    expect(within(sheet).queryByRole('group', { name: /คำแนะนำ/ })).toBeNull();
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toEqual([
      {
        record: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
        person: 'h-person',
        channel: 'phone',
        result: 'unreachable',
      },
    ]);
    const after = await stampOf();
    expect(after).toHaveAccessibleName(`บันทึกการติดตามของ${FULL_NAME} (ตอนนี้: ติดต่อไม่ได้)`);
    expect(after).toHaveFocus();
    expect(screen.getByText('บันทึกแล้ว: ติดต่อไม่ได้')).toBeVisible();
    const sums = screen.getByRole('list', { name: 'ความคืบหน้ารวม' });
    expect(
      within(sums)
        .getAllByRole('listitem')
        .map(({ textContent }) => textContent),
    ).toEqual([
      'ยังไม่ได้ติดตาม 0 คน',
      'ส่งต่อแล้ว รอผล 0 คน',
      'ติดตามแล้ว 0 คน',
      'ติดต่อไม่ได้ 1 คน',
      'รวม 1 คน',
    ]);
  });
});
