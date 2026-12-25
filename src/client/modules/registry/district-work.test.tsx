import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';

/**
 * The งานของ สสอ. page and its Unassigned queue (#53; Spec #4), with the API faked
 * at the fetch boundary, for presentation rules only. Synthetic Data only (ADR-0018).
 */

const SESSION = {
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['registry'],
};
const DHO_ME = {
  ...SESSION,
  user: { userId: 'u-district', displayName: 'สมชาย สาธารณสุขอำเภอ ทดสอบ' },
  roles: [{ role: 'district_health_office_staff' }],
};
const UNIT_STAFF_ME = {
  ...SESSION,
  user: { userId: 'u-unit', displayName: 'สมศรี ทดสอบ' },
  roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
};
const ADMIN_ME = {
  ...SESSION,
  user: { userId: 'u-admin', displayName: 'ผู้ดูแล ทดสอบ' },
  roles: [{ role: 'system_administrator' }],
};

const OPTIONS = {
  subdistricts: [],
  serviceUnits: [
    { serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง', kind: 'health_promoting_hospital' },
    { serviceUnitId: 'SU-SYN-02', name: 'สสช.ทดสอบสอง', kind: 'community_health_station' },
  ],
};

const UNASSIGNED = {
  people: [
    {
      handle: 'handle-bualian',
      fullName: 'นางบัวเรียน สมมุติ',
      village: { code: '99010101', villageNumber: 1, name: 'บ้านทดสอบเหนือ' },
      subdistrict: { code: '990101', name: 'ตำบลสมมติหนึ่ง' },
      suggestion: {
        kind: 'units',
        units: [{ serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง' }],
      },
      dataQualityReviews: ['registry.village_location_mismatch'],
      possibleDuplicate: true,
    },
    {
      handle: 'handle-thotsop',
      fullName: 'นายทดสอบ สมมุติ',
      village: { code: '99010104', villageNumber: 4, name: 'บ้านทดลอง' },
      subdistrict: { code: '990101', name: 'ตำบลสมมติหนึ่ง' },
      suggestion: { kind: 'none' },
      dataQualityReviews: [],
      possibleDuplicate: false,
    },
    {
      handle: 'handle-no-village',
      fullName: 'นางไม่มีที่อยู่ สมมุติ',
      village: null,
      subdistrict: null,
      suggestion: { kind: 'none' },
      dataQualityReviews: [],
      possibleDuplicate: false,
    },
  ],
  page: 1,
  pageSize: 50,
  hasMore: false,
};

interface Call {
  method: string;
  path: string;
  search: string;
  body: unknown;
}

type Handler = (call: Call) => Response | undefined;

const QUEUES = '/api/modules/registry/work-queues';

/** Fakes the API; a handler may answer a call first, otherwise the defaults above do. */
function serve(me: unknown, handler: Handler = () => undefined) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, 'https://caremap.test');
    if (url.pathname === '/api/me') return Response.json(me);
    if (url.pathname === '/api/open-events')
      return Response.json({ entries: [], incomplete: false });
    const method = input instanceof Request ? input.method : (init?.method ?? 'GET');
    const text = input instanceof Request ? await input.clone().text() : init?.body;
    const body: unknown = text ? JSON.parse(String(text)) : undefined;
    const call = { method, path: url.pathname, search: url.search, body };
    calls.push(call);
    const answered = handler(call);
    if (answered) return answered;
    if (url.pathname === '/api/modules/registry/registration-options') {
      return Response.json(OPTIONS);
    }
    if (url.pathname === `${QUEUES}/counts`) {
      return Response.json({
        unassigned: { open: UNASSIGNED.people.length },
        dataQuality: { open: 0, byType: [] },
        possibleDuplicates: { open: 0 },
        transfers: { open: 0 },
      });
    }
    if (url.pathname === `${QUEUES}/unassigned`) return Response.json(UNASSIGNED);
    if (method === 'POST' && url.pathname.endsWith('/assignment')) {
      return Response.json({ assigned: true });
    }
    return Response.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 });
  });
  return calls;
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

const menu = () => screen.findByRole('navigation', { name: 'เมนู' });

