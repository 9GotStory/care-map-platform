import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import type { FrontendModuleManifest } from '@/modules/manifest';

/** The test-only example Module's frontend manifest (OI-40), added without changing the shell. */
const exampleFrontend: FrontendModuleManifest = {
  moduleId: 'example',
  navigation: [{ to: '/example', label: 'โมดูลตัวอย่าง' }],
  routes: [{ path: '/example', element: <h1>หน้าของโมดูลตัวอย่าง</h1> }],
  homeTiles: [{ key: 'example', element: <p>ไทล์ของโมดูลตัวอย่าง</p> }],
  personPageSections: [],
  openEventEntries: [],
};

const me = (activatedModules: string[]) => ({
  user: { userId: 'u1', displayName: 'เจ้าหน้าที่ ทดสอบ' },
  roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules,
});

function renderShell(activatedModules: string[]) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(me(activatedModules)));
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/']}>
        <App modules={[exampleFrontend]} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Module contributions to the shell', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows an Activated Module's navigation, page and home tile", async () => {
    renderShell(['example']);
    expect(await screen.findByText('ไทล์ของโมดูลตัวอย่าง')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'โมดูลตัวอย่าง' }));
    expect(screen.getByRole('heading', { name: 'หน้าของโมดูลตัวอย่าง' })).toBeInTheDocument();
  });

  it('leaves out every contribution of a Module that is not Activated', async () => {
    renderShell([]);
    await screen.findByText('เจ้าหน้าที่ ทดสอบ');
    expect(screen.queryByRole('link', { name: 'โมดูลตัวอย่าง' })).not.toBeInTheDocument();
    expect(screen.queryByText('ไทล์ของโมดูลตัวอย่าง')).not.toBeInTheDocument();
  });
});
