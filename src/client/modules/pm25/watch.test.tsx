import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';

/**
 * The PM2.5 watch view (#41; Spec #3 stories 1–7), with the API faked at the fetch
 * boundary, for presentation rules only. Synthetic Data only (ADR-0018).
 */

const me = (role: string, activatedModules = ['registry', 'pm25']) => ({
  user: { userId: 'u-watch', displayName: 'สมชาย ทดสอบ' },
  roles: [role === 'service_unit_staff' ? { role, serviceUnitId: 'SU-SYN-01' } : { role }],
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules,
});

const MOCK = { id: 'mock', name: 'ข้อมูลจำลอง (ไม่ใช่ข้อมูลจริง)' };
const reading = (averagingPeriod: string, value: number, state = 'current') => ({
  averagingPeriod,
  state,
  value,
  // 14:00 in Thailand.
  dataTime: '2026-12-15T07:00:00.000Z',
  source: MOCK,
  nature: 'satellite_derived',
});

const VIEW = {
  criteria: 'not_approved',
  lastRetrieval: {
    at: '2026-12-15T07:02:00.000Z',
    withoutValue: [{ code: '990103', reason: 'missing_from_response' }],
  },
  subdistricts: [
    {
      code: '990101',
      name: 'ตำบลสมมติหนึ่ง',
      readings: [reading('1h', 24.74), reading('24h', 23)],
    },
    {
      code: '990102',
      name: 'ตำบลสมมติสอง',
      readings: [reading('1h', 31.2, 'stale'), { averagingPeriod: '24h', state: 'unavailable' }],
    },
    {
      code: '990103',
      name: null,
      readings: [
        { averagingPeriod: '1h', state: 'unavailable' },
        { averagingPeriod: '24h', state: 'unavailable' },
      ],
    },
  ],
};

/** Fakes the API; the watch view answers with each response in turn, then the last again. */
function serve(session: unknown, ...views: (() => Response)[]) {
  const asked: string[] = [];
  let reads = 0;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, 'https://caremap.test');
    asked.push(url.origin);
    if (url.pathname === '/api/me') return Response.json(session);
    if (url.pathname === '/api/open-events') {
      return Response.json({ entries: [], incomplete: false });
    }
    if (url.pathname === '/api/modules/pm25/watch') {
      const view = views[Math.min(reads, views.length - 1)];
      reads += 1;
      if (view) return view();
    }
    return Response.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 });
  });
  return asked;
}

function renderWatch() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/pm25']}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return queryClient;
}

const rowOf = async (name: RegExp) => await screen.findByRole('row', { name });

afterEach(() => {
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
});

