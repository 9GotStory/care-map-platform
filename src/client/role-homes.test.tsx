import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { moduleIdSchema } from '@shared/schemas/modules';
import { App } from './App';
import type { FrontendModuleManifest } from './modules/manifest';

/**
 * The home each role starts on (#26, information architecture §2): the district
 * overview built from what Modules contribute, and a unit's home that an open
 * event takes over. Synthetic Data only (ADR-0018).
 */

const DHO_STAFF = [{ role: 'district_health_office_staff' }];

const me = (roles: unknown[]) => ({
  user: { userId: 'u1', displayName: 'เจ้าหน้าที่ ทดสอบ' },
  roles,
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['example'],
});

const OPEN_EVENT = {
  moduleId: 'example',
  key: 'event-1',
  name: 'เหตุการณ์สมมติ',
  area: 'ต.สมมติเหนือ',
  state: 'open',
  declaredAt: '2026-12-14T01:00:00.000Z',
  link: '/example/events/event-1',
  becomesHome: false,
};

/** The test-only example Module's frontend manifest (OI-40). */
const exampleFrontend: FrontendModuleManifest = {
  moduleId: moduleIdSchema.parse('example'),
  navigation: [],
  routes: [],
  homeTiles: [],
  personPageSections: [],
};

/** Answers each API path with its own response, as the Worker would. */
function respond(routes: Record<string, () => Response | Promise<Response>>) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const address = input instanceof Request ? input.url : String(input);
    const answer = routes[new URL(address, 'https://caremap.test').pathname];
    return answer
      ? answer()
      : Response.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 });
  });
}

const serve = (roles: unknown[], entries: unknown[]) =>
  respond({
    '/api/me': () => Response.json(me(roles)),
    '/api/open-events': () => Response.json({ entries, incomplete: false }),
  });

function renderHome(modules: readonly FrontendModuleManifest[] = [exampleFrontend]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/']}>
        <App modules={modules} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const overview = () => screen.findByRole('region', { name: 'ภาพรวมอำเภอ' });

describe('the district overview, the home of District Health Office Staff', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-14T06:00:00.000Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('starts with the open events, each opening its work page', async () => {
    serve(DHO_STAFF, [OPEN_EVENT]);
    renderHome();

    const home = await overview();

    expect(within(home).getByRole('heading', { name: 'เหตุการณ์ที่เปิดอยู่' })).toBeInTheDocument();
    expect(
      await within(home).findByRole('link', { name: /เหตุการณ์สมมติ ต.สมมติเหนือ/ }),
    ).toHaveAttribute('href', '/example/events/event-1');
  });

  it('is named in the browser tab as in its heading', async () => {
    serve(DHO_STAFF, []);
    renderHome();

    await screen.findByRole('heading', { name: 'ภาพรวมอำเภอ' });
    expect(document.title).toBe('ภาพรวมอำเภอ · Care Map');
  });

  it('says so when no event is open', async () => {
    serve(DHO_STAFF, []);
    renderHome();

    expect(await within(await overview()).findByText('ไม่มีเหตุการณ์ที่เปิดอยู่')).toBeInTheDocument();
  });

  it('does not say that no event is open before the list is read', async () => {
    respond({
      '/api/me': () => Response.json(me(DHO_STAFF)),
      // Never answered while the test looks.
      '/api/open-events': () => new Promise<Response>(() => {}),
    });
    renderHome();

    const home = await overview();

    expect(within(home).queryByText('ไม่มีเหตุการณ์ที่เปิดอยู่')).not.toBeInTheDocument();
  });

  it('says it does not know whether an event is open when the list cannot be read', async () => {
    respond({
      '/api/me': () => Response.json(me(DHO_STAFF)),
      '/api/open-events': () =>
        Response.json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'x' } }, { status: 500 }),
    });
    renderHome();

    const home = await overview();

    expect(await within(home).findByText('ไม่ทราบว่ามีเหตุการณ์เปิดอยู่หรือไม่')).toBeInTheDocument();
    expect(within(home).getByRole('button', { name: 'ลองใหม่' })).toBeInTheDocument();
  });

  it('shows each figure a Module contributes, opening the list behind it', async () => {
    serve(DHO_STAFF, []);
    renderHome([
      {
        ...exampleFrontend,
        homeTiles: [
          {
            key: 'waiting',
            label: 'ตัวเลขตัวอย่าง',
            unit: 'คน',
            to: '/example/waiting',
            useFigure: () => ({ status: 'known', value: 12 }),
          },
        ],
      },
    ]);

    const home = await overview();
    const tile = within(home).getByRole('link', { name: /ตัวเลขตัวอย่าง/ });

    expect(within(home).getByRole('heading', { name: 'งานที่รอ' })).toBeInTheDocument();
    expect(tile).toHaveAttribute('href', '/example/waiting');
    expect(tile).toHaveTextContent('12 คน');
  });

  it('says so when no Module contributes a figure yet', async () => {
    serve(DHO_STAFF, []);
    renderHome();

    expect(within(await overview()).getByText('ยังไม่มีตัวเลขจากงานใด')).toBeInTheDocument();
  });

  // Characterization: the shell keeps the order the Modules are registered in, then each one's own.
  it('shows the figures in the order the Modules are registered, then as each declares them', async () => {
    const figure = (key: string, label: string) => ({
      key,
      label,
      to: `/${key}`,
      useFigure: () => ({ status: 'known' as const, value: 1 }),
    });
    respond({
      '/api/me': () => Response.json({ ...me(DHO_STAFF), activatedModules: ['first', 'second'] }),
      '/api/open-events': () => Response.json({ entries: [], incomplete: false }),
    });
    renderHome([
      {
        ...exampleFrontend,
        moduleId: moduleIdSchema.parse('first'),
        homeTiles: [figure('a', 'ตัวเลขหนึ่ง'), figure('b', 'ตัวเลขสอง')],
      },
      {
        ...exampleFrontend,
        moduleId: moduleIdSchema.parse('second'),
        homeTiles: [figure('c', 'ตัวเลขสาม')],
      },
    ]);

    const labels = within(await overview())
      .getAllByRole('link', { name: /ตัวเลข/ })
      .map((link) => link.textContent);

    expect(labels).toEqual(['ตัวเลขหนึ่ง1', 'ตัวเลขสอง1', 'ตัวเลขสาม1']);
  });

  // Written with the figures above; mutation-checked against drawing it as nought.
  it('never draws a figure it does not know as nought', async () => {
    serve(DHO_STAFF, []);
    renderHome([
      {
        ...exampleFrontend,
        homeTiles: [
          {
            key: 'waiting',
            label: 'ตัวเลขตัวอย่าง',
            unit: 'คน',
            to: '/example/waiting',
            useFigure: () => ({ status: 'unknown' }),
          },
        ],
      },
    ]);

    const tile = within(await overview()).getByRole('link', { name: /ตัวเลขตัวอย่าง/ });

    expect(within(tile).getByText('ไม่ทราบ')).toBeInTheDocument();
    expect(tile).not.toHaveTextContent('0');
  });
});

