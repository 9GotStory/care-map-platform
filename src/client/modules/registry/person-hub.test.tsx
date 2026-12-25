import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { moduleIdSchema } from '@shared/schemas/modules';
import { App } from '@/App';
import { registryFrontend } from '@/modules/registry/manifest';
import type { FrontendModuleManifest } from '@/modules/manifest';
import { HUB } from '@/test/person-hub';

/** The person page as the hub (#20), with the API faked at the fetch boundary. Synthetic Data only. */

const ME = {
  user: { userId: 'u-unit', displayName: 'สมศรี ทดสอบ' },
  roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['registry'],
};
const RECORDED = { at: '2026-12-13T03:00:00.000Z', by: 'สมศรี ทดสอบ' };
const LATER = { at: '2026-12-15T03:00:00.000Z', by: 'สมชาย ทดสอบ' };
const UNIT_ONE = { serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง' };
const UNIT_TWO = { serviceUnitId: 'SU-SYN-02', name: 'สสช.ทดสอบสอง' };

const ADDRESS = {
  houseNumber: '12/1',
  village: { code: '99010101', villageNumber: 1, name: 'บ้านทดสอบเหนือ' },
  subdistrict: { code: '990101', name: 'ตำบลสมมติหนึ่ง' },
  location: { state: 'none', accuracyMeters: null },
};

const PERSON = {
  ...HUB,
  fullName: 'นางสมมติ หน้ากลาง',
  sex: 'female',
  age: { years: 78, basis: 'year' },
  dateOfBirth: { precision: 'year', year: 1948 },
  recordedAge: null,
  responsibleUnit: { kind: 'unit', ...UNIT_ONE },
  registrationStatus: 'active',
  vitalStatus: 'alive',
  adl: {
    state: 'assessed',
    level: 'bed_bound',
    provisional: true,
    criteriaVersion: 'adl-provisional-1',
    totalScore: 3,
    carriedOutOn: '2026-12-12',
  },
  memberships: {
    current: [{ vulnerabilityGroup: 'bed_bound', since: '2026-12-12', recorded: RECORDED }],
    earlier: [],
  },
  adlHistory: [],
  dwelling: {
    ...ADDRESS,
    handle: 'dwelling-one',
    residenceFrom: '2026-12-13',
    dataQualityReviews: [],
  },
  nationalId: { answer: 'reason', reason: 'no_card' },
  recorded: {
    identity: RECORDED,
    nationalId: RECORDED,
    dwelling: RECORDED,
    residence: RECORDED,
    health: RECORDED,
    responsibleUnit: RECORDED,
  },
  coResidents: [],
  contactNumbers: [],
  caregiver: { state: 'not_recorded' },
  caregivers: [],
  healthVolunteers: [],
  careNetworkHistory: [],
  devices: { state: 'not_recorded' },
  deviceHistory: [],
  toComplete: [],
  careHistory: [
    {
      responsibleUnit: { kind: 'unit', ...UNIT_ONE },
      from: RECORDED.at,
      to: null,
      recordedBy: RECORDED.by,
      reason: null,
    },
  ],
};

interface Call {
  method: string;
  path: string;
  body: unknown;
}
const PERSON_PATH = '/api/modules/registry/people/handle-one';

/** Fakes the API: the person page, and whatever `handler` answers first. */
function serve(
  person: unknown = PERSON,
  handler: (call: Call) => Response | undefined = () => undefined,
  me: unknown = ME,
) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, 'https://caremap.test');
    if (url.pathname === '/api/me') return Response.json(me);
    const method = input instanceof Request ? input.method : (init?.method ?? 'GET');
    const text = input instanceof Request ? await input.clone().text() : init?.body;
    const call = { method, path: url.pathname, body: text ? JSON.parse(String(text)) : undefined };
    calls.push(call);
    const answered = handler(call);
    if (answered) return answered;
    if (url.pathname === PERSON_PATH) return Response.json({ person });
    return Response.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 });
  });
  return calls;
}