describe('the งานของ สสอ. section (Spec #4 stories 1, 4)', () => {
  it('is in the menu of District Health Office Staff and opens one page with a tab for each of the five queues', async () => {
    serve(DHO_ME);
    renderAt('/');

    await userEvent.click(await within(await menu()).findByRole('link', { name: 'งานของ สสอ.' }));

    expect(await screen.findByRole('heading', { name: 'งานของ สสอ.' })).toBeInTheDocument();
    const tabs = within(screen.getByRole('tablist', { name: 'คิวงาน' })).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      expect.stringContaining('ยังไม่มีหน่วยรับผิดชอบ'),
      expect.stringContaining('ทบทวนคุณภาพข้อมูล'),
      'ทบทวนเหตุผลการขึ้นทะเบียน',
      expect.stringContaining('อาจซ้ำกัน'),
      expect.stringContaining('คำขอโอน'),
    ]);
    expect(screen.getByRole('tab', { name: /ยังไม่มีหน่วยรับผิดชอบ/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it.each([
    ['Service Unit Staff', UNIT_STAFF_ME],
    ['a System Administrator', ADMIN_ME],
  ])('is not shown at all to %s, and its address opens nothing', async (_who, me) => {
    const calls = serve(me);
    renderAt('/district-work');

    expect(await screen.findByRole('heading', { name: 'ไม่พบหน้านี้' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'งานของ สสอ.' })).not.toBeInTheDocument();
    expect(calls.filter((call) => call.path.startsWith(QUEUES))).toEqual([]);
  });
});

/** The row or card of the Unassigned Person with this name. */
async function rowOf(fullName: string) {
  const name = await screen.findByText(fullName);
  const row = name.closest('li');
  expect(row).not.toBeNull();
  return within(row!);
}

describe('the Unassigned queue (Spec #4 stories 88–90)', () => {
  it('shows each Person with their village and subdistrict, and the unit their Service Area suggests, marked as a suggestion', async () => {
    serve(DHO_ME);
    renderAt('/district-work');

    const row = await rowOf('นางบัวเรียน สมมุติ');

    expect(row.getByText('บ้านทดสอบเหนือ ม.1 · ต.ตำบลสมมติหนึ่ง')).toBeInTheDocument();
    expect(row.getByText(/^หน่วยที่แนะนำจากพื้นที่บริการ:/)).toHaveTextContent(
      'หน่วยที่แนะนำจากพื้นที่บริการ: รพ.สต.ทดสอบหนึ่ง',
    );
  });

  it('says plainly when no unit is suggested, and when no village is recorded, never leaving a blank', async () => {
    serve(DHO_ME);
    renderAt('/district-work');

    const uncovered = await rowOf('นายทดสอบ สมมุติ');
    const noVillage = await rowOf('นางไม่มีที่อยู่ สมมุติ');

    expect(uncovered.getByText('ไม่มีหน่วยที่แนะนำ')).toBeInTheDocument();
    expect(noVillage.getByText('ยังไม่บันทึกหมู่บ้าน')).toBeInTheDocument();
    expect(noVillage.getByText('ไม่มีหน่วยที่แนะนำ')).toBeInTheDocument();
  });
});

describe('a Person in the Unassigned queue whose data also waits for review (Spec #4 story 46)', () => {
  it('is flagged, and nobody else is', async () => {
    serve(DHO_ME);
    renderAt('/district-work');

    const flagged = await rowOf('นางบัวเรียน สมมุติ');
    const other = await rowOf('นายทดสอบ สมมุติ');

    expect(flagged.getByText('พิกัดไม่ตรงตำบล รอ สสอ. ทบทวน')).toBeInTheDocument();
    expect(other.queryByText(/รอ สสอ\. ทบทวน/)).not.toBeInTheDocument();
    // That they may be registered twice is another question, said beside it (#60; story 14).
    expect(flagged.getByText('อาจซ้ำกัน')).toBeInTheDocument();
    expect(other.queryByText('อาจซ้ำกัน')).not.toBeInTheDocument();
  });
});

describe('a long Unassigned queue (Spec #4 story 88)', () => {
  it('reaches every Person, a page at a time', async () => {
    serve(DHO_ME, (call) =>
      call.path === `${QUEUES}/unassigned`
        ? Response.json(
            call.search.includes('page=2')
              ? {
                  ...UNASSIGNED,
                  people: [
                    { ...UNASSIGNED.people[1]!, handle: 'h-51', fullName: 'นายหน้าสอง สมมุติ' },
                  ],
                  page: 2,
                }
              : { ...UNASSIGNED, hasMore: true },
          )
        : undefined,
    );
    renderAt('/district-work');

    await userEvent.click(
      await within(await screen.findByRole('navigation', { name: 'หน้ารายชื่อ' })).findByRole(
        'button',
        { name: 'หน้าถัดไป' },
      ),
    );

    expect(await screen.findByText('นายหน้าสอง สมมุติ')).toBeInTheDocument();
    expect(screen.queryByText('นางบัวเรียน สมมุติ')).not.toBeInTheDocument();
  });
});

describe('the tabs from the keyboard (WAI-ARIA tabs pattern)', () => {
  it('go to the last queue on End and back to the first on Home', async () => {
    serve(DHO_ME);
    renderAt('/district-work');

    const first = await screen.findByRole('tab', { name: /ยังไม่มีหน่วยรับผิดชอบ/ });
    first.focus();
    await userEvent.keyboard('{End}');

    const last = screen.getByRole('tab', { name: /คำขอโอน/ });
    expect(last).toHaveFocus();
    expect(last).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{Home}');
    expect(screen.getByRole('tab', { name: /ยังไม่มีหน่วยรับผิดชอบ/ })).toHaveFocus();
  });
});

describe('the queues not yet built (#53)', () => {
  it('say honestly that the queue is not open yet, and never show a count that reads as nothing waiting', async () => {
    serve(DHO_ME);
    renderAt('/district-work');

    await userEvent.click(await screen.findByRole('tab', { name: 'ทบทวนเหตุผลการขึ้นทะเบียน' }));

    const panel = screen.getByRole('tabpanel', { name: 'ทบทวนเหตุผลการขึ้นทะเบียน' });
    expect(within(panel).getByText('คิวนี้ยังไม่เปิดใช้งาน')).toBeInTheDocument();
    expect(within(panel).queryByText(/^0|ไม่มีรายการ/)).not.toBeInTheDocument();
  });
});

const REASON = 'โทรสอบถาม รพ.สต. แล้ว ยืนยันว่าดูแลอยู่';

/** Opens the assignment of the Person with this name, from their row. */
async function openAssignment(fullName: string) {
  const row = await rowOf(fullName);
  await userEvent.click(row.getByRole('button', { name: `มอบหมายหน่วยให้ ${fullName}` }));
  return within(await screen.findByRole('form', { name: `มอบหมายหน่วยให้ ${fullName}` }));
}

describe('assigning a unit (Spec #4 stories 91, 95)', () => {
  it('offers the suggested unit without choosing it, and saves the unit chosen with the reason', async () => {
    let assigned = false;
    const calls = serve(DHO_ME, (call) => {
      if (call.method === 'POST' && call.path.endsWith('/assignment')) {
        assigned = true;
        return Response.json({ assigned: true });
      }
      if (assigned && call.path === `${QUEUES}/unassigned`) {
        return Response.json({ ...UNASSIGNED, people: UNASSIGNED.people.slice(1) });
      }
      return undefined;
    });
    renderAt('/district-work');

    const form = await openAssignment('นางบัวเรียน สมมุติ');
    const suggested = await form.findByRole('radio', { name: /รพ.สต.ทดสอบหนึ่ง/ });
    expect(suggested).not.toBeChecked();
    await userEvent.click(suggested);
    await userEvent.type(form.getByRole('textbox', { name: 'เหตุผล' }), REASON);
    await userEvent.click(form.getByRole('button', { name: 'บันทึกการมอบหมาย' }));

    expect(
      await screen.findByText('มอบหมาย นางบัวเรียน สมมุติ ให้ รพ.สต.ทดสอบหนึ่ง แล้ว'),
    ).toBeInTheDocument();
    expect(calls.filter((call) => call.method === 'POST')).toEqual([
      {
        method: 'POST',
        path: `${QUEUES}/unassigned/handle-bualian/assignment`,
        search: '',
        body: { serviceUnitId: 'SU-SYN-01', reason: REASON },
      },
    ]);
    expect(screen.queryByText('นางบัวเรียน สมมุติ', { selector: 'li *' })).not.toBeInTheDocument();
  });

  it('takes a unit from the list of every Service Unit, which never offers the District Health Office', async () => {
    const calls = serve(DHO_ME);
    renderAt('/district-work');

    const form = await openAssignment('นายทดสอบ สมมุติ');
    // With no suggestion, the list is the only way to choose.
    const others = await form.findByRole('combobox', { name: 'หน่วยบริการหลักที่รับผิดชอบ' });
    expect(
      within(others)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['เลือกหน่วย', 'รพ.สต.ทดสอบหนึ่ง', 'สสช.ทดสอบสอง']);
    await userEvent.selectOptions(others, 'สสช.ทดสอบสอง');
    await userEvent.type(form.getByRole('textbox', { name: 'เหตุผล' }), REASON);
    await userEvent.click(form.getByRole('button', { name: 'บันทึกการมอบหมาย' }));

    await screen.findByText('มอบหมาย นายทดสอบ สมมุติ ให้ สสช.ทดสอบสอง แล้ว');
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      serviceUnitId: 'SU-SYN-02',
      reason: REASON,
    });
  });

  it('asks for a unit and a reason before sending anything', async () => {
    const calls = serve(DHO_ME);
    renderAt('/district-work');

    const form = await openAssignment('นายทดสอบ สมมุติ');
    await userEvent.click(await form.findByRole('button', { name: 'บันทึกการมอบหมาย' }));

    expect(form.getByText('เลือกหน่วยบริการหลักที่รับผิดชอบ')).toBeInTheDocument();
    expect(form.getByText('ระบุเหตุผลของการมอบหมาย')).toBeInTheDocument();
    expect(calls.filter((call) => call.method === 'POST')).toEqual([]);
  });
});

describe('the keyboard through an assignment (WCAG 2.4.3)', () => {
  it('goes to the form when it opens, and back to the row when it is cancelled', async () => {
    serve(DHO_ME);
    renderAt('/district-work');

    const form = await openAssignment('นายทดสอบ สมมุติ');
    await waitFor(() =>
      expect(form.getByRole('heading', { name: 'มอบหมายหน่วยให้ นายทดสอบ สมมุติ' })).toHaveFocus(),
    );
    await userEvent.click(form.getByRole('button', { name: 'ยกเลิก' }));

    const row = await rowOf('นายทดสอบ สมมุติ');
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(row.getByRole('button', { name: 'มอบหมายหน่วยให้ นายทดสอบ สมมุติ' })).toHaveFocus(),
    );
  });

  it('closes the form on Escape, back to the row', async () => {
    serve(DHO_ME);
    renderAt('/district-work');

    await openAssignment('นายทดสอบ สมมุติ');
    await userEvent.keyboard('{Escape}');

    const row = await rowOf('นายทดสอบ สมมุติ');
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(row.getByRole('button', { name: 'มอบหมายหน่วยให้ นายทดสอบ สมมุติ' })).toHaveFocus(),
    );
  });

  it('goes to the first thing to fix when saving is refused', async () => {
    serve(DHO_ME);
    renderAt('/district-work');

    const form = await openAssignment('นายทดสอบ สมมุติ');
    await userEvent.click(await form.findByRole('button', { name: 'บันทึกการมอบหมาย' }));

    expect(form.getByRole('combobox', { name: 'หน่วยบริการหลักที่รับผิดชอบ' })).toHaveFocus();
  });

  it('when a unit is suggested, says what is missing at the suggestion and goes to it', async () => {
    serve(DHO_ME);
    renderAt('/district-work');

    const form = await openAssignment('นางบัวเรียน สมมุติ');
    await userEvent.click(await form.findByRole('button', { name: 'บันทึกการมอบหมาย' }));

    const suggestion = form.getByRole('group', { name: 'หน่วยที่แนะนำจากพื้นที่บริการ' });
    expect(suggestion).toHaveAccessibleDescription('เลือกหน่วยบริการหลักที่รับผิดชอบ');
    expect(within(suggestion).getByRole('radio', { name: /รพ.สต.ทดสอบหนึ่ง/ })).toHaveFocus();
  });
});