describe('The PM2.5 watch view', () => {
  it('shows each reading with its figure, source, nature, averaging period and time', async () => {
    serve(me('service_unit_staff'), () => Response.json(VIEW));
    renderWatch();

    expect(await screen.findByRole('heading', { name: 'ฝุ่น PM2.5', level: 1 })).toBeVisible();
    const row = await rowOf(/ตำบลสมมติหนึ่ง/);
    const [oneHour, twentyFourHours, source] = within(row).getAllByRole('cell');
    expect(oneHour).toHaveTextContent(/เฉลี่ย 1 ชั่วโมง/);
    expect(oneHour).toHaveTextContent(/24\.7 มคก\.\/ลบ\.ม\./);
    expect(oneHour).toHaveTextContent(/ปัจจุบัน · 15\s*ธ\.ค\.\s*2569 14:00 น\./);
    expect(twentyFourHours).toHaveTextContent(/เฉลี่ย 24 ชั่วโมง/);
    expect(twentyFourHours).toHaveTextContent(/23\.0 มคก\.\/ลบ\.ม\./);
    expect(source).toHaveTextContent('ข้อมูลจำลอง (ไม่ใช่ข้อมูลจริง)');
    expect(source).toHaveTextContent('ประมาณจากข้อมูลดาวเทียม');
  });

  it('shows a Stale reading as not current, with its time', async () => {
    serve(me('district_health_office_staff'), () => Response.json(VIEW));
    renderWatch();

    const [oneHour] = within(await rowOf(/ตำบลสมมติสอง/)).getAllByRole('cell');
    expect(oneHour).toHaveTextContent('31.2');
    expect(oneHour).toHaveTextContent('ข้อมูลไม่เป็นปัจจุบัน');
    expect(oneHour).toHaveTextContent(/ข้อมูลเมื่อ 15\s*ธ\.ค\.\s*2569 14:00 น\./);
    expect(oneHour).not.toHaveTextContent(/ปัจจุบัน ·/);
  });

  it('shows Unavailable in words, with no figure and nothing that reads as good air', async () => {
    serve(me('district_health_office_staff'), () => Response.json(VIEW));
    renderWatch();

    const [oneHour, twentyFourHours, source] = within(await rowOf(/990103/)).getAllByRole('cell');
    for (const cell of [oneHour, twentyFourHours]) {
      expect(cell).toHaveTextContent('ไม่มีข้อมูล');
      expect(cell).toHaveTextContent('ยังไม่เคยได้ค่าที่ใช้ได้');
      expect(cell).not.toHaveTextContent(/มคก/);
    }
    expect(source).toHaveTextContent('ยังไม่มีข้อมูลจากแหล่งใด');
    expect(document.body).not.toHaveTextContent(/อากาศดี(?!หรือไม่ดี)|คุณภาพดี|ปลอดภัย/);
  });

  it('names a subdistrict the registry has no name for by its code, and says the name is missing', async () => {
    serve(me('district_health_office_staff'), () => Response.json(VIEW));
    renderWatch();
    expect(await rowOf(/990103.*ยังไม่บันทึกชื่อตำบล/)).toBeVisible();
  });

  it('says no criteria are approved, so that a figure is not read as good or bad', async () => {
    serve(me('district_health_office_staff'), () => Response.json(VIEW));
    renderWatch();
    expect(await screen.findByText('ยังไม่มีเกณฑ์')).toBeVisible();
    expect(screen.getByText(/ไม่ได้บอกว่าอากาศดีหรือไม่ดี/)).toBeVisible();
  });

  it('says when readings were last retrieved, and how many subdistricts got no value', async () => {
    serve(me('district_health_office_staff'), () => Response.json(VIEW));
    renderWatch();
    expect(await screen.findByText(/ดึงข้อมูลรอบล่าสุด 15\s*ธ\.ค\.\s*2569 14:02 น\./)).toBeVisible();
    expect(screen.getByText('รอบนี้ไม่ได้ข้อมูล 1 จาก 3 ตำบล')).toBeVisible();
  });

  it('says so when nothing was ever retrieved', async () => {
    serve(me('district_health_office_staff'), () =>
      Response.json({ ...VIEW, lastRetrieval: null }),
    );
    renderWatch();
    expect(await screen.findByText('ยังไม่เคยดึงข้อมูล')).toBeVisible();
  });

  it('keeps what was read when reading again fails, and says it may no longer be current', async () => {
    const failure = () =>
      Response.json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'x' } }, { status: 500 });
    serve(
      me('district_health_office_staff'),
      () => Response.json(VIEW),
      failure,
      () => Response.json(VIEW),
    );
    const queryClient = renderWatch();
    await rowOf(/ตำบลสมมติหนึ่ง/);

    await queryClient.refetchQueries({ queryKey: ['pm25'] });

    const notice = await screen.findByRole('alert');
    expect(notice).toHaveTextContent(/อ่านข้อมูลใหม่ไม่สำเร็จ/);
    // A reading may have grown Stale since, so none is still called current.
    const row = await rowOf(/ตำบลสมมติหนึ่ง/);
    expect(row).toHaveTextContent('24.7');
    expect(row).toHaveTextContent(/ข้อมูลเมื่อ 15/);
    expect(row).not.toHaveTextContent(/ปัจจุบัน/);
    await userEvent.click(within(notice).getByRole('button', { name: 'ลองใหม่' }));
    await vi.waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(await rowOf(/ตำบลสมมติหนึ่ง/)).toHaveTextContent(/ปัจจุบัน ·/);
  });

  it.each([
    ['MODULE_NOT_ACTIVATED', 'โมดูลฝุ่น PM2.5 ยังไม่ได้เปิดใช้'],
    ['FORBIDDEN', 'บัญชีนี้ไม่มีสิทธิ์ดูค่าฝุ่น PM2.5'],
  ])('takes the readings away once reading again is refused as %s', async (code, notice) => {
    const refusal = () => Response.json({ error: { code, message: 'x' } }, { status: 403 });
    serve(me('district_health_office_staff'), () => Response.json(VIEW), refusal);
    const queryClient = renderWatch();
    await rowOf(/ตำบลสมมติหนึ่ง/);

    await queryClient.refetchQueries({ queryKey: ['pm25'] });

    expect(await screen.findByText(notice)).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ลองใหม่' })).not.toBeInTheDocument();
  });

  it('says so when reading again while offline, in place of waiting with an old state on screen', async () => {
    const offline = () => {
      throw new TypeError('Failed to fetch');
    };
    serve(me('district_health_office_staff'), () => Response.json(VIEW), offline);
    const queryClient = renderWatch();
    await rowOf(/ตำบลสมมติหนึ่ง/);

    onlineManager.setOnline(false);
    void queryClient.refetchQueries({ queryKey: ['pm25'] });

    expect(await screen.findByRole('alert')).toHaveTextContent(/อ่านข้อมูลใหม่ไม่สำเร็จ/);
    expect(await rowOf(/ตำบลสมมติหนึ่ง/)).not.toHaveTextContent(/ปัจจุบัน/);
  });

  it('asks nothing of any outside address (story 12)', async () => {
    const asked = serve(me('district_health_office_staff'), () => Response.json(VIEW));
    renderWatch();
    await rowOf(/ตำบลสมมติหนึ่ง/);
    expect(new Set(asked)).toEqual(new Set(['https://caremap.test']));
    for (const link of screen.queryAllByRole('link')) {
      expect(link.getAttribute('href')).toMatch(/^\//);
    }
  });
});

describe('The PM2.5 section', () => {
  it.each(['service_unit_staff', 'district_health_office_staff'])(
    'is in the menu of %s',
    async (role) => {
      serve(me(role), () => Response.json(VIEW));
      renderWatch();
      expect(await screen.findByRole('link', { name: 'ฝุ่น PM2.5' })).toHaveAttribute(
        'href',
        '/pm25',
      );
    },
  );

  it.each([
    ['a System Administrator', me('system_administrator')],
    ['anyone while the Module is not Activated', me('service_unit_staff', ['registry'])],
  ])('is not offered to %s', async (_label, session) => {
    serve(session, () => Response.json(VIEW));
    renderWatch();
    await screen.findByRole('navigation', { name: 'เมนู' });
    expect(screen.queryByRole('link', { name: 'ฝุ่น PM2.5' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'ฝุ่น PM2.5' })).not.toBeInTheDocument();
  });
});
