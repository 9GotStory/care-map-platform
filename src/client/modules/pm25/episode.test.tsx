import {
  focusManager,
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';

/**
 * A PM2.5 Episode's own page (#43; Spec #3 stories 14–23), with the API faked at the fetch
 * boundary, for presentation rules only. Synthetic Data only (ADR-0018).
 */

const EPISODE = '/api/modules/pm25/episodes/ep-1';

const me = (role: string) => ({
  user: { userId: 'u-episode', displayName: 'สมชาย ทดสอบ' },
  roles: [role === 'service_unit_staff' ? { role, serviceUnitId: 'SU-SYN-01' } : { role }],
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['registry', 'pm25'],
});
const DHO = me('district_health_office_staff');
const UNIT = me('service_unit_staff');

const ONE = { code: '990101', name: 'สมมติหนึ่ง' };
const TWO = { code: '990102', name: 'สมมติสอง' };
const THREE = { code: '990103', name: null };

const PROPOSED = {
  episodeId: 'ep-1',
  status: 'proposed',
  name: null,
  area: 'ต.สมมติหนึ่ง, ต.สมมติสอง',
  subdistrictCodes: ['990101', '990102'],
  // 10:05 in Thailand.
  proposedAt: '2026-12-15T03:05:00.000Z',
  decidedAt: null,
  decidedBy: null,
  dismissalReason: null,
  triggers: [
    {
      averagingPeriod: '1h',
      value: 41.26,
      dataTime: '2026-12-15T03:00:00.000Z',
      nature: 'satellite_derived',
      subdistrict: ONE,
      source: { id: 'mock', name: 'ข้อมูลจำลอง (ไม่ใช่ข้อมูลจริง)' },
    },
    {
      averagingPeriod: '1h',
      value: 35,
      dataTime: '2026-12-15T03:00:00.000Z',
      nature: 'satellite_derived',
      subdistrict: TWO,
      source: { id: 'mock', name: 'ข้อมูลจำลอง (ไม่ใช่ข้อมูลจริง)' },
    },
  ],
  rules: {
    version: 'episode-rules-synthetic-1',
    synthetic: true,
    startStatement: 'ค่าเฉลี่ย 1 ชั่วโมงล่าสุดถึง 33.3 มคก./ลบ.ม.',
    endStatement: 'ยังไม่ประเมิน',
  },
  decision: { subdistricts: [ONE, TWO, THREE] },
  areaHistory: [],
  adjustment: null,
};
const CONFIRMED = {
  ...PROPOSED,
  status: 'confirmed',
  name: 'ฝุ่นสมมติ ธันวาคม',
  decidedAt: '2026-12-15T04:30:00.000Z',
  decidedBy: 'สมหญิง ทดสอบ',
  decision: null,
};
const DISMISSED = {
  ...PROPOSED,
  status: 'dismissed',
  decidedAt: '2026-12-15T04:30:00.000Z',
  decidedBy: 'สมหญิง ทดสอบ',
  dismissalReason: 'เผาไร่ช่วงสั้น ๆ',
  decision: null,
};

interface Call {
  method: string;
  path: string;
  body: unknown;
}

/** Fakes the API: the episode as `read` gives it, and `decide` for whatever is posted to it. */
function serve(
  session: unknown,
  read: () => unknown,
  decide: (call: Call) => Response | Promise<Response> = () => refusal('NOT_FOUND', 404),
) {
  const posted: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(new URL(String(input), 'https://caremap.test'), init);
    const path = new URL(request.url).pathname;
    if (path === '/api/me') return Response.json(session);
    if (path === '/api/open-events') return Response.json({ entries: [], incomplete: false });
    if (request.method === 'POST') {
      const call = { method: 'POST', path, body: await request.json() };
      posted.push(call);
      return await decide(call);
    }
    if (path === EPISODE) {
      const answer = read();
      return answer instanceof Response ? answer : Response.json(answer);
    }
    return refusal('NOT_FOUND', 404);
  });
  return posted;
}

const refusal = (code: string, status: number) =>
  Response.json({ error: { code, message: 'x' } }, { status });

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

afterEach(() => {
  focusManager.setFocused(undefined);
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
});