describe('choosing a unit (#53 critique)', () => {
  it('lists only the units not already suggested under "or another unit", so one unit is offered once', async () => {
    serve(DHO_ME);
    renderAt('/district-work');

    const form = await openAssignment('นางบัวเรียน สมมุติ');
    const others = await form.findByRole('combobox', { name: 'หรือเลือกหน่วยอื่น' });

    expect(
      within(others)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['เลือกหน่วย', 'สสช.ทดสอบสอง']);
  });

  it('keeps the other rows shut while one assignment is open, so nothing typed is lost', async () => {
    serve(DHO_ME);
    renderAt('/district-work');

    await openAssignment('นางบัวเรียน สมมุติ');

    const other = await rowOf('นายทดสอบ สมมุติ');
    expect(other.getByRole('button', { name: 'มอบหมายหน่วยให้ นายทดสอบ สมมุติ' })).toBeDisabled();
  });

  it('opens the Person from their name, by the handle of this session, never their identifier', async () => {
    serve(DHO_ME);
    renderAt('/district-work');

    const row = await rowOf('นางบัวเรียน สมมุติ');

    expect(row.getByRole('link', { name: 'นางบัวเรียน สมมุติ' })).toHaveAttribute(
      'href',
      '/person#handle-bualian',
    );
  });
});

