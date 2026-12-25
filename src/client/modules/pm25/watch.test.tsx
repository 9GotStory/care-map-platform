import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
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

const NO_CRITERIA = {
  enrollment: null,
  episode_rules: null,
  level_bands: null,
  warning_sign_screening: null,
  follow_up_guidance: null,
  hazard_risk_assessment: null,
};
const RULES = {
  version: 'episode-rules-synthetic-1',
  synthetic: true,
  startStatement: 'ค่าเฉลี่ย 1 ชั่วโมงล่าสุดถึง 33.3 มคก./ลบ.ม.',
};

const VIEW = {
  approvedCriteria: NO_CRITERIA,
  episodeRules: null,
  episode: null,
  lastRetrieval: {
    at: '2026-12-15T07:02:00.000Z',
    withoutValue: [{ code: '990103', reason: 'missing_from_response' }],
  },
  subdistricts: [
    {
      code: '990101',
      meetsStartRule: null,
      name: 'ตำบลสมมติหนึ่ง',
      readings: [reading('1h', 24.74), reading('24h', 23)],
    },
    {
      code: '990102',
      meetsStartRule: null,
      name: 'ตำบลสมมติสอง',
      readings: [reading('1h', 31.2, 'stale'), { averagingPeriod: '24h', state: 'unavailable' }],
    },
    {
      code: '990103',
      meetsStartRule: null,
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
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(await rowOf(/ตำบลสมมติหนึ่ง/)).toHaveTextContent(/ปัจจุบัน ·/);
  });

  it.each([
    ['MODULE_NOT_ACTIVATED', 'โมดูลฝุ่น PM2.5 ยังไม่ได้เปิดใช้'],
    // A deploy changed the Module's Processing Declaration while the page was open (ADR-0040).
    ['MODULE_AWAITING_REAPPROVAL', 'โมดูลฝุ่น PM2.5 รออนุมัติคำประกาศฉบับใหม่ จึงยังใช้งานไม่ได้'],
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

  it('leads from each subdistrict to its readings over time', async () => {
    serve(me('service_unit_staff'), () => Response.json(VIEW));
    renderWatch();
    const link = within(await rowOf(/ตำบลสมมติหนึ่ง/)).getByRole('link', {
      name: 'ดูย้อนหลัง ตำบลสมมติหนึ่ง',
    });
    expect(link).toHaveAttribute('href', '/pm25/subdistricts/990101');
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

describe('PM2.5 Episodes on the watch view', () => {
  const withRules = (over: object = {}) => ({
    ...VIEW,
    approvedCriteria: { ...NO_CRITERIA, episode_rules: RULES.version },
    episodeRules: RULES,
    ...over,
  });

  it('says the system proposes no episode while no episode rules are approved', async () => {
    serve(me('district_health_office_staff'), () => Response.json(VIEW));
    renderWatch();

    expect(
      await screen.findByText('ยังไม่มีเกณฑ์เริ่มเหตุการณ์ที่อนุมัติ ระบบจึงไม่เสนอเหตุการณ์ฝุ่น PM2.5'),
    ).toBeVisible();
  });

  it('states the rule in force and that it is made up, and says nothing of proposing none', async () => {
    serve(me('district_health_office_staff'), () => Response.json(withRules()));
    renderWatch();

    expect(
      await screen.findByText(
        /เกณฑ์เริ่มเหตุการณ์: ค่าเฉลี่ย 1 ชั่วโมงล่าสุดถึง 33\.3 มคก\.\/ลบ\.ม\. \(เกณฑ์สมมติ/,
      ),
    ).toBeVisible();
    expect(screen.queryByText(/ระบบจึงไม่เสนอ/)).not.toBeInTheDocument();
    expect(screen.getByText('ยังไม่มีเกณฑ์')).toBeVisible();
  });

  it('says nothing of the rule to a reader the server does not tell it', async () => {
    serve(me('service_unit_staff'), () =>
      Response.json(withRules({ episodeRules: { ...RULES, startStatement: null } })),
    );
    renderWatch();

    await rowOf(/ตำบลสมมติหนึ่ง/);
    expect(screen.queryByText(/เกณฑ์เริ่มเหตุการณ์/)).not.toBeInTheDocument();
    expect(screen.queryByText(/ระบบจึงไม่เสนอ/)).not.toBeInTheDocument();
  });

  it.each([
    ['proposed', null, 'ข้อเสนอเหตุการณ์ฝุ่น PM2.5', 'รอยืนยัน'],
    ['confirmed', 'ฝุ่นสมมติ ธันวาคม', 'ฝุ่นสมมติ ธันวาคม', 'ยืนยันแล้ว'],
  ])('links to the %s episode, with its area and status', async (status, name, shown, word) => {
    serve(me('district_health_office_staff'), () =>
      Response.json(
        withRules({
          episode: {
            episodeId: 'ep-1',
            status,
            name,
            area: 'ต.สมมติหนึ่ง',
            subdistrictCodes: ['990101'],
          },
        }),
      ),
    );
    renderWatch();

    const link = await screen.findByRole('link', { name: shown });
    expect(link).toHaveAttribute('href', '/pm25/episodes/ep-1');
    expect(screen.getByText(word)).toBeVisible();
    expect(screen.getByText('ต.สมมติหนึ่ง')).toBeVisible();
  });

  it('marks in words only the subdistricts that meet the start rule', async () => {
    const [one, two, three] = VIEW.subdistricts;
    serve(me('district_health_office_staff'), () =>
      Response.json(
        withRules({
          subdistricts: [
            { ...one, meetsStartRule: true },
            { ...two, meetsStartRule: false },
            { ...three, meetsStartRule: false },
          ],
        }),
      ),
    );
    renderWatch();

    expect(await rowOf(/ตำบลสมมติหนึ่ง/)).toHaveTextContent('ค่าถึงเกณฑ์เริ่มเหตุการณ์');
    expect(screen.getAllByText('ค่าถึงเกณฑ์เริ่มเหตุการณ์')).toHaveLength(1);
  });
});
