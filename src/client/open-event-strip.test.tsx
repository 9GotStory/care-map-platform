import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

/**
 * The open-event strip (#26, information architecture §3; DESIGN.md, Navigation).
 * Synthetic Data only (ADR-0018): every name and area is made up.
 */

const ME = {
  user: { userId: 'u1', displayName: 'เจ้าหน้าที่ ทดสอบ' },
  roles: [{ role: 'district_health_office_staff' }],
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: [],
};

const OPEN_EVENT = {
  moduleId: 'example',
  key: 'event-1',
  name: 'เหตุการณ์สมมติ',
  area: 'ต.สมมติเหนือ',
  state: 'open',
  // 08:00 in Thailand, five hours before the test's clock.
  declaredAt: '2026-12-14T01:00:00.000Z',
  link: '/example/events/event-1',
};

/** Answers each API path with its own response, as the Worker would. */
function respond(routes: Record<string, () => Response>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const address = input instanceof Request ? input.url : String(input);
    const answer = routes[new URL(address, 'https://caremap.test').pathname];
    return answer
      ? answer()
      : Response.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 });
  });
}

/** The Worker listing these entries. */
const listing = (entries: unknown[], incomplete = false) => ({
  '/api/me': () => Response.json(ME),
  '/api/open-events': () => Response.json({ entries, incomplete }),
});

/** The Worker listing what `read` gives, or failing while it gives `undefined`. */
const readingAgain = (read: () => unknown[] | undefined) => ({
  '/api/me': () => Response.json(ME),
  '/api/open-events': () => {
    const entries = read();
    return entries === undefined
      ? Response.json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'x' } }, { status: 500 })
      : Response.json({ entries, incomplete: false });
  },
});

