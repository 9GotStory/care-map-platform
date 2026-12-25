import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';

/**
 * PM2.5's tile on the district overview (#42; Spec #3 story 9), with the API faked at the
 * fetch boundary, for presentation rules only. Synthetic Data only (ADR-0018).
 */

const me = (role: string, activatedModules = ['registry', 'pm25']) => ({
  user: { userId: 'u-status', displayName: 'สมชาย ทดสอบ' },
  roles: [role === 'service_unit_staff' ? { role, serviceUnitId: 'SU-SYN-01' } : { role }],
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules,
});
const DHO = me('district_health_office_staff');

const reading = (averagingPeriod: string, state: string) =>
  state === 'unavailable'
    ? { averagingPeriod, state }
    : {
        averagingPeriod,
        state,
        value: 24.7,
        // 14:00 in Thailand.
        dataTime: '2026-12-15T07:00:00.000Z',
        source: { id: 'mock', name: 'ข้อมูลจำลอง (ไม่ใช่ข้อมูลจริง)' },
        nature: 'satellite_derived',
      };
const subdistrict = (code: string, name: string | null, oneHour: string, day: string) => ({
  code,
  name,
  meetsStartRule: null,
  readings: [reading('1h', oneHour), reading('24h', day)],
});

const VIEW = {
  approvedCriteria: { level_bands: null, episode_rules: null },
  episodeRules: null,
  episode: null,
  lastRetrieval: null,
  subdistricts: [
    subdistrict('990101', 'สมมติหนึ่ง', 'current', 'current'),
    subdistrict('990102', 'สมมติสอง', 'stale', 'stale'),
    subdistrict('990103', 'สมมติสาม', 'unavailable', 'unavailable'),
    subdistrict('990104', 'สมมติสี่', 'current', 'unavailable'),
    subdistrict('990105', null, 'current', 'current'),
  ],
};

const failed = (status: number, code: string) => () =>
  Response.json({ error: { code, message: 'x' } }, { status });

/** Fakes the API; the watch view answers with each response in turn, then the last again. */
function renderHome(session: unknown, ...views: (() => Response)[]) {
  let reads = 0;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const { pathname } = new URL(href, 'https://caremap.test');
    if (pathname === '/api/me') return Response.json(session);
    if (pathname === '/api/open-events') return Response.json({ entries: [], incomplete: false });
    if (pathname === '/api/modules/pm25/watch') {
      const view = views[Math.min(reads, views.length - 1)];
      reads += 1;
      if (view) return view();
    }
    return failed(404, 'NOT_FOUND')();
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return queryClient;
}

const tile = () => screen.findByRole('region', { name: 'สถานะค่าฝุ่นรายตำบล' });
const itemsOf = async () => {
  const region = await tile();
  await within(region).findAllByRole('listitem');
  return within(region).getAllByRole('listitem');
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("PM2.5's tile on the district overview", () => {
  it("shows each subdistrict's state in the order of the watch view, and opens it", async () => {
    renderHome(DHO, () => Response.json(VIEW));

    const [current, stale, unavailable, mixed, unnamed] = await itemsOf();

    expect(current).toHaveTextContent(/^สมมติหนึ่ง\s*ปัจจุบัน$/);
    expect(stale).toHaveTextContent(
      /^สมมติสอง\s*ข้อมูลไม่เป็นปัจจุบัน\s*ข้อมูลเมื่อ 15\s*ธ\.ค\.\s*2569 14:00\s*น\.$/,
    );
    expect(unavailable).toHaveTextContent(/^สมมติสาม\s*ไม่มีข้อมูล$/);
    // Two measures that differ are never made one state.
    expect(mixed).toHaveTextContent(/เฉลี่ย 1 ชั่วโมง\s*ปัจจุบัน\s*เฉลี่ย 24 ชั่วโมง\s*ไม่มีข้อมูล$/);
    expect(unnamed).toHaveTextContent(/990105 ยังไม่บันทึกชื่อตำบล/);
    expect(within(await tile()).getByRole('link', { name: 'ฝุ่น PM2.5' })).toHaveAttribute(
      'href',
      '/pm25',
    );
  });

  it('says no criteria are approved, and shows no figure, nought or good air', async () => {
    renderHome(DHO, () => Response.json(VIEW));
    await itemsOf();
    const region = await tile();
    expect(within(region).getByText('ยังไม่มีเกณฑ์')).toBeVisible();
    expect(region).toHaveTextContent('สถานะนี้ไม่ได้บอกว่าอากาศดีหรือไม่ดี');
    expect(region).not.toHaveTextContent(/24\.7|มคก|อากาศดี(?!หรือไม่ดี)|ปลอดภัย/);
  });

  it.each([
    ['cannot be read', failed(500, 'INTERNAL_SERVER_ERROR')],
    ['is refused', failed(403, 'FORBIDDEN')],
  ])('says the state is not known when it %s, never that it is current', async (_label, view) => {
    renderHome(DHO, view);
    const region = await tile();
    expect(await within(region).findByText('ไม่ทราบสถานะ')).toBeVisible();
    expect(region).not.toHaveTextContent('ปัจจุบัน');
    expect(within(region).getByRole('link', { name: 'ฝุ่น PM2.5' })).toBeVisible();
  });

  it('takes the states away once reading them again has failed', async () => {
    const queryClient = renderHome(
      DHO,
      () => Response.json(VIEW),
      failed(500, 'INTERNAL_SERVER_ERROR'),
    );
    await itemsOf();

    await queryClient.refetchQueries({ queryKey: ['pm25'] });

    expect(await within(await tile()).findByText('ไม่ทราบสถานะ')).toBeVisible();
    expect(await tile()).not.toHaveTextContent('ปัจจุบัน');
  });

  it.each([
    ['while the Module is not Activated', me('district_health_office_staff', ['registry'])],
    ['on the home of Service Unit Staff', me('service_unit_staff')],
  ])('is not there %s', async (_label, session) => {
    renderHome(session, () => Response.json(VIEW));
    await waitFor(() => expect(screen.getByRole('navigation', { name: 'เมนู' })).toBeVisible());
    expect(screen.queryByText('สถานะค่าฝุ่นรายตำบล')).not.toBeInTheDocument();
  });
});