describe('A PM2.5 Episode', () => {
  it('names a confirmed episode, its area, and who confirmed it when', async () => {
    serve(UNIT, () => CONFIRMED);
    renderEpisode();

    expect(await screen.findByRole('heading', { name: 'ฝุ่นสมมติ ธันวาคม', level: 1 })).toBeVisible();
    const page = screen.getByRole('main');
    expect(within(page).getByText('ยืนยันแล้ว')).toBeVisible();
    expect(page).toHaveTextContent('ต.สมมติหนึ่ง, ต.สมมติสอง');
    expect(page).toHaveTextContent(/ยืนยันเมื่อ\s*15\s*ธ\.ค\.\s*2569 11:30 น\. โดย สมหญิง ทดสอบ/);
    expect(within(page).queryByRole('button', { name: /ยืนยัน/ })).not.toBeInTheDocument();
  });

  it('shows the readings that led to the proposal, each with its period, time and source', async () => {
    serve(DHO, () => PROPOSED);
    renderEpisode();

    expect(
      await screen.findByRole('heading', { name: 'ข้อเสนอเหตุการณ์ฝุ่น PM2.5', level: 1 }),
    ).toBeVisible();
    expect(screen.getByText('รอยืนยัน')).toBeVisible();
    const row = screen.getByRole('row', { name: /ต\.สมมติหนึ่ง/ });
    expect(row).toHaveTextContent(/41\.3 มคก\.\/ลบ\.ม\./);
    expect(row).toHaveTextContent('เฉลี่ย 1 ชั่วโมง');
    expect(row).toHaveTextContent(/15\s*ธ\.ค\.\s*2569 10:00 น\./);
    expect(row).toHaveTextContent('ข้อมูลจำลอง (ไม่ใช่ข้อมูลจริง)');
    expect(row).toHaveTextContent('ประมาณจากข้อมูลดาวเทียม');
    expect(screen.getByRole('main')).toHaveTextContent(
      'ค่าเฉลี่ย 1 ชั่วโมงล่าสุดถึง 33.3 มคก./ลบ.ม. (เกณฑ์สมมติ ใช้กับข้อมูลจำลองเท่านั้น)',
    );
  });

  it('keeps why a proposal was dismissed', async () => {
    serve(DHO, () => DISMISSED);
    renderEpisode();

    expect(await screen.findByText('ไม่ยืนยัน')).toBeVisible();
    expect(screen.getByRole('main')).toHaveTextContent(
      /ไม่ยืนยันเมื่อ\s*15\s*ธ\.ค\.\s*2569 11:30 น\. โดย สมหญิง ทดสอบ/,
    );
    expect(screen.getByText('เผาไร่ช่วงสั้น ๆ')).toBeVisible();
  });

  it('says a subdistrict has no name recorded, in place of passing its code for one', async () => {
    const [trigger] = PROPOSED.triggers;
    serve(UNIT, () => ({ ...CONFIRMED, triggers: [{ ...trigger, subdistrict: THREE }] }));
    renderEpisode();

    expect(await screen.findByRole('row', { name: /990103/ })).toHaveTextContent(
      '990103 ยังไม่บันทึกชื่อตำบล',
    );
  });

  it('says an episode is not found, the same whether it is hidden or never was', async () => {
    serve(UNIT, () => refusal('EPISODE_NOT_FOUND', 404));
    renderEpisode();

    expect(await screen.findByText('ไม่พบเหตุการณ์ฝุ่น PM2.5 นี้')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'ลองใหม่' })).not.toBeInTheDocument();
  });
});

