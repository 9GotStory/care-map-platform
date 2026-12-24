import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { moduleIdSchema } from '@shared/schemas/modules';
import { App } from './App';
import type { FrontendModuleManifest } from './modules/manifest';

/**
 * The states of a page beyond its content (#26, #1 story 62): a page that is not
 * found, a list still being read, and a read that failed. Synthetic Data only (ADR-0018).
 */

const me = (roles: unknown[]) => ({
  user: { userId: 'u1', displayName: 'เจ้าหน้าที่ ทดสอบ' },
  roles,
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['example'],
});

const DHO_STAFF = [{ role: 'district_health_office_staff' }];

const NONE_OPEN = () => Response.json({ entries: [], incomplete: false });
const UNREADABLE = () =>
  Response.json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'x' } }, { status: 500 });
const NEVER_ANSWERED = () => new Promise<Response>(() => {});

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

function renderAt(path: string, modules: readonly FrontendModuleManifest[] = [exampleFrontend]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <App modules={modules} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a page that is not found', () => {
  it('says the page is not found, with the way home', async () => {
    respond({
      '/api/me': () => Response.json(me(DHO_STAFF)),
      '/api/open-events': NONE_OPEN,
    });
    renderAt('/no-such-page');

    expect(await screen.findByRole('heading', { name: 'ไม่พบหน้านี้' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'กลับหน้าแรก' })).toHaveAttribute('href', '/');
    // The tab and history name the page too (WCAG 2.4.2).
    expect(document.title).toBe('ไม่พบหน้านี้ · Care Map');
  });

  // Characterization: a page behind a role is left out of the routes (ADR-0009, since #6);
  // mutation-checked against registering /accounts for every role.
  it('is the same for a page the user may not open, so its existence is not told', async () => {
    respond({
      '/api/me': () => Response.json(me(DHO_STAFF)),
      '/api/open-events': NONE_OPEN,
    });
    renderAt('/accounts');

    expect(await screen.findByRole('heading', { name: 'ไม่พบหน้านี้' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'บัญชีผู้ใช้' })).not.toBeInTheDocument();
  });
});

describe('trying again to read the open events (#120)', () => {
  it('says it is reading while it tries again, and cannot be pressed twice', async () => {
    let attempts = 0;
    respond({
      '/api/me': () => Response.json(me(DHO_STAFF)),
      // The first read fails; the second is not answered while the test looks.
      '/api/open-events': () => (++attempts === 1 ? UNREADABLE() : NEVER_ANSWERED()),
    });
    renderAt('/no-such-page');
    const strip = await screen.findByRole('region', { name: 'เหตุการณ์ที่เปิดอยู่' });

    within(strip).getByRole('button', { name: 'ลองใหม่' }).focus();
    await userEvent.keyboard('{Enter}');

    // The strip stays, still saying it does not know, while the list is read again.
    const still = await screen.findByRole('region', { name: 'เหตุการณ์ที่เปิดอยู่' });
    expect(within(still).getByText('ไม่ทราบว่ามีเหตุการณ์เปิดอยู่หรือไม่')).toBeInTheDocument();
    const button = within(still).getByRole('button', { name: 'กำลังโหลด…' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    // The button the user pressed keeps the keyboard focus while it reads.
    await waitFor(() => expect(button).toHaveFocus());

    await userEvent.click(button);
    expect(attempts).toBe(2);
  });
});

describe("a unit's home while the open events are not yet known (#122)", () => {
  const UNIT_STAFF = [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }];
  /** A Module with both the unit's ordinary list and an event's list, standing in for the registry and Flood. */
  const withBothLists: FrontendModuleManifest = {
    ...exampleFrontend,
    roleHomes: [{ role: 'service_unit_staff', element: <h1>รายชื่อของหน่วยตัวอย่าง</h1> }],
    eventHome: ({ key }) => <h2>รายชื่อของเหตุการณ์ {key}</h2>,
  };

  it('waits for the open events instead of drawing one list and swapping it for another', async () => {
    respond({
      '/api/me': () => Response.json(me(UNIT_STAFF)),
      '/api/open-events': NEVER_ANSWERED,
    });
    renderAt('/', [withBothLists]);

    expect(await screen.findByText('กำลังโหลด…')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'รายชื่อของหน่วยตัวอย่าง' })).not.toBeInTheDocument();
  });

  it('shows the ordinary list when the open events cannot be read, saying why', async () => {
    respond({
      '/api/me': () => Response.json(me(UNIT_STAFF)),
      '/api/open-events': UNREADABLE,
    });
    renderAt('/', [withBothLists]);

    expect(await screen.findByRole('heading', { name: 'รายชื่อของหน่วยตัวอย่าง' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveTextContent(
      'ไม่ทราบว่ามีรายชื่อของเหตุการณ์หรือไม่ จึงแสดงรายชื่อคนในความดูแล',
    );
  });

  // Written after the line above (Spec review); mutation-checked against drawing the line whatever the home is.
  it('says nothing of a people list when the unit has none to show', async () => {
    respond({
      '/api/me': () => Response.json(me(UNIT_STAFF)),
      '/api/open-events': UNREADABLE,
    });
    renderAt('/', [{ ...withBothLists, roleHomes: [] }]);

    expect(await screen.findByText(/ยังไม่มีงานในหน้านี้/)).toBeInTheDocument();
    expect(screen.getByRole('main')).not.toHaveTextContent('จึงแสดงรายชื่อคนในความดูแล');
  });

  // Characterization, written with the wait above; mutation-checked against waiting whatever the Modules draw.
  it("does not wait when no Module draws an event's list", async () => {
    respond({
      '/api/me': () => Response.json(me(UNIT_STAFF)),
      '/api/open-events': NEVER_ANSWERED,
    });
    renderAt('/', [{ ...withBothLists, eventHome: undefined }]);

    expect(await screen.findByRole('heading', { name: 'รายชื่อของหน่วยตัวอย่าง' })).toBeInTheDocument();
  });
});

describe('a figure on the district overview still being read (#122)', () => {
  it('is a placeholder the size of a figure, read out as loading', async () => {
    respond({
      '/api/me': () => Response.json(me(DHO_STAFF)),
      '/api/open-events': NONE_OPEN,
    });
    renderAt('/', [
      {
        ...exampleFrontend,
        homeTiles: [
          {
            key: 'waiting',
            label: 'ตัวเลขตัวอย่าง',
            to: '/example/waiting',
            useFigure: () => ({ status: 'loading' }),
          },
        ],
      },
    ]);

    const tile = await screen.findByRole('link', { name: /ตัวเลขตัวอย่าง/ });

    expect(await within(tile).findByText('กำลังโหลด…')).toBeInTheDocument();
    expect(tile).not.toHaveTextContent('กำลังอ่าน…');
  });
});
