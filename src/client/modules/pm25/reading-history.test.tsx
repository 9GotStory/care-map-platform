import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';

/**
 * A subdistrict's readings over time (#42; Spec #3 story 8), with the API faked at the fetch
 * boundary, for presentation rules only. Synthetic Data only (ADR-0018).
 */

const me = {
  user: { userId: 'u-history', displayName: 'สมชาย ทดสอบ' },
  roles: [{ role: 'district_health_office_staff' }],
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['registry', 'pm25'],
};

const MOCK = { id: 'mock', name: 'ข้อมูลจำลอง (ไม่ใช่ข้อมูลจริง)' };
const nature = 'satellite_derived';
const reading = (dataTime: string, value: number) => ({
  kind: 'reading',
  dataTime: `2026-12-15T${dataTime}:00.000Z`,
  value,
  nature,
});

const HISTORY = {
  subdistrict: { code: '990101', name: 'สมมติหนึ่ง' },
  span: '7d',
  from: '2026-12-15T00:00:00.000Z',
  to: '2026-12-15T07:30:00.000Z',
  source: MOCK,
  approvedCriteria: { level_bands: null },
  history: [
    {
      averagingPeriod: '1h',
      latest: {
        state: 'current',
        value: 24.74,
        dataTime: '2026-12-15T07:00:00.000Z',
        source: MOCK,
        nature,
      },
      entries: [
        reading('00:00', 0),
        reading('01:00', 18.2),
        // 09:00 to 12:00 in Thailand.
        { kind: 'gap', from: '2026-12-15T02:00:00.000Z', to: '2026-12-15T05:00:00.000Z' },
        reading('05:00', 31.6),
        reading('06:00', 28),
        reading('07:00', 24.74),
      ],
    },
    {
      averagingPeriod: '24h',
      latest: { state: 'unavailable' },
      entries: [{ kind: 'gap', from: '2026-12-15T00:00:00.000Z', to: '2026-12-15T07:00:00.000Z' }],
    },
  ],
};

/** Fakes the API; the history answers with each response in turn, then the last again. */
function serve(...answers: (() => Response | Promise<Response>)[]) {
  const asked: string[] = [];
  let reads = 0;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, 'https://caremap.test');
    if (url.pathname === '/api/me') return Response.json(me);
    if (url.pathname === '/api/open-events') {
      return Response.json({ entries: [], incomplete: false });
    }
    if (url.pathname === '/api/modules/pm25/watch/990101/history') {
      asked.push(url.search);
      const answer = answers[Math.min(reads, answers.length - 1)];
      reads += 1;
      if (answer) return answer();
    }
    return Response.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 });
  });
  return asked;
}

function renderHistory(address = '/pm25/subdistricts/990101') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[address]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return queryClient;
}

