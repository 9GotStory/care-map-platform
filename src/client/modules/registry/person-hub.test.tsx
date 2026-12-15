import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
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
) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, 'https://caremap.test');
    if (url.pathname === '/api/me') return Response.json(ME);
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

function renderPage(state?: object) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[{ pathname: '/person', hash: '#handle-one', state }]}>
        <App />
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
      within(identity).getByText(/^บันทึกแล้วบางส่วน · ล่าสุด 15 ธ\.ค\. 2569 โดย สมชาย ทดสอบ$/),
    ).toBeVisible();
    expect(within(identity).getByText('ไม่ทราบ: เพศ, วันเกิด')).toBeVisible();
    expect(within(identity).getByText('ยังไม่บันทึก: เบอร์ติดต่อ')).toBeVisible();
    expect(
      within(await sectionTitled('ที่อยู่อาศัย')).getByText(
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
        { name: 'นายสมมติ หลานดูแล', from: '2026-10-10', to: '2026-11-30', ...ENDED },
      ],
      noCaregiverHistory: [{ from: '2026-09-01', to: '2026-10-01', ...ENDED }],
    });
    renderPage();

    const care = await sectionTitled('เครือข่ายผู้ดูแล');
    expect(within(care).getByText('ประวัติเครือข่ายผู้ดูแล (3)')).toBeVisible();
    expect(within(care).getByText(/นายสมมติ หลานดูแล \(ญาติ\)/)).not.toBeVisible();
    expect(await historyLines(care, 'ประวัติเครือข่ายผู้ดูแล (3)')).toEqual([
      'นายสมมติ หลานดูแล (ญาติ) 1 ต.ค. 2569 – 30 พ.ย. 2569 · บันทึก 15 ธ.ค. 2569 โดย สมชาย ทดสอบ',
      'ผู้ดูแลหลัก: นายสมมติ หลานดูแล 10 ต.ค. 2569 – 30 พ.ย. 2569 · บันทึก 15 ธ.ค. 2569 โดย สมชาย ทดสอบ',
      'ไม่มีผู้ดูแล 1 ก.ย. 2569 – 1 ต.ค. 2569 · บันทึก 15 ธ.ค. 2569 โดย สมชาย ทดสอบ',
    ]);
    // An established fact that ended, never a gap in the data (Third Language Rule).
    expect(within(care).getByText('ไม่มีผู้ดูแล')).not.toHaveClass('text-dq');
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

  it('shows the numbers no longer used, and whose they were', async () => {
    serve({
      ...PERSON,
      contactNumberHistory: [
        { memberName: null, number: '0810000001', from: '2026-01-01', to: '2026-12-01', ...ENDED },
        {
          memberName: 'นายสมมติ หลานดูแล',
          number: '0810000002',
          from: '2026-01-01',
          to: '2026-12-01',
          ...ENDED,
        },
      ],
    });
    renderPage();

    expect(await historyLines(await sectionTitled('ตัวตน'), 'ประวัติเบอร์ติดต่อ (2)')).toEqual([
      '081-000-0001 1 ม.ค. 2569 – 1 ธ.ค. 2569 · บันทึก 15 ธ.ค. 2569 โดย สมชาย ทดสอบ',
      '081-000-0002 ของ นายสมมติ หลานดูแล 1 ม.ค. 2569 – 1 ธ.ค. 2569 · บันทึก 15 ธ.ค. 2569 โดย สมชาย ทดสอบ',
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
    expect(textOf(units)).toContain(
      'หน่วยบริการหลักที่รับผิดชอบ: รพ.สต.ทดสอบหนึ่ง ตั้งแต่ 15 ธ.ค. 2569 · โดย สมชาย ทดสอบ · เหตุผล: ยืนยันว่าดูแลอยู่',
    );
    expect(
      within(within(units).getByRole('list', { name: 'หน่วยบริการร่วมดูแล' }))
        .getAllByRole('listitem')
        .map(textOf),
    ).toEqual(['สสช.ทดสอบสอง ตั้งแต่ 14 ธ.ค. 2569 · บันทึก 13 ธ.ค. 2569 โดย สมศรี ทดสอบ']);
    expect(await historyLines(units, 'ประวัติหน่วยรับผิดชอบ (2)')).toEqual([
      'ยังไม่มีหน่วยรับผิดชอบ 13 ธ.ค. 2569 – 15 ธ.ค. 2569 · โดย สมศรี ทดสอบ',
      'ร่วมดูแล: รพ.สต.ทดสอบสาม 1 พ.ย. 2569 – 1 ธ.ค. 2569 · บันทึก 15 ธ.ค. 2569 โดย สมชาย ทดสอบ',
    ]);
    // Unassigned is the data-quality tag wherever it is said, an earlier period included.
    expect(within(units).getByText('ยังไม่มีหน่วยรับผิดชอบ')).toHaveClass('text-dq');
  });

  it('says plainly that no unit supports, and offers no way to add one', async () => {
    serve();
    renderPage();

    const units = await sectionTitled('หน่วยรับผิดชอบ');
    expect(within(units).getByText('ไม่มีหน่วยบริการร่วมดูแลที่บันทึกไว้')).toBeVisible();
    expect(within(units).queryByRole('button')).not.toBeInTheDocument();
  });
});