function renderPage(modules?: readonly FrontendModuleManifest[]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/person#handle-one']}>
        <App modules={modules} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const sectionTitled = (name: string) => screen.findByRole('region', { name });
/** What an element says, its spaces (no-break ones too) read as one. */
const textOf = (element: HTMLElement) => element.textContent?.replace(/\s+/g, ' ').trim();

afterEach(() => {
  vi.restoreAllMocks();
});

describe('each registry section says its state and when it was last confirmed (#1 story 93)', () => {
  it('shows the six registry sections, the national ID inside identity', async () => {
    serve();
    renderPage();

    const identity = await sectionTitled('ตัวตน');
    expect(textOf(identity)).toContain('เลขประจำตัวประชาชน: ไม่มีบัตรประชาชน');
    const titles = screen.getAllByRole('heading', { level: 2 }).map((title) => title.textContent);
    expect(titles).toEqual([
      'ตัวตน',
      'ที่อยู่อาศัย',
      'เครือข่ายผู้ดูแล',
      'สุขภาพ',
      'กลุ่มเปราะบาง',
      'หน่วยรับผิดชอบ',
    ]);
  });

  it('says recorded with its stamp, and names what is not recorded and what is unknown apart from it', async () => {
    serve({
      ...PERSON,
      sections: {
        ...HUB.sections,
        identity: {
          parts: [
            { part: 'name', state: 'recorded' },
            { part: 'sex', state: 'unknown' },
            { part: 'date_of_birth', state: 'unknown' },
            { part: 'national_id', state: 'recorded' },
            { part: 'contact_numbers', state: 'not_recorded' },
          ],
          confirmed: LATER,
        },
        care_network: {
          parts: [{ part: 'caregiver', state: 'not_recorded' }],
          confirmed: null,
        },
      },
    });
    renderPage();

    const identity = await sectionTitled('ตัวตน');
    // One line says what is recorded and dates it; the gaps are lines of their own (#180).
    expect(
      within(identity).getByText(
        /^บันทึกแล้ว: ชื่อ, เลขประจำตัวประชาชน · ล่าสุด 15 ธ\.ค\. 2569 โดย สมชาย ทดสอบ$/,
      ),
    ).toBeVisible();
    expect(within(identity).getByText('ไม่ทราบ: เพศ, วันเกิด')).toBeVisible();
    expect(within(identity).getByText('ยังไม่บันทึก: เบอร์ติดต่อ')).toBeVisible();
    expect(
      within(await sectionTitled('กลุ่มเปราะบาง')).getByText(
        /^บันทึกแล้ว · ล่าสุด 13 ธ\.ค\. 2569 โดย สมศรี ทดสอบ$/,
      ),
    ).toBeVisible();
    // Nothing recorded: no stamp that could be read as dating the gap.
    const care = await sectionTitled('เครือข่ายผู้ดูแล');
    expect(within(care).getByText('ยังไม่บันทึก: ผู้ดูแล')).toBeVisible();
    expect(textOf(care)).not.toMatch(/บันทึกแล้ว|ล่าสุด/);
  });
});

/** Opens the history named so, and reads its lines. */
async function historyLines(section: HTMLElement, name: string) {
  await userEvent.click(within(section).getByText(name));
  const list = within(section).getByRole('list', { name: name.replace(/ \(\d+\)$/, '') });
  return within(list).getAllByRole('listitem').map(textOf);
}

const ENDED = { recorded: LATER };

describe('a stamp says what it dates (9GotStory/care-map#180)', () => {
  it('dates the section, not the gap, when something was recorded but none of its facts is', async () => {
    // An อสม. was added while nobody has asked who the Caregiver is.
    serve({
      ...PERSON,
      sections: {
        ...HUB.sections,
        care_network: { parts: [{ part: 'caregiver', state: 'not_recorded' }], confirmed: LATER },
      },
    });
    renderPage();

    const care = await sectionTitled('เครือข่ายผู้ดูแล');
    const gap = within(care).getByText('ยังไม่บันทึก: ผู้ดูแล');
    const stamp = within(care).getByText(/^แก้ไขส่วนนี้ล่าสุด 15 ธ\.ค\. 2569 โดย สมชาย ทดสอบ$/);
    expect(gap.compareDocumentPosition(stamp) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('dates the address and the day the Person moved in each by its own record', async () => {
    serve({ ...PERSON, recorded: { ...PERSON.recorded, dwelling: LATER } });
    renderPage();

    const text = textOf(await sectionTitled('ที่อยู่อาศัย'));
    expect(text).toMatch(/ต\.ตำบลสมมติหนึ่ง · บันทึก 15 ธ\.ค\. 2569 โดย สมชาย ทดสอบ/);
    expect(text).toContain('อยู่ที่นี่ตั้งแต่ 13 ธ.ค. 2569 · บันทึก 13 ธ.ค. 2569 โดย สมศรี ทดสอบ');
  });

  it('dates a membership in effect', async () => {
    serve();
    renderPage();

    expect(textOf(await sectionTitled('กลุ่มเปราะบาง'))).toContain(
      'ติดเตียง ตั้งแต่ 12 ธ.ค. 2569 · จากการประเมิน ADL · บันทึก 13 ธ.ค. 2569 โดย สมศรี ทดสอบ',
    );
  });
});

describe('a fact never says more than is known', () => {
  it('does not say there is no Vulnerability Membership while the ADL result is not known', async () => {
    for (const state of ['unknown', 'not_recorded']) {
      serve({
        ...PERSON,
        memberships: { current: [], earlier: [] },
        sections: {
          ...HUB.sections,
          memberships: { parts: [{ part: 'memberships', state }], confirmed: null },
        },
      });
      const page = renderPage();

      const groups = await sectionTitled('กลุ่มเปราะบาง');
      expect(within(groups).queryByText('ไม่มีกลุ่มเปราะบางที่มีผลอยู่')).not.toBeInTheDocument();
      expect(within(groups).getByText('ยังบอกไม่ได้ จนกว่าจะมีผลประเมิน ADL')).toBeVisible();
      page.unmount();
      vi.restoreAllMocks();
    }
  });

  it('dates a contact number in use, as it does one no longer used', async () => {
    serve({
      ...PERSON,
      contactNumbers: [
        { handle: 'n-one', number: '0810000001', from: '2026-12-01', recorded: RECORDED },
      ],
    });
    renderPage();

    expect(await sectionTitled('ตัวตน')).toHaveTextContent(
      'ตั้งแต่ 1 ธ.ค. 2569 · บันทึก 13 ธ.ค. 2569 โดย สมศรี ทดสอบ',
    );
  });
});

describe('each registry section keeps its history, collapsed until asked for (#1 story 93)', () => {
  it('shows the Care Network of before: who was in it, who was Primary Caregiver, and when there was nobody', async () => {
    serve({
      ...PERSON,
      careNetworkHistory: [
        {
          kind: 'caregiver',
          name: 'นายสมมติ หลานดูแล',
          role: 'other_relative',
          from: '2026-10-01',
          to: '2026-11-30',
          ...ENDED,
        },
      ],
      primaryCaregiverHistory: [
        { name: 'นางสมมติ ป้าดูแล', from: '2026-12-01', to: '2026-12-05', ...ENDED },
        { name: 'นายสมมติ หลานดูแล', from: '2026-10-10', to: '2026-11-30', ...ENDED },
      ],
      noCaregiverHistory: [{ from: '2026-09-01', to: '2026-10-01', ...ENDED }],
    });
    renderPage();

    const care = await sectionTitled('เครือข่ายผู้ดูแล');
    expect(within(care).getByText('ประวัติเครือข่ายผู้ดูแล (4)')).toBeVisible();
    expect(within(care).getByText(/นายสมมติ หลานดูแล \(ญาติ\)/)).not.toBeVisible();
    expect(await historyLines(care, 'ประวัติเครือข่ายผู้ดูแล (4)')).toEqual([
      // By when each ended, whatever it was: one story, the latest first.
      'ผู้ดูแลหลัก: นางสมมติ ป้าดูแล 1 ธ.ค. 2569 – 5 ธ.ค. 2569 · บันทึก 15 ธ.ค. 2569 โดย สมชาย ทดสอบ',
      'ผู้ดูแลหลัก: นายสมมติ หลานดูแล 10 ต.ค. 2569 – 30 พ.ย. 2569 · บันทึก 15 ธ.ค. 2569 โดย สมชาย ทดสอบ',
      'นายสมมติ หลานดูแล (ญาติ) 1 ต.ค. 2569 – 30 พ.ย. 2569 · บันทึก 15 ธ.ค. 2569 โดย สมชาย ทดสอบ',
      'ไม่มีผู้ดูแล 1 ก.ย. 2569 – 1 ต.ค. 2569 · บันทึก 15 ธ.ค. 2569 โดย สมชาย ทดสอบ',
    ]);
  });

  it('shows the devices used before and when there was none', async () => {
    serve({
      ...PERSON,
      deviceHistory: [
        { device: 'suction_machine', from: '2026-10-01', to: '2026-11-15', ...ENDED },
      ],
      noDeviceHistory: [{ from: '2026-09-01', to: '2026-10-01', ...ENDED }],
    });
    renderPage();

    expect(await historyLines(await sectionTitled('สุขภาพ'), 'ประวัติอุปกรณ์การแพทย์ (2)')).toEqual([
      'เครื่องดูดเสมหะ 1 ต.ค. 2569 – 15 พ.ย. 2569 · บันทึก 15 ธ.ค. 2569 โดย สมชาย ทดสอบ',
      'ไม่พึ่งพาอุปกรณ์การแพทย์ 1 ก.ย. 2569 – 1 ต.ค. 2569 · บันทึก 15 ธ.ค. 2569 โดย สมชาย ทดสอบ',
    ]);
  });

  it('shows where the Person lived before, and what a Dwelling Correction replaced', async () => {
    serve({
      ...PERSON,
      residenceHistory: {
        earlier: [
          {
            address: { ...ADDRESS, houseNumber: '7' },
            from: '2026-01-01',
            to: '2026-12-13',
            ...ENDED,
          },
        ],
        corrections: [{ before: { ...ADDRESS, houseNumber: '12' }, ...ENDED }],
      },
    });
    renderPage();

    expect(await historyLines(await sectionTitled('ที่อยู่อาศัย'), 'ประวัติที่อยู่อาศัย (2)')).toEqual([
      '7 บ้านทดสอบเหนือ ม.1 ต.ตำบลสมมติหนึ่ง 1 ม.ค. 2569 – 13 ธ.ค. 2569 · บันทึก 15 ธ.ค. 2569 โดย สมชาย ทดสอบ',
      'ก่อนแก้ไข: 12 บ้านทดสอบเหนือ ม.1 ต.ตำบลสมมติหนึ่ง · แก้ไข 15 ธ.ค. 2569 โดย สมชาย ทดสอบ',
    ]);
  });

  it("keeps the Person's own numbers with their identity, and a member's with the Care Network", async () => {
    const number = { from: '2026-01-01', to: '2026-12-01', ...ENDED };
    serve({
      ...PERSON,
      contactNumberHistory: [
        { memberName: null, number: '0810000001', ...number },
        { memberName: 'นายสมมติ หลานดูแล', number: '0810000002', ...number },
      ],
    });
    renderPage();

    const when = '1 ม.ค. 2569 – 1 ธ.ค. 2569 · บันทึก 15 ธ.ค. 2569 โดย สมชาย ทดสอบ';
    expect(await historyLines(await sectionTitled('ตัวตน'), 'ประวัติเบอร์ติดต่อ (1)')).toEqual([
      `081-000-0001 ${when}`,
    ]);
    expect(await historyLines(await sectionTitled('เครือข่ายผู้ดูแล'), 'ประวัติเครือข่ายผู้ดูแล (1)')).toEqual([
      `เบอร์ 081-000-0002 ของ นายสมมติ หลานดูแล ${when}`,
    ]);
  });

  it('shows the memberships that ended', async () => {
    serve({
      ...PERSON,
      memberships: {
        ...PERSON.memberships,
        earlier: [
          { vulnerabilityGroup: 'home_bound', from: '2026-12-10', to: '2026-12-12', ...ENDED },
        ],
      },
    });
    renderPage();

    expect(await historyLines(await sectionTitled('กลุ่มเปราะบาง'), 'ประวัติกลุ่มเปราะบาง (1)')).toEqual([
      'ติดบ้าน 10 ธ.ค. 2569 – 12 ธ.ค. 2569 · บันทึก 15 ธ.ค. 2569 โดย สมชาย ทดสอบ',
    ]);
  });

  it('offers no history where there is none', async () => {
    serve();
    renderPage();

    await sectionTitled('ตัวตน');
    expect(screen.queryByText(/^ประวัติ/)).not.toBeInTheDocument();
  });
});

describe('the responsible units (#1 story 96; 9GotStory/care-map#161)', () => {
  it('shows the Primary Responsible Unit with who assigned it and why, the units that support, and each earlier period on one dated line', async () => {
    serve({
      ...PERSON,
      supportingUnits: {
        current: [{ ...UNIT_TWO, from: '2026-12-14', recorded: RECORDED }],
        earlier: [
          {
            serviceUnitId: 'SU-SYN-03',
            name: 'รพ.สต.ทดสอบสาม',
            from: '2026-11-01',
            to: '2026-12-01',
            recorded: RECORDED,
            ended: LATER,
          },
        ],
      },
      careHistory: [
        {
          responsibleUnit: { kind: 'unit', ...UNIT_ONE },
          from: LATER.at,
          to: null,
          recordedBy: LATER.by,
          reason: 'ยืนยันว่าดูแลอยู่',
        },
        {
          responsibleUnit: { kind: 'unassigned' },
          from: RECORDED.at,
          to: LATER.at,
          recordedBy: RECORDED.by,
          reason: null,
        },
      ],
    });
    renderPage();

    const units = await sectionTitled('หน่วยรับผิดชอบ');
    // The head of the page is the one place that names it, with since when, by whom and why (#112).
    const header = screen.getByRole('heading', { level: 1 }).closest('header')!;
    expect(textOf(header)).toContain(
      'หน่วยบริการหลักที่รับผิดชอบ: รพ.สต.ทดสอบหนึ่ง ตั้งแต่ 15 ธ.ค. 2569 · กำหนดโดย สมชาย ทดสอบ · เหตุผล: ยืนยันว่าดูแลอยู่',
    );
    expect(screen.getAllByText(/รพ\.สต\.ทดสอบหนึ่ง/)).toHaveLength(1);
    expect(units).not.toHaveTextContent('หน่วยบริการหลักที่รับผิดชอบ');
    expect(
      within(within(units).getByRole('list', { name: 'หน่วยบริการร่วมดูแล' }))
        .getAllByRole('listitem')
        .map(textOf),
    ).toEqual(['สสช.ทดสอบสอง ตั้งแต่ 14 ธ.ค. 2569 · บันทึก 13 ธ.ค. 2569 โดย สมศรี ทดสอบ']);
    expect(await historyLines(units, 'ประวัติหน่วยรับผิดชอบ (2)')).toEqual([
      'ยังไม่มีหน่วยรับผิดชอบ 13 ธ.ค. 2569 – 15 ธ.ค. 2569 · กำหนดโดย สมศรี ทดสอบ',
      'ร่วมดูแล: รพ.สต.ทดสอบสาม 1 พ.ย. 2569 – 1 ธ.ค. 2569 · บันทึก 15 ธ.ค. 2569 โดย สมชาย ทดสอบ',
    ]);
  });

  it('says plainly that no unit supports, and offers no way to add one', async () => {
    serve();
    renderPage();

    const units = await sectionTitled('หน่วยรับผิดชอบ');
    expect(within(units).getByText('ไม่มีหน่วยบริการร่วมดูแลที่บันทึกไว้')).toBeVisible();
    expect(within(units).queryByRole('button')).not.toBeInTheDocument();
  });
});

const PENDING_TRANSFER = {
  kind: 'transfer_request',
  requestingUnit: UNIT_ONE,
  receivingUnit: UNIT_TWO,
  reason: 'ย้ายไปอยู่กับลูก',
  opened: LATER,
  handle: null as string | null,
  withdrawal: null as string | null,
};

describe('what waits for the District Health Office (#1 story 95)', () => {
  it.each([
    ['opens from the page for the office, by a handle the browser never sends', 'item-1', 1],
    ['is only said to whoever does not decide it', null, 0],
  ])('%s', async (_what, handle, links) => {
    serve({
      ...PERSON,
      openItems: [
        {
          kind: 'data_quality_review',
          itemType: 'village_location_mismatch',
          ownerModuleId: 'registry',
          subjectKind: 'dwelling',
          origin: 'automatic_check',
          handle,
          opened: RECORDED,
        },
      ],
    });
    renderPage();

    const panel = await screen.findByRole('region', { name: 'เรื่องที่รอ สสอ.' });
    const opens = within(panel).queryAllByRole('link', { name: 'เปิดรายการนี้' });
    expect(opens.map((link) => link.getAttribute('href'))).toEqual(
      links === 1 ? ['/district-work?tab=data-quality#item-1'] : [],
    );
  });

  it('lists each open item with when it opened, a pending Transfer apart from data quality', async () => {
    serve({
      ...PERSON,
      responsibleUnit: { kind: 'unassigned' },
      openItems: [
        { kind: 'unassigned', opened: RECORDED },
        {
          kind: 'data_quality_review',
          itemType: 'village_location_mismatch',
          ownerModuleId: 'registry',
          subjectKind: 'dwelling',
          origin: 'automatic_check',
          handle: null,
          opened: { at: '2026-12-14T03:00:00.000Z', by: 'สมศรี ทดสอบ' },
        },
        {
          // Another Module's type of the same name is never given the registry's words (#55).
          kind: 'data_quality_review',
          itemType: 'village_location_mismatch',
          ownerModuleId: 'another',
          subjectKind: 'person',
          origin: 'unit_report',
          handle: null,
          opened: { at: '2026-12-14T03:00:00.000Z', by: 'สมศรี ทดสอบ' },
        },
        PENDING_TRANSFER,
      ],
    });
    renderPage();

    const panel = await screen.findByRole('region', { name: 'เรื่องที่รอ สสอ.' });
    const items = within(panel).getAllByRole('listitem');
    expect(items.map(textOf)).toEqual([
      'ยังไม่มีหน่วยรับผิดชอบ ตั้งแต่ 13 ธ.ค. 2569 โดย สมศรี ทดสอบ',
      // A check found it: whoever saved the record is never said to have reported it.
      'พิกัดไม่ตรงตำบล รอ สสอ. ทบทวน ระบบตรวจพบเมื่อ 14 ธ.ค. 2569 จากข้อมูลที่ สมศรี ทดสอบ บันทึก',
      'ข้อมูลของคนนี้รอ สสอ. ทบทวน หน่วยแจ้งเมื่อ 14 ธ.ค. 2569 โดย สมศรี ทดสอบ',
      'ขอโอนไป สสช.ทดสอบสอง · รอ สสอ. ตัดสิน เหตุผล: ย้ายไปอยู่กับลูก รพ.สต.ทดสอบหนึ่ง ขอเมื่อ 15 ธ.ค. 2569 โดย สมชาย ทดสอบ',
    ]);
  });

  it.each([
    ['opens in the queue for the office, by a handle the browser never sends', 'ask-1', 1],
    ['is only said to a unit, which does not decide it', null, 0],
  ])('a Transfer request %s', async (_what, handle, links) => {
    serve({ ...PERSON, openItems: [{ ...PENDING_TRANSFER, handle }] });
    renderPage();

    const panel = await screen.findByRole('region', { name: 'เรื่องที่รอ สสอ.' });
    expect(
      within(panel)
        .queryAllByRole('link', { name: 'เปิดรายการนี้' })
        .map((link) => link.getAttribute('href')),
    ).toEqual(links === 1 ? ['/district-work?tab=transfers#ask-1'] : []);
  });

  it('is absent when nothing waits', async () => {
    serve();
    renderPage();

    await sectionTitled('ตัวตน');
    expect(screen.queryByRole('region', { name: 'เรื่องที่รอ สสอ.' })).not.toBeInTheDocument();
  });

  it('says in the responsible units too that a Transfer waits, where the request was made', async () => {
    serve({ ...PERSON, openItems: [PENDING_TRANSFER] });
    renderPage();

    const units = await sectionTitled('หน่วยรับผิดชอบ');
    expect(within(units).getByText('ขอโอนไป สสช.ทดสอบสอง · รอ สสอ. ตัดสิน')).toBeVisible();
  });
});

const TRANSFER_PATH = `${PERSON_PATH}/transfer-request`;
const OPTIONS = {
  subdistricts: [],
  serviceUnits: [
    { ...UNIT_ONE, kind: 'health_promoting_hospital' },
    { ...UNIT_TWO, kind: 'community_health_station' },
  ],
};
const REQUESTABLE = { ...PERSON, canRequestTransfer: true };

/** Serves the page with the Transfer request open to this reader. */
const serveRequestable = (answer: () => Response, after: unknown = REQUESTABLE) => {
  let sent = false;
  return serve(REQUESTABLE, (call) => {
    if (call.path === '/api/modules/registry/registration-options') return Response.json(OPTIONS);
    if (call.path === TRANSFER_PATH) {
      sent = true;
      return answer();
    }
    if (call.path === PERSON_PATH && sent) return Response.json({ person: after });
    return undefined;
  });
};

async function openTransferForm() {
  const units = await sectionTitled('หน่วยรับผิดชอบ');
  await userEvent.click(within(units).getByRole('button', { name: 'ขอโอนความรับผิดชอบ…' }));
  return within(units).findByRole('form', { name: 'ขอโอนความรับผิดชอบ' });
}

describe('requesting a Transfer (#1 story 96)', () => {
  it('sends the receiving unit and the reason, then shows the request as waiting', async () => {
    const calls = serveRequestable(() => Response.json({ requested: true }, { status: 201 }), {
      ...PERSON,
      openItems: [PENDING_TRANSFER],
    });
    renderPage();

    const form = await openTransferForm();
    // Said before it is sent: nothing changes until the office decides (GLOSSARY: Transfer).
    expect(form).toHaveTextContent('ระหว่างรอ สสอ. ตัดสิน หน่วยบริการหลักที่รับผิดชอบยังเป็น รพ.สต.ทดสอบหนึ่ง');
    // Nor is what an approval takes from the unit that asks left for it to find out.
    expect(form).toHaveTextContent('ถ้า สสอ. อนุมัติ หน่วยของคุณจะเปิดหน้าบุคคลนี้ไม่ได้อีก');
    const receiving = await within(form).findByLabelText('หน่วยที่จะรับดูแลต่อ');
    // The unit that has them already cannot receive them.
    expect(within(receiving).getAllByRole('option').map(textOf)).toEqual([
      'เลือกหน่วย',
      'สสช.ทดสอบสอง',
    ]);
    await userEvent.selectOptions(receiving, 'สสช.ทดสอบสอง');
    await userEvent.type(within(form).getByLabelText('เหตุผล'), ' ย้ายไปอยู่กับลูก ');
    await userEvent.click(within(form).getByRole('button', { name: 'ส่งคำขอโอน' }));

    const notice = (await screen.findByText('ส่งคำขอโอนให้ สสอ. แล้ว')).closest('[role="status"]');
    await waitFor(() => expect(notice).toHaveFocus());
    expect(calls.find((call) => call.method === 'POST')).toMatchObject({
      path: TRANSFER_PATH,
      body: { receivingUnitId: 'SU-SYN-02', reason: 'ย้ายไปอยู่กับลูก' },
    });
    expect(screen.getByRole('region', { name: 'เรื่องที่รอ สสอ.' })).toHaveTextContent(
      'ขอโอนไป สสช.ทดสอบสอง',
    );
    expect(screen.queryByRole('button', { name: 'ขอโอนความรับผิดชอบ…' })).not.toBeInTheDocument();
  });

  it('says that it was sent also when the page cannot be read again', async () => {
    let sent = false;
    serve(REQUESTABLE, (call) => {
      if (call.path === '/api/modules/registry/registration-options') return Response.json(OPTIONS);
      if (call.path === TRANSFER_PATH) {
        sent = true;
        return Response.json({ requested: true }, { status: 201 });
      }
      return call.path === PERSON_PATH && sent ? new Response(null, { status: 503 }) : undefined;
    });
    renderPage();

    await transferTo(await openTransferForm(), 'สสช.ทดสอบสอง', 'ย้ายไปอยู่กับลูก', 'ส่งคำขอโอน');

    expect(await screen.findByText('ส่งคำขอโอนให้ สสอ. แล้ว')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'ขอโอนความรับผิดชอบ…' })).not.toBeInTheDocument();
  });

  it('names what is missing and sends nothing', async () => {
    const calls = serveRequestable(() => Response.json({}));
    renderPage();

    const form = await openTransferForm();
    const receiving = await within(form).findByLabelText('หน่วยที่จะรับดูแลต่อ');
    await userEvent.click(within(form).getByRole('button', { name: 'ส่งคำขอโอน' }));

    expect(receiving).toHaveAccessibleDescription('เลือกหน่วยที่จะรับดูแลต่อ');
    expect(receiving).toHaveFocus();
    expect(within(form).getByLabelText('เหตุผล')).toHaveAccessibleDescription('ระบุเหตุผลที่ขอโอน');
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('says plainly why it was refused, and keeps what was entered', async () => {
    serveRequestable(() =>
      Response.json({ error: { code: 'TRANSFER_PENDING', message: 'x' } }, { status: 409 }),
    );
    renderPage();

    const form = await openTransferForm();
    await userEvent.selectOptions(
      await within(form).findByLabelText('หน่วยที่จะรับดูแลต่อ'),
      'สสช.ทดสอบสอง',
    );
    await userEvent.type(within(form).getByLabelText('เหตุผล'), 'ย้ายไปอยู่กับลูก');
    await userEvent.click(within(form).getByRole('button', { name: 'ส่งคำขอโอน' }));

    expect(await within(form).findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(
      'มีคำขอโอนของคนนี้รอ สสอ. ตัดสินอยู่แล้ว',
    );
    expect(within(form).getByLabelText('เหตุผล')).toHaveValue('ย้ายไปอยู่กับลูก');
  });

  it('gives the keyboard back to its button when cancelled, and is absent for a reader who may not ask', async () => {
    serveRequestable(() => Response.json({}));
    const page = renderPage();

    const form = await openTransferForm();
    await userEvent.click(within(form).getByRole('button', { name: 'ยกเลิก' }));
    expect(screen.getByRole('button', { name: 'ขอโอนความรับผิดชอบ…' })).toHaveFocus();

    page.unmount();
    vi.restoreAllMocks();
    serve();
    renderPage();
    await sectionTitled('หน่วยรับผิดชอบ');
    expect(screen.queryByRole('button', { name: /ขอโอน/ })).not.toBeInTheDocument();
  });
});

const WITHDRAWAL_PATH = '/api/modules/registry/transfer-requests/own-1/withdrawal';
const WAITING = { ...PERSON, openItems: [{ ...PENDING_TRANSFER, withdrawal: 'own-1' }] };

/** Serves the page to the unit that asked, with its request waiting until it is withdrawn. */
const serveWaiting = (answer: () => Response) => {
  let sent = false;
  return serve(WAITING, (call) => {
    if (call.path === '/api/modules/registry/registration-options') return Response.json(OPTIONS);
    if (call.path === WITHDRAWAL_PATH) {
      const answered = answer();
      sent = answered.ok;
      return answered;
    }
    if (call.path === PERSON_PATH && sent) return Response.json({ person: REQUESTABLE });
    return undefined;
  });
};

async function openWithdrawal() {
  const units = await sectionTitled('หน่วยรับผิดชอบ');
  await userEvent.click(within(units).getByRole('button', { name: 'ถอนคำขอ…' }));
  return within(units).findByRole('form', { name: 'ถอนคำขอโอน' });
}

describe('withdrawing a Transfer request (Spec #4 story 110)', () => {
  it('sends the reason, says it is withdrawn, and offers to ask again', async () => {
    const calls = serveWaiting(() => Response.json({ decided: true }));
    renderPage();

    const form = await openWithdrawal();
    expect(within(form).getByRole('heading', { name: 'ถอนคำขอโอน' })).toHaveFocus();
    expect(within(form).getByRole('button', { name: 'ถอนคำขอ' })).toHaveAccessibleDescription(
      'สสอ. จะไม่ตัดสินคำขอนี้อีก และหน่วยที่รับผิดชอบไม่เปลี่ยน',
    );
    await userEvent.type(within(form).getByLabelText('เหตุผลที่ถอน'), ' ครอบครัวยังไม่ย้าย ');
    await userEvent.click(within(form).getByRole('button', { name: 'ถอนคำขอ' }));

    const notice = (await screen.findByText('ถอนคำขอโอนแล้ว')).closest('[role="status"]');
    await waitFor(() => expect(notice).toHaveFocus());
    expect(calls.find((call) => call.method === 'POST')).toMatchObject({
      path: WITHDRAWAL_PATH,
      body: { reason: 'ครอบครัวยังไม่ย้าย' },
    });
    expect(screen.queryByText(/รอ สสอ. ตัดสิน/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ขอโอนความรับผิดชอบ…' })).toBeVisible();
  });

  it('says so also when the page cannot be read again', async () => {
    let sent = false;
    serve(WAITING, (call) => {
      if (call.path === WITHDRAWAL_PATH) {
        sent = true;
        return Response.json({ decided: true });
      }
      return call.path === PERSON_PATH && sent ? new Response(null, { status: 503 }) : undefined;
    });
    renderPage();

    const form = await openWithdrawal();
    await userEvent.type(within(form).getByLabelText('เหตุผลที่ถอน'), 'ครอบครัวยังไม่ย้าย');
    await userEvent.click(within(form).getByRole('button', { name: 'ถอนคำขอ' }));

    expect(await screen.findByText('ถอนคำขอโอนแล้ว')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'ถอนคำขอ' })).not.toBeInTheDocument();
  });

  it('asks for the reason and sends nothing without one', async () => {
    const calls = serveWaiting(() => Response.json({}));
    renderPage();

    const form = await openWithdrawal();
    await userEvent.click(within(form).getByRole('button', { name: 'ถอนคำขอ' }));

    const reason = within(form).getByLabelText('เหตุผลที่ถอน');
    expect(reason).toHaveAccessibleDescription('ระบุเหตุผลที่ถอน');
    expect(reason).toHaveFocus();
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('says when the office decided first, and where to read what became of it', async () => {
    serveWaiting(() =>
      Response.json({ error: { code: 'ITEM_ALREADY_DECIDED', message: 'x' } }, { status: 409 }),
    );
    renderPage();

    const form = await openWithdrawal();
    await userEvent.type(within(form).getByLabelText('เหตุผลที่ถอน'), 'ครอบครัวยังไม่ย้าย');
    await userEvent.click(within(form).getByRole('button', { name: 'ถอนคำขอ' }));

    // Nothing is left to correct, so it is not told that it may try again.
    expect(textOf(await within(form).findByRole('group', { name: 'ยังไม่ได้ถอนคำขอ' }))).toBe(
      'ยังไม่ได้ถอนคำขอคำขอนี้สิ้นสุดไปก่อนแล้ว ดูผลที่ “คำขอโอนของหน่วย”',
    );
    expect(within(form).getByLabelText('เหตุผลที่ถอน')).toHaveValue('ครอบครัวยังไม่ย้าย');
  });

  it('gives the keyboard back when it is not withdrawn, and is not offered to anyone else', async () => {
    serveWaiting(() => Response.json({}));
    const page = renderPage();

    const form = await openWithdrawal();
    await userEvent.click(within(form).getByRole('button', { name: 'เก็บคำขอไว้' }));
    expect(screen.getByRole('button', { name: 'ถอนคำขอ…' })).toHaveFocus();

    page.unmount();
    vi.restoreAllMocks();
    serve({ ...PERSON, openItems: [PENDING_TRANSFER] });
    renderPage();
    await sectionTitled('หน่วยรับผิดชอบ');
    expect(screen.queryByRole('button', { name: 'ถอนคำขอ…' })).not.toBeInTheDocument();
  });

  it('no longer says that a request was sent once that same request is withdrawn', async () => {
    let pending = false;
    let asked = false;
    serve(REQUESTABLE, (call) => {
      if (call.path === '/api/modules/registry/registration-options') return Response.json(OPTIONS);
      if (call.path === TRANSFER_PATH) {
        pending = asked = true;
        return Response.json({ requested: true }, { status: 201 });
      }
      if (call.path === WITHDRAWAL_PATH) {
        pending = false;
        return Response.json({ decided: true });
      }
      if (call.path === PERSON_PATH && asked) {
        return Response.json({ person: pending ? WAITING : REQUESTABLE });
      }
      return undefined;
    });
    renderPage();
    const asking = await openTransferForm();
    await transferTo(asking, 'สสช.ทดสอบสอง', 'ย้ายไปอยู่กับลูก', 'ส่งคำขอโอน');
    await screen.findByText('ส่งคำขอโอนให้ สสอ. แล้ว');

    const form = await openWithdrawal();
    await userEvent.type(within(form).getByLabelText('เหตุผลที่ถอน'), 'ครอบครัวยังไม่ย้าย');
    await userEvent.click(within(form).getByRole('button', { name: 'ถอนคำขอ' }));

    expect(await screen.findByText('ถอนคำขอโอนแล้ว')).toBeVisible();
    expect(screen.queryByText('ส่งคำขอโอนให้ สสอ. แล้ว')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ขอโอนความรับผิดชอบ…' })).toBeVisible();
  });
});

describe('a Transfer request of a unit that reaches the Person no longer', () => {
  it('is refused with the way that remains: the office, outside the system', async () => {
    serveRequestable(() =>
      Response.json({ error: { code: 'PERSON_NOT_FOUND', message: 'x' } }, { status: 404 }),
    );
    renderPage();

    const form = await openTransferForm();
    await userEvent.selectOptions(
      await within(form).findByLabelText('หน่วยที่จะรับดูแลต่อ'),
      'สสช.ทดสอบสอง',
    );
    await userEvent.type(within(form).getByLabelText('เหตุผล'), 'ย้ายไปอยู่กับลูก');
    await userEvent.click(within(form).getByRole('button', { name: 'ส่งคำขอโอน' }));

    expect(await within(form).findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(
      'ติดต่อ สสอ. โดยตรง',
    );
  });
});

const DIRECT_PATH = `${PERSON_PATH}/transfer`;
const TRANSFERABLE = { ...PERSON, canTransfer: true };

/** Serves the page to the office, which may transfer the Person itself. */
const serveTransferable = (answer: () => Response) => {
  let sent = false;
  return serve(TRANSFERABLE, (call) => {
    if (call.path === '/api/modules/registry/registration-options') return Response.json(OPTIONS);
    if (call.path === DIRECT_PATH) {
      const response = answer();
      sent = response.ok;
      return response;
    }
    if (call.path === PERSON_PATH && sent) {
      return Response.json({
        person: { ...TRANSFERABLE, responsibleUnit: { kind: 'unit', ...UNIT_TWO } },
      });
    }
    return undefined;
  });
};

async function openDirectForm() {
  const units = await sectionTitled('หน่วยรับผิดชอบ');
  await userEvent.click(within(units).getByRole('button', { name: 'โอนความรับผิดชอบ…' }));
  return within(units).findByRole('form', { name: 'โอนความรับผิดชอบ' });
}

async function transferTo(
  form: HTMLElement,
  unit: string,
  reason: string,
  submit = 'โอนความรับผิดชอบ',
) {
  await userEvent.selectOptions(await within(form).findByLabelText('หน่วยที่จะรับดูแลต่อ'), unit);
  await userEvent.type(within(form).getByLabelText('เหตุผล'), reason);
  await userEvent.click(within(form).getByRole('button', { name: submit }));
}

describe('the office transferring a Person itself (Spec #4 story 114)', () => {
  it('says that it takes effect at once, sends the unit and the reason, then shows the new unit', async () => {
    const calls = serveTransferable(() => Response.json({ transferred: true }));
    renderPage();

    const form = await openDirectForm();
    expect(form).toHaveTextContent('มีผลทันที');
    expect(form).toHaveTextContent('รพ.สต.ทดสอบหนึ่ง จะเปิดหน้าบุคคลนี้ไม่ได้อีก');
    await transferTo(form, 'สสช.ทดสอบสอง', ' ตกลงกันทั้งสองหน่วยแล้ว ');

    const notice = (await screen.findByText('โอนไป สสช.ทดสอบสอง แล้ว')).closest('[role="status"]');
    await waitFor(() => expect(notice).toHaveFocus());
    expect(calls.filter((call) => call.method === 'POST')).toEqual([
      {
        method: 'POST',
        path: DIRECT_PATH,
        body: { receivingUnitId: 'SU-SYN-02', reason: 'ตกลงกันทั้งสองหน่วยแล้ว' },
      },
    ]);
    expect(screen.getAllByText('สสช.ทดสอบสอง').length).toBeGreaterThan(0);
  });

  it('sends nothing without a reason', async () => {
    const calls = serveTransferable(() => Response.json({}));
    renderPage();

    const form = await openDirectForm();
    await transferTo(form, 'สสช.ทดสอบสอง', '   ');

    expect(within(form).getByLabelText('เหตุผล')).toHaveFocus();
    expect(within(form).getByLabelText('เหตุผล')).toHaveAccessibleDescription('ระบุเหตุผลที่โอน');
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it.each([
    [409, 'TRANSFER_PENDING', 'ตัดสินคำขอนั้นก่อน'],
    [409, 'PERSON_NOT_ACTIVE', 'สถานะของคนนี้ไม่ใช่ “อยู่ในทะเบียน”'],
    [409, 'RESPONSIBLE_UNIT_CHANGED', 'หน่วยบริการหลักที่รับผิดชอบเพิ่งเปลี่ยน'],
  ])('says plainly why it was refused: %i %s', async (status, code, said) => {
    serveTransferable(() => Response.json({ error: { code, message: 'x' } }, { status }));
    renderPage();

    const form = await openDirectForm();
    await transferTo(form, 'สสช.ทดสอบสอง', 'ตกลงกันแล้ว');

    expect(await within(form).findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(said);
    expect(within(form).getByLabelText('เหตุผล')).toHaveValue('ตกลงกันแล้ว');
  });

  it('names the unit chosen in what it will do', async () => {
    serveTransferable(() => Response.json({}));
    renderPage();

    const form = await openDirectForm();
    await userEvent.selectOptions(
      await within(form).findByLabelText('หน่วยที่จะรับดูแลต่อ'),
      'สสช.ทดสอบสอง',
    );

    expect(form).toHaveTextContent('สสช.ทดสอบสอง จะเป็นหน่วยบริการหลักที่รับผิดชอบ');
  });

  it('is not offered to a reader who may not', async () => {
    serve();
    renderPage();
    await sectionTitled('หน่วยรับผิดชอบ');
    expect(screen.queryByRole('button', { name: /โอนความรับผิดชอบ/ })).not.toBeInTheDocument();
  });
});

const EXAMPLE_SECTION = '/api/modules/example/people/handle-one/section';

/** The test-only example Module's section (OI-40): its own route, and nothing for a Person not enrolled. */
function ExampleSection({ handle }: { handle: string }) {
  const { data, isError } = useQuery({
    queryKey: ['example', handle],
    queryFn: async () => {
      const response = await fetch(`/api/modules/example/people/${handle}/section`);
      if (!response.ok) throw new Error('unread');
      return (await response.json()) as { section: { note: string } | null };
    },
  });
  if (isError) return <p>โหลดส่วนของโมดูลตัวอย่างไม่สำเร็จ</p>;
  if (!data?.section) return null;
  return (
    <section aria-label="โมดูลตัวอย่าง">
      <h2>โมดูลตัวอย่าง</h2>
      <p>{data.section.note}</p>
    </section>
  );
}

const exampleFrontend: FrontendModuleManifest = {
  moduleId: moduleIdSchema.parse('example'),
  navigation: [],
  routes: [],
  homeTiles: [],
  personPageSections: [
    {
      key: 'example',
      section: ({ handle }) => <ExampleSection handle={handle} />,
      roles: ['service_unit_staff'],
    },
  ],
};

describe('the sections Activated Modules add (#1 story 94; ADR-0013)', () => {
  const WITH_EXAMPLE = { ...ME, activatedModules: ['registry', 'example'] };
  const MODULES = [registryFrontend, exampleFrontend];
  const enrolled = (call: Call) =>
    call.path === EXAMPLE_SECTION ? Response.json({ section: { note: 'ติดตามทุกเดือน' } }) : undefined;

  it('come after the registry sections, for a Person enrolled in the Module', async () => {
    serve(PERSON, enrolled, WITH_EXAMPLE);
    renderPage(MODULES);

    expect(await sectionTitled('โมดูลตัวอย่าง')).toHaveTextContent('ติดตามทุกเดือน');
    const titles = screen.getAllByRole('heading', { level: 2 }).map((title) => title.textContent);
    expect(titles.slice(-2)).toEqual(['หน่วยรับผิดชอบ', 'โมดูลตัวอย่าง']);
  });

  it('are neither shown nor asked for while the Module is not Activated, or for a role it is not for', async () => {
    const office = { ...WITH_EXAMPLE, roles: [{ role: 'district_health_office_staff' }] };
    for (const me of [ME, office]) {
      const calls = serve(PERSON, enrolled, me);
      const page = renderPage(MODULES);
      await sectionTitled('หน่วยรับผิดชอบ');
      expect(screen.queryByRole('region', { name: 'โมดูลตัวอย่าง' })).not.toBeInTheDocument();
      expect(calls.map((call) => call.path)).not.toContain(EXAMPLE_SECTION);
      page.unmount();
      vi.restoreAllMocks();
    }
  });

  it('leave the registry sections standing when one cannot be read', async () => {
    serve(
      PERSON,
      (call) => (call.path === EXAMPLE_SECTION ? Response.json({}, { status: 500 }) : undefined),
      WITH_EXAMPLE,
    );
    renderPage(MODULES);

    expect(await screen.findByText('โหลดส่วนของโมดูลตัวอย่างไม่สำเร็จ')).toBeVisible();
    expect(await sectionTitled('หน่วยรับผิดชอบ')).toBeVisible();
  });
});