const period = (name: string) => screen.findByRole('region', { name });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('The reading history of a subdistrict', () => {
  it('shows each averaging period on its own, with its latest reading, under one source', async () => {
    serve(() => Response.json(HISTORY));
    renderHistory();

    expect(
      await screen.findByRole('heading', { name: 'ค่าฝุ่นย้อนหลัง ต.สมมติหนึ่ง', level: 1 }),
    ).toBeVisible();
    expect(document.title).toBe('ค่าฝุ่นย้อนหลัง ต.สมมติหนึ่ง · Care Map');
    expect(screen.getByText(/ข้อมูลจำลอง \(ไม่ใช่ข้อมูลจริง\)/)).toHaveTextContent('ประมาณจากข้อมูลดาวเทียม');
    expect(screen.getByText(/ไม่ได้บอกว่าอากาศดีหรือไม่ดี/)).toBeVisible();

    const oneHour = await period('เฉลี่ย 1 ชั่วโมง');
    expect(oneHour).toHaveTextContent(
      /ค่าล่าสุด 24\.7 มคก\.\/ลบ\.ม\. · ปัจจุบัน · 15\s*ธ\.ค\.\s*2569 14:00\s*น\./,
    );
    const day = await period('เฉลี่ย 24 ชั่วโมง');
    expect(day).toHaveTextContent('ไม่มีข้อมูล');
    expect(day).toHaveTextContent('ยังไม่เคยได้ค่าที่ใช้ได้');
    expect(day).not.toHaveTextContent(/มคก/);
  });

  it('draws a line that breaks where no data arrived, and counts what is missing', async () => {
    serve(() => Response.json(HISTORY));
    renderHistory();

    const oneHour = await period('เฉลี่ย 1 ชั่วโมง');
    const chart = within(oneHour).getByRole('img', { name: /^กราฟค่าเฉลี่ย 1 ชั่วโมง/ });
    expect(chart).toHaveAccessibleName(/ต่ำสุด 0\.0 สูงสุด 31\.6 มคก\.\/ลบ\.ม\./);
    // One stroke before the gap and one after it: nothing is drawn across.
    expect(chart.querySelector('path')?.getAttribute('d')?.match(/M/g)).toHaveLength(2);
    expect(within(oneHour).getByText('ไม่มีข้อมูล 1 ช่วง รวม 3 ชั่วโมง')).toBeVisible();
  });

  it('draws nothing for an averaging period that never had a value, and says so once', async () => {
    serve(() => Response.json(HISTORY));
    renderHistory();

    const day = await period('เฉลี่ย 24 ชั่วโมง');
    expect(within(day).queryByRole('img')).not.toBeInTheDocument();
    expect(within(day).getByText('ไม่มีข้อมูล')).toBeVisible();
    // Another span would show no more, so nothing is said of this one.
    expect(day).not.toHaveTextContent('ช่วงที่เลือก');
    expect(day).not.toHaveTextContent(/0\.0/);
  });

  it('says so when no value is missing', async () => {
    const [oneHour, day] = HISTORY.history;
    const entries = oneHour!.entries.filter(({ kind }) => kind === 'reading');
    serve(() => Response.json({ ...HISTORY, history: [{ ...oneHour, entries }, day] }));
    renderHistory();
    expect(within(await period('เฉลี่ย 1 ชั่วโมง')).getByText('ไม่มีช่วงที่ขาดข้อมูล')).toBeVisible();
  });

  it('lists every value and gap in a table, the latest first, a nought among them', async () => {
    serve(() => Response.json(HISTORY));
    renderHistory();
    const oneHour = await period('เฉลี่ย 1 ชั่วโมง');
    expect(within(oneHour).queryByRole('table')).not.toBeInTheDocument();

    await userEvent.click(within(oneHour).getByRole('button', { name: 'ดูเป็นตาราง เฉลี่ย 1 ชั่วโมง' }));

    const rows = within(within(oneHour).getByRole('table')).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(6);
    expect(rows[0]).toHaveTextContent(/15\s*ธ\.ค\.\s*2569 14:00\s*น\.\s*24\.7/);
    expect(rows[3]).toHaveTextContent(
      /15\s*ธ\.ค\.\s*2569 09:00\s*น\. – 12:00\s*น\.\s*ไม่มีข้อมูล 3 ชั่วโมง/,
    );
    expect(rows[5]).toHaveTextContent(/07:00\s*น\.\s*0\.0/);
  });

  it('keeps the readout of a finger once it is lifted, and not that of a mouse gone by', async () => {
    serve(() => Response.json(HISTORY));
    renderHistory();
    const oneHour = await period('เฉลี่ย 1 ชั่วโมง');
    const chart = within(oneHour).getByRole('img');
    vi.spyOn(chart, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 750, 160));

    fireEvent.pointerDown(chart, { clientX: 520, pointerType: 'touch' });
    fireEvent.pointerLeave(chart, { pointerType: 'touch' });
    expect(within(oneHour).getByTestId('readout')).toHaveTextContent('31.6');

    fireEvent.pointerMove(chart, { clientX: 520, pointerType: 'mouse' });
    fireEvent.pointerLeave(chart, { pointerType: 'mouse' });
    expect(within(oneHour).queryByTestId('readout')).not.toBeInTheDocument();
  });

  it('reads out the value or the gap under the pointer', async () => {
    serve(() => Response.json(HISTORY));
    renderHistory();
    const oneHour = await period('เฉลี่ย 1 ชั่วโมง');
    const chart = within(oneHour).getByRole('img');
    // 750px for the seven and a half hours shown: 100px an hour from 07:00 in Thailand.
    vi.spyOn(chart, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 750, 160));

    fireEvent.pointerMove(chart, { clientX: 520 });
    expect(within(oneHour).getByTestId('readout')).toHaveTextContent(/31\.6 มคก.*12:00/);
    fireEvent.pointerMove(chart, { clientX: 350 });
    expect(within(oneHour).getByTestId('readout')).toHaveTextContent(
      /ไม่มีข้อมูล.*09:00\s*น\. – 12:00/,
    );
    fireEvent.pointerLeave(chart);
    expect(within(oneHour).queryByTestId('readout')).not.toBeInTheDocument();
  });
});