function renderApp() {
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

const strip = () => screen.findByRole('region', { name: 'เหตุการณ์ที่เปิดอยู่' });

describe('the open-event strip', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-14T06:00:00.000Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('names each open event and its area, linked to its work page, with when it was declared and for how long', async () => {
    respond(listing([OPEN_EVENT]));
    renderApp();

    const link = within(await strip()).getByRole('link', { name: /เหตุการณ์สมมติ ต.สมมติเหนือ/ });

    expect(link).toHaveAttribute('href', '/example/events/event-1');
    expect(link).toHaveTextContent('ประกาศ 14 ธ.ค. 08:00 · เปิดอยู่ 5 ชม.');
  });

  it('carries the Synthetic Data label at its end, in place of the one in the header', async () => {
    respond(listing([OPEN_EVENT]));
    renderApp();

    expect(within(await strip()).getByText('ข้อมูลสมมติ')).toBeInTheDocument();
    expect(within(screen.getByRole('banner')).queryByText('ข้อมูลสมมติ')).not.toBeInTheDocument();
  });

  // Characterization: with no strip, the label has sat in the header since #6.
  it('is absent when no event is open, and the label stays in the header', async () => {
    respond(listing([]));
    renderApp();

    await screen.findByText('เจ้าหน้าที่ ทดสอบ');
    expect(screen.queryByRole('region', { name: 'เหตุการณ์ที่เปิดอยู่' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('banner')).getByText('ข้อมูลสมมติ')).toBeInTheDocument();
  });

  it('shows an event the user may not open as plain text, with no link', async () => {
    respond(listing([{ ...OPEN_EVENT, link: null }]));
    renderApp();

    const region = await strip();

    expect(within(region).getByText('เหตุการณ์สมมติ ต.สมมติเหนือ')).toBeInTheDocument();
    expect(within(region).getByText(/เปิดอยู่ 5 ชม\./)).toBeInTheDocument();
    expect(within(region).queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows a proposed event as waiting for confirmation, linked to its page', async () => {
    respond(
      listing([
        OPEN_EVENT,
        {
          moduleId: 'example',
          key: 'episode-1',
          name: 'ฝุ่นสมมติ',
          area: 'ต.สมมติใต้',
          state: 'proposed',
          link: '/example/episodes/episode-1',
        },
      ]),
    );
    renderApp();

    const chip = within(await strip()).getByRole('link', {
      name: 'ฝุ่นสมมติ ต.สมมติใต้ · รอยืนยัน',
    });

    expect(chip).toHaveAttribute('href', '/example/episodes/episode-1');
  });

  it('says it does not know whether an event is open when the list cannot be read, and offers to try again', async () => {
    let available = false;
    respond(readingAgain(() => (available ? [OPEN_EVENT] : undefined)));
    renderApp();

    const region = await strip();
    expect(within(region).getByText('ไม่ทราบว่ามีเหตุการณ์เปิดอยู่หรือไม่')).toBeInTheDocument();
    // The label keeps its place: an unknown list is still a strip.
    expect(within(region).getByText('ข้อมูลสมมติ')).toBeInTheDocument();

    available = true;
    await userEvent.click(within(region).getByRole('button', { name: 'ลองใหม่' }));

    expect(await within(region).findByRole('link', { name: /เหตุการณ์สมมติ/ })).toBeInTheDocument();
    expect(within(region).queryByText('ไม่ทราบว่ามีเหตุการณ์เปิดอยู่หรือไม่')).not.toBeInTheDocument();
  });

  it('says the list may be incomplete when a Module could not report, beside what it could read', async () => {
    respond(listing([OPEN_EVENT], true));
    renderApp();

    const region = await strip();

    expect(within(region).getByRole('link', { name: /เหตุการณ์สมมติ/ })).toBeInTheDocument();
    expect(within(region).getByText('รายการอาจไม่ครบ')).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'ลองใหม่' })).toBeInTheDocument();
  });

  it('keeps the events it knew when reading them again fails, and says the list may be incomplete', async () => {
    let available = true;
    respond(readingAgain(() => (available ? [OPEN_EVENT] : undefined)));
    const queryClient = renderApp();
    const region = await strip();
    await within(region).findByRole('link', { name: /เหตุการณ์สมมติ/ });

    available = false;
    await queryClient.refetchQueries({ queryKey: ['open-events'] });

    expect(await within(region).findByText('รายการอาจไม่ครบ')).toBeInTheDocument();
    expect(within(region).getByRole('link', { name: /เหตุการณ์สมมติ/ })).toBeInTheDocument();
  });

  it('shows an event declared while the page is open within a minute, without a reload', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-12-14T06:00:00.000Z') });
    let entries: unknown[] = [];
    respond(readingAgain(() => entries));
    renderApp();
    await screen.findByText('เจ้าหน้าที่ ทดสอบ');
    expect(screen.queryByRole('region', { name: 'เหตุการณ์ที่เปิดอยู่' })).not.toBeInTheDocument();

    entries = [OPEN_EVENT];
    await vi.advanceTimersByTimeAsync(60_000);

    expect(within(await strip()).getByRole('link', { name: /เหตุการณ์สมมติ/ })).toBeInTheDocument();
  });

  it('does not know whether an event is open when, after an empty list, reading it again fails', async () => {
    let available = true;
    respond(readingAgain(() => (available ? [] : undefined)));
    const queryClient = renderApp();
    await screen.findByText('เจ้าหน้าที่ ทดสอบ');

    available = false;
    await queryClient.refetchQueries({ queryKey: ['open-events'] });

    expect(within(await strip()).getByText('ไม่ทราบว่ามีเหตุการณ์เปิดอยู่หรือไม่')).toBeInTheDocument();
  });

  it('announces an event declared while the page is open, from a live region there before it', async () => {
    let entries: unknown[] = [];
    respond(readingAgain(() => entries));
    const queryClient = renderApp();
    await screen.findByText('เจ้าหน้าที่ ทดสอบ');
    // A live region that arrives already filled is often not read out, so it is there from the start.
    const announcer = screen.getByRole('status', { name: 'แจ้งเหตุการณ์' });
    expect(announcer).toBeEmptyDOMElement();

    entries = [OPEN_EVENT];
    await queryClient.refetchQueries({ queryKey: ['open-events'] });

    expect(await screen.findByRole('status', { name: 'แจ้งเหตุการณ์' })).toHaveTextContent(
      'เหตุการณ์ที่เปิดอยู่: เหตุการณ์สมมติ ต.สมมติเหนือ',
    );
  });

  // Characterization: the read on return was set with the minute's re-read (Q7).
  it('reads the list again when the user comes back to the page', async () => {
    let entries: unknown[] = [];
    respond(readingAgain(() => entries));
    renderApp();
    await screen.findByText('เจ้าหน้าที่ ทดสอบ');

    entries = [OPEN_EVENT];
    act(() => focusManager.setFocused(false));
    act(() => focusManager.setFocused(true));

    expect(within(await strip()).getByRole('link', { name: /เหตุการณ์สมมติ/ })).toBeInTheDocument();
    act(() => focusManager.setFocused(undefined));
  });
});