describe('a count that could not be read (Unknown Is Counted)', () => {
  it('says the Unassigned count is not known, never leaving the tab like the queues not yet built', async () => {
    serve(DHO_ME, (call) =>
      call.path === `${QUEUES}/counts`
        ? Response.json({ error: { code: 'INTERNAL', message: 'x' } }, { status: 500 })
        : undefined,
    );
    renderAt('/district-work');

    const tab = await screen.findByRole('tab', { name: /ยังไม่มีหน่วยรับผิดชอบ/ });

    expect(await within(tab).findByText('ไม่ทราบ')).toBeInTheDocument();
  });
});

describe('an assignment that was not saved (Spec #4 story 17)', () => {
  // Characterization: the shared SaveFailure keeps the form as it was (#26).
  it.each([
    ['the Audit Log could not be written', 503, 'AUDIT_UNAVAILABLE', 'ระบบบันทึกการตรวจสอบไม่พร้อม'],
    [
      'a colleague assigned the Person first',
      409,
      'NOT_UNASSIGNED',
      'คนนี้มีหน่วยบริการหลักที่รับผิดชอบแล้ว อาจมีผู้อื่นมอบหมายไปก่อน',
    ],
  ])(
    'says plainly that nothing was saved when %s, and leaves the Person and the form as they were',
    async (_when, status, code, why) => {
      serve(DHO_ME, (call) =>
        call.method === 'POST'
          ? Response.json({ error: { code, message: 'x' } }, { status })
          : undefined,
      );
      renderAt('/district-work');

      const form = await openAssignment('นางบัวเรียน สมมุติ');
      await userEvent.click(await form.findByRole('radio', { name: /รพ.สต.ทดสอบหนึ่ง/ }));
      await userEvent.type(form.getByRole('textbox', { name: 'เหตุผล' }), REASON);
      await userEvent.click(form.getByRole('button', { name: 'บันทึกการมอบหมาย' }));

      const failure = await screen.findByRole('group', { name: 'ยังไม่ได้บันทึก' });
      expect(within(failure).getByText(why)).toBeInTheDocument();
      expect(form.getByRole('textbox', { name: 'เหตุผล' })).toHaveValue(REASON);
      expect(screen.getByText('นางบัวเรียน สมมุติ', { selector: 'li a' })).toBeInTheDocument();
      expect(screen.queryByText(/^มอบหมาย .* แล้ว$/)).not.toBeInTheDocument();
    },
  );
});

describe('the queues on the district overview (Spec #4 story 3)', () => {
  it('shows the size of the Unassigned queue as a figure that opens its tab', async () => {
    serve(DHO_ME);
    renderAt('/');

    const home = await screen.findByRole('region', { name: 'ภาพรวมอำเภอ' });
    const tile = await within(home).findByRole('link', { name: /ยังไม่มีหน่วยรับผิดชอบ/ });

    expect(await within(tile).findByText('3')).toBeInTheDocument();
    expect(tile).toHaveAttribute('href', '/district-work?tab=unassigned');
    await userEvent.click(tile);
    expect(await screen.findByRole('tab', { name: /ยังไม่มีหน่วยรับผิดชอบ/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});