// BEH-045: after an outage longer than the span, the latest reading is not among the entries.
describe('A latest reading from before the span', () => {
  it('is shown as Stale with its time, its source and its nature', async () => {
    const gap = { kind: 'gap', from: HISTORY.from, to: '2026-12-15T07:00:00.000Z' };
    const latest = {
      state: 'stale',
      value: 22.5,
      dataTime: '2026-12-13T07:00:00.000Z',
      source: MOCK,
      nature,
    };
    serve(() =>
      Response.json({
        ...HISTORY,
        history: [
          { averagingPeriod: '1h', latest, entries: [gap] },
          { averagingPeriod: '24h', latest: { state: 'unavailable' }, entries: [gap] },
        ],
      }),
    );
    renderHistory();

    const oneHour = await period('เฉลี่ย 1 ชั่วโมง');

    expect(oneHour).toHaveTextContent('22.5');
    expect(within(oneHour).getByText('ข้อมูลไม่เป็นปัจจุบัน')).toBeVisible();
    expect(within(oneHour).getByText('ไม่มีข้อมูลตลอดช่วงที่เลือก')).toBeVisible();
    expect(oneHour).toHaveTextContent(/ข้อมูลเมื่อ 13\s*ธ\.ค\.\s*2569 14:00/);
    expect(screen.getByText(/^แหล่ง:/)).toHaveTextContent(
      'แหล่ง: ข้อมูลจำลอง (ไม่ใช่ข้อมูลจริง) · ประมาณจากข้อมูลดาวเทียม',
    );
  });
});

describe('How far back the reading history goes', () => {
  it('still names the subdistrict while another span is read, with no chart of the old one', async () => {
    let answer: (response: Response) => void = () => undefined;
    const waiting = new Promise<Response>((resolve) => {
      answer = resolve;
    });
    serve(
      () => Response.json(HISTORY),
      () => waiting,
    );
    renderHistory();
    await period('เฉลี่ย 1 ชั่วโมง');

    await userEvent.click(screen.getByRole('button', { name: '30 วัน' }));

    expect(screen.getByRole('heading', { name: 'ค่าฝุ่นย้อนหลัง ต.สมมติหนึ่ง', level: 1 })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'เฉลี่ย 1 ชั่วโมง' })).not.toBeInTheDocument();
    answer(Response.json({ ...HISTORY, span: '30d' }));
    expect(await period('เฉลี่ย 1 ชั่วโมง')).toBeVisible();
  });

  it('is seven days at first, and what is chosen after that, kept in the address', async () => {
    const asked = serve(() => Response.json(HISTORY));
    renderHistory();
    await period('เฉลี่ย 1 ชั่วโมง');
    const choice = screen.getByRole('group', { name: 'ย้อนหลัง' });
    expect(within(choice).getByRole('button', { name: '7 วัน' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await userEvent.click(within(choice).getByRole('button', { name: '30 วัน' }));

    await period('เฉลี่ย 1 ชั่วโมง');
    expect(asked).toEqual(['?span=7d', '?span=30d']);
    expect(within(choice).getByRole('button', { name: '30 วัน' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it.each([
    ['24h', '?span=24h'],
    ['anything', '?span=7d'],
  ])('is read from the address: %s', async (span, query) => {
    const asked = serve(() => Response.json(HISTORY));
    renderHistory(`/pm25/subdistricts/990101?span=${span}`);
    await period('เฉลี่ย 1 ชั่วโมง');
    expect(asked).toEqual([query]);
  });
});

// Characterization: the page is read as the watch view is, by the same shared parts.
describe('When the reading history cannot be read', () => {
  it.each([
    [404, 'SUBDISTRICT_NOT_FOUND', 'ไม่พบตำบลนี้ในพื้นที่ของระบบ'],
    [403, 'MODULE_NOT_ACTIVATED', 'โมดูลฝุ่น PM2.5 ยังไม่ได้เปิดใช้'],
  ])('says why: %s %s', async (status, code, notice) => {
    serve(() => Response.json({ error: { code, message: 'x' } }, { status }));
    renderHistory();
    expect(await screen.findByText(notice)).toBeVisible();
    expect(screen.queryByRole('region', { name: 'เฉลี่ย 1 ชั่วโมง' })).not.toBeInTheDocument();
  });

  it('calls no reading current once reading again has failed', async () => {
    serve(
      () => Response.json(HISTORY),
      () =>
        Response.json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'x' } }, { status: 500 }),
    );
    const queryClient = renderHistory();
    await period('เฉลี่ย 1 ชั่วโมง');

    await queryClient.refetchQueries({ queryKey: ['pm25'] });

    expect(await screen.findByRole('alert')).toHaveTextContent('อ่านข้อมูลใหม่ไม่สำเร็จ');
    const oneHour = await period('เฉลี่ย 1 ชั่วโมง');
    expect(oneHour).toHaveTextContent('24.7');
    expect(oneHour).not.toHaveTextContent('ปัจจุบัน');
  });
});