describe('Deciding a proposed PM2.5 Episode', () => {
  const nameField = () => screen.findByRole('textbox', { name: 'ชื่อเหตุการณ์' });
  const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

  it('offers no decision to a reader the server gives none', async () => {
    serve(DHO, () => ({ ...PROPOSED, decision: null }));
    renderEpisode();

    expect(await screen.findByText('รอยืนยัน')).toBeVisible();
    expect(within(screen.getByRole('main')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('confirms with a name and the subdistricts ticked, the proposed ones ticked already', async () => {
    let standing: unknown = PROPOSED;
    const posted = serve(
      DHO,
      () => standing,
      () => {
        standing = CONFIRMED;
        return Response.json({ episodeId: 'ep-1', status: 'confirmed' });
      },
    );
    renderEpisode();

    await userEvent.type(await nameField(), ' ฝุ่นสมมติ ธันวาคม ');
    expect(screen.getByRole('checkbox', { name: 'ต.สมมติหนึ่ง' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'ต.สมมติสอง' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /990103/ })).not.toBeChecked();
    await userEvent.click(screen.getByRole('checkbox', { name: 'ต.สมมติสอง' }));
    await userEvent.click(screen.getByRole('checkbox', { name: /990103/ }));
    await press('ยืนยันเหตุการณ์');

    const notice = await screen.findByText('ยืนยันเหตุการณ์ “ฝุ่นสมมติ ธันวาคม” แล้ว');
    await waitFor(() => expect(notice).toHaveFocus());
    expect(posted).toEqual([
      {
        method: 'POST',
        path: `${EPISODE}/confirm`,
        body: { name: 'ฝุ่นสมมติ ธันวาคม', subdistrictCodes: ['990101', '990103'] },
      },
    ]);
    expect(screen.getByText('ยืนยันแล้ว')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'ยืนยันเหตุการณ์' })).not.toBeInTheDocument();
  });

  it('sends nothing without a name or a subdistrict, and says which is missing', async () => {
    const posted = serve(DHO, () => PROPOSED);
    renderEpisode();

    await nameField();
    await userEvent.click(screen.getByRole('checkbox', { name: 'ต.สมมติหนึ่ง' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'ต.สมมติสอง' }));
    await press('ยืนยันเหตุการณ์');

    const summary = await screen.findByRole('alert');
    await waitFor(() => expect(summary).toHaveFocus());
    expect(summary).toHaveTextContent('ชื่อเหตุการณ์: ยังไม่ได้กรอก');
    expect(summary).toHaveTextContent('พื้นที่: ยังไม่ได้เลือก');
    expect(posted).toEqual([]);
  });

  it('dismisses with a reason, and keeps the proposal on the page as dismissed', async () => {
    let standing: unknown = PROPOSED;
    const posted = serve(
      DHO,
      () => standing,
      () => {
        standing = DISMISSED;
        return Response.json({ episodeId: 'ep-1', status: 'dismissed' });
      },
    );
    renderEpisode();

    await nameField();
    await press('ไม่ยืนยัน…');
    const reason = screen.getByRole('textbox', { name: 'เหตุผล' });
    expect(reason).toHaveFocus();
    await press('บันทึกว่าไม่ยืนยัน');
    expect(reason).toHaveAccessibleDescription('ระบุเหตุผลที่ไม่ยืนยัน');
    expect(reason).toHaveFocus();
    expect(posted).toEqual([]);

    await userEvent.type(reason, 'เผาไร่ช่วงสั้น ๆ');
    await press('บันทึกว่าไม่ยืนยัน');

    const notice = await screen.findByText('บันทึกว่าไม่ยืนยันข้อเสนอนี้แล้ว');
    await waitFor(() => expect(notice).toHaveFocus());
    expect(posted).toEqual([
      { method: 'POST', path: `${EPISODE}/dismiss`, body: { reason: 'เผาไร่ช่วงสั้น ๆ' } },
    ]);
    expect(screen.getByText('ไม่ยืนยัน')).toBeVisible();
  });

  it('turns between confirming and dismissing without losing what was entered', async () => {
    serve(DHO, () => PROPOSED);
    renderEpisode();

    await userEvent.type(await nameField(), 'ฝุ่นสมมติ');
    await press('ไม่ยืนยัน…');
    await userEvent.type(screen.getByRole('textbox', { name: 'เหตุผล' }), 'ค่าลดลงแล้ว');
    await press('กลับไปยืนยัน');

    expect(await nameField()).toHaveValue('ฝุ่นสมมติ');
    await waitFor(() => expect(screen.getByRole('button', { name: 'ไม่ยืนยัน…' })).toHaveFocus());
    await press('ไม่ยืนยัน…');
    expect(screen.getByRole('textbox', { name: 'เหตุผล' })).toHaveValue('ค่าลดลงแล้ว');
  });

  it('says so when the proposal was already decided, and shows how it now stands', async () => {
    let standing: unknown = PROPOSED;
    serve(
      DHO,
      () => standing,
      () => {
        standing = DISMISSED;
        return refusal('EPISODE_ALREADY_DECIDED', 409);
      },
    );
    renderEpisode();

    await userEvent.type(await nameField(), 'ฝุ่นสมมติ');
    await press('ยืนยันเหตุการณ์');

    const notice = await screen.findByRole('group', { name: 'ข้อเสนอนี้ตัดสินไปก่อนแล้ว' });
    expect(notice).toHaveTextContent('สิ่งที่คุณกรอกไว้ไม่ได้บันทึก หน้านี้แสดงผลล่าสุดแล้ว');
    await waitFor(() => expect(notice).toHaveFocus());
    expect(screen.getByText('ไม่ยืนยัน')).toBeVisible();
    expect(screen.getByRole('main')).toHaveTextContent('โดย สมหญิง ทดสอบ');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('says so when someone decided while the form was open, and nothing was pressed', async () => {
    let standing: unknown = PROPOSED;
    serve(DHO, () => standing);
    renderEpisode();

    await userEvent.type(await nameField(), 'ฝุ่นสมมติ');
    standing = DISMISSED;
    // Back to the window, where the episode is read again.
    act(() => focusManager.setFocused(false));
    act(() => focusManager.setFocused(true));

    const notice = await screen.findByRole('group', { name: 'ข้อเสนอนี้ตัดสินไปก่อนแล้ว' });
    expect(notice).toHaveTextContent('สิ่งที่คุณกรอกไว้ไม่ได้บันทึก');
    await waitFor(() => expect(notice).toHaveFocus());
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('never offers to save again once decided, even when the result cannot be read', async () => {
    let decided = false;
    serve(
      DHO,
      () => (decided ? refusal('INTERNAL_SERVER_ERROR', 500) : PROPOSED),
      () => {
        decided = true;
        return refusal('EPISODE_ALREADY_DECIDED', 409);
      },
    );
    renderEpisode();

    await userEvent.type(await nameField(), 'ฝุ่นสมมติ');
    await press('ยืนยันเหตุการณ์');

    const notice = await screen.findByRole('group', { name: 'ข้อเสนอนี้ตัดสินไปก่อนแล้ว' });
    expect(notice).toHaveTextContent('ยังอ่านผลล่าสุดไม่ได้');
    expect(screen.queryByRole('button', { name: 'ยืนยันเหตุการณ์' })).not.toBeInTheDocument();
  });

  it('says at once that an offline decision got no answer, and that trying again is safe', async () => {
    serve(
      DHO,
      () => PROPOSED,
      () => {
        throw new TypeError('offline');
      },
    );
    renderEpisode();

    await userEvent.type(await nameField(), 'ฝุ่นสมมติ');
    act(() => onlineManager.setOnline(false));
    await press('ยืนยันเหตุการณ์');

    const failure = await screen.findByRole('group', { name: 'ยังไม่แน่ใจว่าบันทึกแล้ว' });
    expect(failure).toHaveTextContent('ถ้าบันทึกไปแล้ว ระบบจะไม่บันทึกซ้ำ');
    expect(await nameField()).toHaveValue('ฝุ่นสมมติ');
  });

  it('keeps what was entered when nothing was saved', async () => {
    serve(
      DHO,
      () => PROPOSED,
      () => refusal('AUDIT_UNAVAILABLE', 503),
    );
    renderEpisode();

    await userEvent.type(await nameField(), 'ฝุ่นสมมติ');
    await press('ยืนยันเหตุการณ์');

    const failure = await screen.findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(failure).toHaveTextContent('ระบบบันทึกการตรวจสอบไม่พร้อม');
    expect(await nameField()).toHaveValue('ฝุ่นสมมติ');
  });

  it('reads the episode again when a decision got no answer, and shows what became of it', async () => {
    let standing: unknown = PROPOSED;
    serve(
      DHO,
      () => standing,
      () => {
        standing = CONFIRMED;
        throw new TypeError('network');
      },
    );
    renderEpisode();

    await userEvent.type(await nameField(), 'ฝุ่นสมมติ ธันวาคม');
    await press('ยืนยันเหตุการณ์');

    const notice = await screen.findByRole('group', { name: 'ไม่ได้รับคำตอบตอนบันทึก' });
    expect(notice).toHaveTextContent('ข้อเสนอนี้ตัดสินแล้ว หน้านี้แสดงผลล่าสุดแล้ว');
    expect(screen.getByText('ยืนยันแล้ว')).toBeVisible();
  });
});
