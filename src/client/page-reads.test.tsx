import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

/**
 * Reading what a page shows (#26, #1 story 62): a still placeholder while it is
 * read, and a banner with a way to try again when it cannot be. Synthetic Data only
 * (ADR-0018).
 */

/** One account that may open every page, so each page's read can be watched. */
const ME = {
  user: { userId: 'u1', displayName: 'เจ้าหน้าที่ ทดสอบ' },
  roles: [{ role: 'district_health_office_staff' }, { role: 'system_administrator' }],
  permissionSets: ['audit_viewer', 'module_activation_approver'],
  syntheticDataLabel: true,
  activatedModules: ['registry'],
};

const UNREADABLE = () =>
  Response.json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'x' } }, { status: 500 });
const NEVER_ANSWERED = () => new Promise<Response>(() => {});

/** What the people list answers, read by read: the first page, then a failure for the next. */
let peopleReads: (() => Response | Promise<Response>)[] = [];
beforeEach(() => {
  peopleReads = [
    () =>
      Response.json({
        people: [
          {
            handle: 'handle-one',
            fullName: 'นางสมมติ ทดสอบ',
            age: { years: 78, basis: 'year' },
            responsibleUnit: { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง' },
            village: { code: '99010101', villageNumber: 1, name: 'บ้านทดสอบเหนือ' },
            dataQualityReviews: [],
          },
        ],
        page: 1,
        pageSize: 50,
        hasMore: true,
      }),
    UNREADABLE,
  ];
});

/** Answers `/api/me` and the open events; every other path with `otherwise`. */
function respond(
  otherwise: (path: string) => Response | Promise<Response>,
  me: () => Response | Promise<Response> = () => Response.json(ME),
) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const address = input instanceof Request ? input.url : String(input);
    const path = new URL(address, 'https://caremap.test').pathname;
    if (path === '/api/me') return me();
    if (path === '/api/open-events') return Response.json({ entries: [], incomplete: false });
    return otherwise(path);
  });
}

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a page whose content cannot be read', () => {
  it.each([
    ['/accounts', 'โหลดรายการบัญชีไม่สำเร็จ'],
    ['/accounts/0b9f6a2e-0000-4000-8000-0000000c2a01', 'โหลดข้อมูลบัญชีไม่สำเร็จ'],
    ['/modules', 'โหลดรายการโมดูลไม่สำเร็จ'],
    ['/master-data', 'โหลดข้อมูลหลักไม่สำเร็จ'],
    ['/people', 'โหลดรายชื่อไม่สำเร็จ'],
    ['/person#synthetic-handle', 'โหลดหน้าบุคคลไม่สำเร็จ'],
    ['/people/new', 'โหลดแบบฟอร์มลงทะเบียนไม่สำเร็จ'],
    ['/audit', 'โหลดบันทึกการตรวจสอบไม่สำเร็จ'],
  ])('%s says what it could not read, with a way to try again', async (path, title) => {
    respond(UNREADABLE);
    renderAt(path);

    const banner = await screen.findByRole('alert');

    expect(banner).toHaveTextContent(title);
    expect(banner).toHaveTextContent('ข้อมูลบนหน้านี้ยังไม่ได้แสดง');
    expect(within(banner).getByRole('button', { name: 'ลองใหม่' })).toBeInTheDocument();
  });
});

describe('a page the account may not read', () => {
  // Found by the Spec review: the registration form offered to try again a read that cannot succeed.
  it('says so plainly on the registration form, without a way to try again', async () => {
    respond(() => Response.json({ error: { code: 'FORBIDDEN', message: 'x' } }, { status: 403 }));
    renderAt('/people/new');

    expect(await screen.findByText('บัญชีนี้ไม่มีสิทธิ์ลงทะเบียนคนในความดูแล')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ลองใหม่' })).not.toBeInTheDocument();
  });
});

describe('trying again to read a page', () => {
  // Written with the banner above; mutation-checked against a retry that does not read again.
  it('shows the page once the read succeeds', async () => {
    let available = false;
    respond((path) =>
      path === '/api/modules/registry/people' && available
        ? Response.json({ people: [], hasMore: false })
        : UNREADABLE(),
    );
    renderAt('/people');
    const banner = await screen.findByRole('alert');

    available = true;
    await userEvent.click(within(banner).getByRole('button', { name: 'ลองใหม่' }));

    expect(await screen.findByText('ยังไม่มีคนในความดูแล')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  // Written with the banner above; mutation-checked against forgetting the failure while it reads again.
  it('keeps the banner while it reads again, saying so, and cannot be sent twice', async () => {
    let reads = 0;
    respond((path) =>
      path === '/api/modules/registry/people'
        ? ++reads === 1
          ? UNREADABLE()
          : NEVER_ANSWERED()
        : UNREADABLE(),
    );
    renderAt('/people');
    within(await screen.findByRole('alert'))
      .getByRole('button', { name: 'ลองใหม่' })
      .focus();
    await userEvent.keyboard('{Enter}');

    const button = within(await screen.findByRole('alert')).getByRole('button', {
      name: 'กำลังโหลด…',
    });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveFocus();
    await userEvent.click(button);
    expect(reads).toBe(2);
  });
});

describe('a page of a list that cannot be read', () => {
  // Characterization: TanStack Query stops showing the page kept from before once the next read fails.
  it('says so, instead of leaving the previous page on screen as if it were the next', async () => {
    respond((path) => {
      if (path !== '/api/modules/registry/people') return UNREADABLE();
      return peopleReads.shift()?.() ?? UNREADABLE();
    });
    renderAt('/people');
    await screen.findByText('นางสมมติ ทดสอบ');

    await userEvent.click(screen.getByRole('button', { name: 'หน้าถัดไป' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('โหลดรายชื่อไม่สำเร็จ');
    expect(screen.queryByText('นางสมมติ ทดสอบ')).not.toBeInTheDocument();
  });

  // Found by the design review: reading the next page again brought back the page kept from before.
  it('keeps saying so while it reads that page again, instead of showing the page before as if it were it', async () => {
    peopleReads.push(NEVER_ANSWERED);
    respond((path) => {
      if (path !== '/api/modules/registry/people') return UNREADABLE();
      return peopleReads.shift()?.() ?? UNREADABLE();
    });
    renderAt('/people');
    await userEvent.click(await screen.findByRole('button', { name: 'หน้าถัดไป' }));
    within(await screen.findByRole('alert'))
      .getByRole('button', { name: 'ลองใหม่' })
      .focus();

    await userEvent.keyboard('{Enter}');

    const button = within(await screen.findByRole('alert')).getByRole('button', {
      name: 'กำลังโหลด…',
    });
    expect(button).toHaveFocus();
    expect(screen.queryByText('นางสมมติ ทดสอบ')).not.toBeInTheDocument();
  });
});

describe('a page still being read', () => {
  // Written with the banner above; mutation-checked against the plain line it replaced.
  it('shows the still placeholder, read out as loading', async () => {
    respond(NEVER_ANSWERED);
    renderAt('/people');

    const words = await screen.findByText('กำลังโหลด…');

    expect(words.closest('[role="status"]')).not.toBeNull();
  });

  it('shows the placeholder while the account is being checked', async () => {
    respond(NEVER_ANSWERED, NEVER_ANSWERED);
    renderAt('/');

    const words = await screen.findByText('กำลังโหลด…');

    expect(words.closest('[role="status"]')).not.toBeNull();
    expect(screen.queryByText('กำลังตรวจสอบบัญชี…')).not.toBeInTheDocument();
  });
});