describe('the home of Service Unit Staff during an event that holds their people', () => {
  const UNIT_STAFF = [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }];

  /** The example Module's list for an event, standing in for Flood's (#2). */
  const withEventHome: FrontendModuleManifest = {
    ...exampleFrontend,
    eventHome: ({ key }) => <h2>รายชื่อของเหตุการณ์ {key}</h2>,
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("becomes the event's list, with the ordinary list one tap away", async () => {
    serve(UNIT_STAFF, [{ ...OPEN_EVENT, becomesHome: true }]);
    renderHome([withEventHome]);

    expect(
      await screen.findByRole('heading', { name: 'รายชื่อของเหตุการณ์ event-1' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/หน้าแรกแสดงรายชื่อของ/)).toHaveTextContent(
      'หน้าแรกแสดงรายชื่อของ เหตุการณ์สมมติ ต.สมมติเหนือ',
    );
    expect(screen.getByRole('link', { name: 'ดูรายชื่อคนในความดูแลทั้งหมด' })).toHaveAttribute(
      'href',
      '/people',
    );
  });

  it("goes to the event declared first when several hold the unit's people", async () => {
    serve(UNIT_STAFF, [
      { ...OPEN_EVENT, key: 'later', declaredAt: '2026-12-14T03:00:00.000Z', becomesHome: true },
      {
        ...OPEN_EVENT,
        key: 'earlier',
        declaredAt: '2026-12-13T22:00:00.000Z',
        becomesHome: true,
      },
    ]);
    renderHome([withEventHome]);

    expect(
      await screen.findByRole('heading', { name: 'รายชื่อของเหตุการณ์ earlier' }),
    ).toBeInTheDocument();
  });
});

// Characterization: the order has held since #6, with the unit's home from the registry (#12).
describe('the home of someone who holds several roles', () => {
  const ADMIN = { role: 'system_administrator' };
  const UNIT = { role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' };
  const withUnitHome: FrontendModuleManifest = {
    ...exampleFrontend,
    roleHomes: [{ role: 'service_unit_staff', element: <h1>รายชื่อของหน่วยตัวอย่าง</h1> }],
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is the district overview for District Health Office Staff, whatever else they hold', async () => {
    serve([ADMIN, UNIT, ...DHO_STAFF], []);
    renderHome([withUnitHome]);

    expect(await overview()).toBeInTheDocument();
  });

  it("is the unit's home for Service Unit Staff who also manage accounts", async () => {
    serve([ADMIN, UNIT], []);
    renderHome([withUnitHome]);

    expect(await screen.findByRole('heading', { name: 'รายชื่อของหน่วยตัวอย่าง' })).toBeInTheDocument();
  });

  it('is account management for a System Administrator', async () => {
    serve([ADMIN], []);
    renderHome([withUnitHome]);

    expect(await screen.findByRole('heading', { name: 'บัญชีผู้ใช้' })).toBeInTheDocument();
  });
});

describe('the home of someone with no work on it yet', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is named in the browser tab as the home', async () => {
    serve([], []);
    renderHome();

    await screen.findByText(/ยังไม่มีงานในหน้านี้/);
    expect(document.title).toBe('หน้าแรก · Care Map');
  });
});
