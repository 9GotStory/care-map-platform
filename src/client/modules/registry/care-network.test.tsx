import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { HUB } from '@/test/person-hub';

/**
 * The Care Network, Medical Device Dependency and contact numbers (#16), with the
 * API faked at the fetch boundary. Synthetic Data only: every name and number is made up.
 */

const UNIT_STAFF_ME = {
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['registry'],
  user: { userId: 'u-unit', displayName: 'สมศรี ทดสอบ' },
  roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
};

const RECORDED = { at: '2026-12-15T03:00:00.000Z', by: 'สมศรี ทดสอบ' };

const PERSON = {
  ...HUB,
  fullName: 'นางสมมติ เครือข่ายดู',
  sex: 'female',
  age: { years: 82, basis: 'year' },
  dateOfBirth: { precision: 'year', year: 1944 },
  recordedAge: null,
  responsibleUnit: { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง' },
  registrationStatus: 'active',
  vitalStatus: 'alive',
  adl: {
    state: 'assessed',
    level: 'home_bound',
    totalScore: 6,
    carriedOutOn: '2026-12-10',
    provisional: true,
    criteriaVersion: 'adl-provisional-1',
  },
  memberships: {
    current: [{ vulnerabilityGroup: 'home_bound', since: '2026-12-10', recorded: RECORDED }],
    earlier: [],
  },
  adlHistory: [],
  dwelling: null,
  coResidents: [],
  nationalId: { answer: 'reason', reason: 'no_card' },
  recorded: {
    identity: RECORDED,
    nationalId: RECORDED,
    dwelling: null,
    residence: null,
    health: RECORDED,
    responsibleUnit: RECORDED,
  },
  contactNumbers: [],
  caregiver: { state: 'not_recorded' },
  caregivers: [],
  healthVolunteers: [],
  careNetworkHistory: [],
  devices: { state: 'not_recorded' },
  deviceHistory: [],
  toComplete: ['dwelling_location', 'caregiver', 'medical_device_dependency'],
  careHistory: [],
};

interface Call {
  method: string;
  path: string;
  body: unknown;
}

const PEOPLE = '/api/modules/registry/people';
const PERSON_PATH = `${PEOPLE}/handle-one`;

/** Fakes the API: the person page, and whatever `handler` answers first. */
function serve(
  person: unknown = PERSON,
  handler: (call: Call) => Response | undefined = () => undefined,
) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, 'https://caremap.test');
    if (url.pathname === '/api/me') return Response.json(UNIT_STAFF_ME);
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

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The person page section with this title. */
async function sectionTitled(title: string) {
  return screen.findByRole('region', { name: title });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Caregiver Not Recorded and No Caregiver never look alike (#1 story 107)', () => {
  // Characterization: the section said so before anything could be recorded.
  it('names Caregiver Not Recorded as not yet recorded, never as nobody', async () => {
    serve();
    renderAt('/person#handle-one');

    const section = await sectionTitled('เครือข่ายผู้ดูแล');
    expect(within(section).getByText('ผู้ดูแลยังไม่บันทึก')).toBeInTheDocument();
    // The action that records it names it; nothing states it as a fact.
    expect(within(section).queryByText('ไม่มีผู้ดูแล')).not.toBeInTheDocument();
  });

  it('states No Caregiver as a fact with its date, never as not recorded', async () => {
    serve({
      ...PERSON,
      caregiver: { state: 'no_caregiver', since: '2026-12-12', recorded: RECORDED },
      toComplete: ['dwelling_location', 'medical_device_dependency'],
    });
    renderAt('/person#handle-one');

    const section = await sectionTitled('เครือข่ายผู้ดูแล');
    expect(within(section).getByText('ไม่มีผู้ดูแล')).toBeInTheDocument();
    expect(within(section).getByText(/ตั้งแต่ 12 ธ.ค. 2569/)).toBeInTheDocument();
    expect(within(section).queryByText('ผู้ดูแลยังไม่บันทึก')).not.toBeInTheDocument();
  });
});

const WITH_CARE_NETWORK = {
  ...PERSON,
  caregiver: { state: 'recorded' },
  caregivers: [
    {
      handle: 'cg-one',
      name: 'นางสาวสมมติ ลูกสาวดูแล',
      linked: false,
      role: 'child',
      primary: true,
      from: '2026-12-01',
      recorded: RECORDED,
      contactNumbers: [
        { handle: 'no-one', number: '0810000016', from: '2026-12-01', recorded: RECORDED },
      ],
    },
    {
      handle: 'cg-two',
      name: 'นายสมมติ สามีในทะเบียน',
      linked: true,
      role: 'spouse',
      primary: false,
      from: '2026-12-05',
      recorded: RECORDED,
      contactNumbers: [],
    },
  ],
  healthVolunteers: [
    {
      handle: 'hv-one',
      name: 'นางสมมติ อสม.หมู่หนึ่ง',
      linked: false,
      from: '2026-11-01',
      recorded: RECORDED,
      contactNumbers: [
        { handle: 'no-two', number: '020000016', from: '2026-12-01', recorded: RECORDED },
      ],
    },
  ],
  careNetworkHistory: [
    {
      kind: 'caregiver',
      name: 'นายสมมติ หลานเคยดูแล',
      role: 'other_relative',
      from: '2026-10-01',
      to: '2026-11-30',
      recorded: RECORDED,
    },
  ],
  toComplete: ['dwelling_location', 'medical_device_dependency'],
};

describe('the Care Network as the person page shows it (#1 story 106)', () => {
  it('lists each Caregiver with role, the Primary Caregiver and their numbers, the Health Volunteers, and who came before', async () => {
    serve(WITH_CARE_NETWORK);
    renderAt('/person#handle-one');

    const section = await sectionTitled('เครือข่ายผู้ดูแล');
    const [daughter, husband] = within(
      within(section).getByRole('list', { name: 'ผู้ดูแล' }),
    ).getAllByRole('listitem');
    expect(daughter).toHaveTextContent('นางสาวสมมติ ลูกสาวดูแล · บุตร · ผู้ดูแลหลัก');
    expect(daughter).toHaveTextContent('โทร 081-000-0016');
    expect(husband).toHaveTextContent('นายสมมติ สามีในทะเบียน · คู่สมรส · อยู่ในทะเบียน');
    expect(husband).not.toHaveTextContent('· ผู้ดูแลหลัก');
    const [volunteer] = within(within(section).getByRole('list', { name: 'อสม.' })).getAllByRole(
      'listitem',
    );
    expect(volunteer).toHaveTextContent('นางสมมติ อสม.หมู่หนึ่ง');
    expect(volunteer).toHaveTextContent('โทร 02-000-0016');
    await userEvent.click(within(section).getByText('ประวัติเครือข่ายผู้ดูแล (1)'));
    expect(within(section).getByText('นายสมมติ หลานเคยดูแล (ญาติ)')).toBeVisible();
    expect(within(section).getByRole('list', { name: 'ประวัติเครือข่ายผู้ดูแล' })).toHaveTextContent(
      'นายสมมติ หลานเคยดูแล (ญาติ) 1 ต.ค. 2569 – 30 พ.ย. 2569',
    );
    expect(within(section).queryByText('ผู้ดูแลยังไม่บันทึก')).not.toBeInTheDocument();
  });
});

describe('Medical Device Dependency: not recorded, none and devices never look alike (#1 story 108)', () => {
  // Characterization: the section said so before anything could be recorded.
  it('names a device not recorded as not yet recorded, never as none', async () => {
    serve();
    renderAt('/person#handle-one');

    const health = await sectionTitled('สุขภาพ');
    expect(within(health).getByText('อุปกรณ์การแพทย์ยังไม่บันทึก')).toBeInTheDocument();
    expect(within(health).queryByText('ไม่พึ่งพาอุปกรณ์การแพทย์')).not.toBeInTheDocument();
  });

  it('states No Device as a fact with its date', async () => {
    serve({ ...PERSON, devices: { state: 'none', since: '2026-12-13', recorded: RECORDED } });
    renderAt('/person#handle-one');

    const health = await sectionTitled('สุขภาพ');
    expect(within(health).getByText('ไม่พึ่งพาอุปกรณ์การแพทย์')).toBeInTheDocument();
    expect(within(health).getByText(/ตั้งแต่ 13 ธ.ค. 2569/)).toBeInTheDocument();
    expect(within(health).queryByText('อุปกรณ์การแพทย์ยังไม่บันทึก')).not.toBeInTheDocument();
  });

  it('lists the devices in effect from the declared list, and the ones used before', async () => {
    serve({
      ...PERSON,
      devices: {
        state: 'recorded',
        entries: [
          {
            handle: 'dev-one',
            device: 'oxygen_concentrator',
            from: '2026-11-30',
            recorded: RECORDED,
          },
        ],
      },
      deviceHistory: [
        { device: 'suction_machine', from: '2026-10-01', to: '2026-11-15', recorded: RECORDED },
      ],
    });
    renderAt('/person#handle-one');

    const health = await sectionTitled('สุขภาพ');
    const [device] = within(
      within(health).getByRole('list', { name: 'อุปกรณ์การแพทย์' }),
    ).getAllByRole('listitem');
    expect(device).toHaveTextContent('เครื่องผลิตออกซิเจน');
    expect(device).toHaveTextContent('ตั้งแต่ 30 พ.ย. 2569');
    await userEvent.click(within(health).getByText('ประวัติอุปกรณ์การแพทย์ (1)'));
    expect(within(health).getByRole('list', { name: 'ประวัติอุปกรณ์การแพทย์' })).toHaveTextContent(
      'เครื่องดูดเสมหะ 1 ต.ค. 2569 – 15 พ.ย. 2569',
    );
  });
});

describe('contact numbers (#1 story 109)', () => {
  it("shows the Person's own numbers with their identity, read out in groups", async () => {
    serve({
      ...PERSON,
      contactNumbers: [
        { handle: 'no-own', number: '0890000016', from: '2026-12-01', recorded: RECORDED },
      ],
    });
    renderAt('/person#handle-one');

    const identity = await sectionTitled('ตัวตน');
    expect(identity).toHaveTextContent('เบอร์ติดต่อ 089-000-0016');
  });

  it('says when no number is recorded yet, never leaving it blank', async () => {
    serve();
    renderAt('/person#handle-one');

    expect(within(await sectionTitled('ตัวตน')).getByText('เบอร์ติดต่อยังไม่บันทึก')).toBeInTheDocument();
  });

  it('shows no number, nor a way to add one, to a reader without Field-level Access to them', async () => {
    serve({
      ...WITH_CARE_NETWORK,
      // The server leaves the part out for such a reader: nothing is said of the numbers.
      sections: {
        ...HUB.sections,
        identity: {
          ...HUB.sections.identity,
          parts: HUB.sections.identity.parts.filter(({ part }) => part !== 'contact_numbers'),
        },
      },
      contactNumbers: null,
      caregivers: WITH_CARE_NETWORK.caregivers.map((cg) => ({ ...cg, contactNumbers: null })),
      healthVolunteers: WITH_CARE_NETWORK.healthVolunteers.map((hv) => ({
        ...hv,
        contactNumbers: null,
      })),
    });
    renderAt('/person#handle-one');

    const identity = await sectionTitled('ตัวตน');
    expect(identity).not.toHaveTextContent('เบอร์ติดต่อ');
    expect(await sectionTitled('เครือข่ายผู้ดูแล')).not.toHaveTextContent('โทร');
    expect(screen.queryByRole('button', { name: /เบอร์/ })).not.toBeInTheDocument();
  });
});

/** Today in Thailand is 15 December 2026 (BE 2569). */
function onTheFifteenth() {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-15T03:00:00.000Z'));
}

describe('recording that there is none (#1 stories 107, 108)', () => {
  it('records No Caregiver from the day stated, after it is confirmed', async () => {
    onTheFifteenth();
    const calls = serve(PERSON, (call) =>
      call.method === 'POST' ? Response.json({ recorded: true }, { status: 201 }) : undefined,
    );
    renderAt('/person#handle-one');
    const user = userEvent.setup();

    const section = await sectionTitled('เครือข่ายผู้ดูแล');
    await user.click(within(section).getByRole('button', { name: 'บันทึกว่าไม่มีผู้ดูแล…' }));
    const day = within(section).getByLabelText('วัน');
    await user.clear(day);
    await user.type(day, '12');
    await user.click(within(section).getByRole('button', { name: 'ยืนยันว่าไม่มีผู้ดูแล' }));

    expect(calls).toContainEqual({
      method: 'POST',
      path: `${PERSON_PATH}/no-caregiver`,
      body: { effectiveDate: '2026-12-12' },
    });
  });

  it('says plainly why No Caregiver was refused, in Thai', async () => {
    onTheFifteenth();
    serve(PERSON, (call) =>
      call.method === 'POST'
        ? Response.json({ error: { code: 'CAREGIVER_IN_EFFECT', message: 'x' } }, { status: 409 })
        : undefined,
    );
    renderAt('/person#handle-one');
    const user = userEvent.setup();

    const section = await sectionTitled('เครือข่ายผู้ดูแล');
    await user.click(within(section).getByRole('button', { name: 'บันทึกว่าไม่มีผู้ดูแล…' }));
    await user.click(within(section).getByRole('button', { name: 'ยืนยันว่าไม่มีผู้ดูแล' }));

    expect(await within(section).findByText('ยังมีผู้ดูแลที่บันทึกไว้ ให้สิ้นสุดการดูแลก่อน')).toBeInTheDocument();
  });
});

describe('changing the Care Network from the person page (#1 story 106)', () => {
  const ok = (call: Call) =>
    call.method === 'POST' ? Response.json({ done: true }, { status: 201 }) : undefined;

  it('makes another Caregiver the Primary Caregiver from the day stated, saying who no longer is', async () => {
    onTheFifteenth();
    const calls = serve(WITH_CARE_NETWORK, ok);
    renderAt('/person#handle-one');
    const user = userEvent.setup();

    const section = await sectionTitled('เครือข่ายผู้ดูแล');
    const [daughter, husband] = within(
      within(section).getByRole('list', { name: 'ผู้ดูแล' }),
    ).getAllByRole('listitem');
    expect(
      within(daughter!).queryByRole('button', { name: /^ตั้งเป็นผู้ดูแลหลัก/ }),
    ).not.toBeInTheDocument();
    await user.click(within(husband!).getByRole('button', { name: /^ตั้งเป็นผู้ดูแลหลัก/ }));
    expect(husband).toHaveTextContent('นางสาวสมมติ ลูกสาวดูแล จะไม่เป็นผู้ดูแลหลักแล้ว');
    await user.click(within(husband!).getByRole('button', { name: 'ยืนยันผู้ดูแลหลัก' }));

    expect(calls).toContainEqual({
      method: 'POST',
      path: `${PERSON_PATH}/caregivers/cg-two/primary`,
      body: { effectiveDate: '2026-12-15' },
    });
  });

  it('ends a Caregiver from the day stated, saying that ending the last one records nobody', async () => {
    onTheFifteenth();
    const calls = serve(WITH_CARE_NETWORK, ok);
    renderAt('/person#handle-one');
    const user = userEvent.setup();

    const section = await sectionTitled('เครือข่ายผู้ดูแล');
    const [daughter] = within(within(section).getByRole('list', { name: 'ผู้ดูแล' })).getAllByRole(
      'listitem',
    );
    await user.click(within(daughter!).getByRole('button', { name: /^สิ้นสุดการดูแล/ }));
    expect(daughter).toHaveTextContent('ถ้าไม่เหลือผู้ดูแล จะกลับเป็นยังไม่บันทึก');
    expect(daughter).toHaveTextContent('จะไม่มีผู้ดูแลหลัก');
    await user.click(within(daughter!).getByRole('button', { name: 'ยืนยันสิ้นสุดการดูแล' }));

    expect(calls).toContainEqual({
      method: 'POST',
      path: `${PERSON_PATH}/caregivers/cg-one/end`,
      body: { effectiveDate: '2026-12-15' },
    });
  });
});

describe('Health Volunteers from the person page (#1 story 106)', () => {
  const ok = (call: Call) =>
    call.method === 'POST' ? Response.json({ done: true }, { status: 201 }) : undefined;

  it('adds a Health Volunteer by name, from the day stated', async () => {
    onTheFifteenth();
    const calls = serve(PERSON, ok);
    renderAt('/person#handle-one');
    const user = userEvent.setup();

    const section = await sectionTitled('เครือข่ายผู้ดูแล');
    await user.click(within(section).getByRole('button', { name: 'เพิ่ม อสม.' }));
    await user.type(within(section).getByLabelText('ชื่อ อสม.'), 'นางสมมติ อสม.ใหม่');
    await user.click(within(section).getByRole('button', { name: 'บันทึก อสม.' }));

    expect(calls).toContainEqual({
      method: 'POST',
      path: `${PERSON_PATH}/health-volunteers`,
      body: { name: 'นางสมมติ อสม.ใหม่', effectiveDate: '2026-12-15' },
    });
  });

  it('ends a Health Volunteer from the day stated', async () => {
    onTheFifteenth();
    const calls = serve(WITH_CARE_NETWORK, ok);
    renderAt('/person#handle-one');
    const user = userEvent.setup();

    const section = await sectionTitled('เครือข่ายผู้ดูแล');
    const [volunteer] = within(within(section).getByRole('list', { name: 'อสม.' })).getAllByRole(
      'listitem',
    );
    await user.click(within(volunteer!).getByRole('button', { name: /^สิ้นสุด/ }));
    await user.click(within(volunteer!).getByRole('button', { name: 'ยืนยันสิ้นสุด' }));

    expect(calls).toContainEqual({
      method: 'POST',
      path: `${PERSON_PATH}/health-volunteers/hv-one/end`,
      body: { effectiveDate: '2026-12-15' },
    });
  });
});

describe('Medical Device Dependency from the person page (#1 story 108)', () => {
  const ok = (call: Call) =>
    call.method === 'POST' ? Response.json({ done: true }, { status: 201 }) : undefined;

  it('adds a device chosen from the declared list, from the day stated', async () => {
    onTheFifteenth();
    const calls = serve(PERSON, ok);
    renderAt('/person#handle-one');
    const user = userEvent.setup();

    const health = await sectionTitled('สุขภาพ');
    await user.click(within(health).getByRole('button', { name: 'เพิ่มอุปกรณ์' }));
    await user.click(within(health).getByRole('radio', { name: 'ที่นอนลม' }));
    await user.click(within(health).getByRole('button', { name: 'บันทึกอุปกรณ์' }));

    expect(calls).toContainEqual({
      method: 'POST',
      path: `${PERSON_PATH}/devices`,
      body: { device: 'air_mattress', effectiveDate: '2026-12-15' },
    });
  });

  it('asks which device before saving, sending nothing', async () => {
    const calls = serve(PERSON, ok);
    renderAt('/person#handle-one');
    const user = userEvent.setup();

    const health = await sectionTitled('สุขภาพ');
    await user.click(within(health).getByRole('button', { name: 'เพิ่มอุปกรณ์' }));
    await user.click(within(health).getByRole('button', { name: 'บันทึกอุปกรณ์' }));

    expect(within(health).getByText('ยังไม่ได้เลือก')).toBeInTheDocument();
    expect(calls.filter((call) => call.method === 'POST')).toEqual([]);
  });

  it('records No Device, and ends a device in effect', async () => {
    onTheFifteenth();
    const calls = serve(PERSON, ok);
    const { unmount } = renderAt('/person#handle-one');
    const user = userEvent.setup();

    let health = await sectionTitled('สุขภาพ');
    await user.click(within(health).getByRole('button', { name: 'บันทึกว่าไม่พึ่งพาอุปกรณ์…' }));
    await user.click(within(health).getByRole('button', { name: 'ยืนยันว่าไม่พึ่งพาอุปกรณ์' }));
    expect(calls).toContainEqual({
      method: 'POST',
      path: `${PERSON_PATH}/no-device`,
      body: { effectiveDate: '2026-12-15' },
    });
    unmount();
    vi.restoreAllMocks();

    const later = serve(
      {
        ...PERSON,
        devices: {
          state: 'recorded',
          entries: [
            { handle: 'dev-one', device: 'air_mattress', from: '2026-12-01', recorded: RECORDED },
          ],
        },
      },
      ok,
    );
    renderAt('/person#handle-one');
    health = await sectionTitled('สุขภาพ');
    await user.click(within(health).getByRole('button', { name: 'เลิกใช้ ที่นอนลม…' }));
    await user.click(within(health).getByRole('button', { name: 'ยืนยันเลิกใช้' }));
    expect(later).toContainEqual({
      method: 'POST',
      path: `${PERSON_PATH}/devices/dev-one/end`,
      body: { effectiveDate: '2026-12-15' },
    });
  });
});

describe('adding and ending contact numbers (#1 story 109)', () => {
  const ok = (call: Call) =>
    call.method === 'POST' ? Response.json({ done: true }, { status: 201 }) : undefined;

  it("adds the Person's own number as typed, with spaces or dashes, from the day stated", async () => {
    onTheFifteenth();
    const calls = serve(PERSON, ok);
    renderAt('/person#handle-one');
    const user = userEvent.setup();

    const identity = await sectionTitled('ตัวตน');
    await user.click(within(identity).getByRole('button', { name: /^เพิ่มเบอร์/ }));
    await user.type(within(identity).getByLabelText('เบอร์โทรศัพท์'), '089-000-0016');
    await user.click(within(identity).getByRole('button', { name: 'บันทึกเบอร์' }));

    expect(calls).toContainEqual({
      method: 'POST',
      path: `${PERSON_PATH}/contact-numbers`,
      body: { owner: { kind: 'person' }, number: '0890000016', effectiveDate: '2026-12-15' },
    });
  });

  it('says what is wrong with a number that is not a Thai phone number, sending nothing', async () => {
    const calls = serve(PERSON, ok);
    renderAt('/person#handle-one');
    const user = userEvent.setup();

    const identity = await sectionTitled('ตัวตน');
    await user.click(within(identity).getByRole('button', { name: /^เพิ่มเบอร์/ }));
    await user.type(within(identity).getByLabelText('เบอร์โทรศัพท์'), '12345');
    await user.click(within(identity).getByRole('button', { name: 'บันทึกเบอร์' }));

    expect(
      within(identity).getByText('เบอร์ต้องเป็นเบอร์โทรศัพท์ไทย 9 หรือ 10 หลัก ขึ้นต้นด้วย 0'),
    ).toBeInTheDocument();
    expect(calls.filter((call) => call.method === 'POST')).toEqual([]);
  });

  it("adds a Caregiver's number, and ends one no longer in use from the day stated", async () => {
    onTheFifteenth();
    const calls = serve(WITH_CARE_NETWORK, ok);
    renderAt('/person#handle-one');
    const user = userEvent.setup();

    const section = await sectionTitled('เครือข่ายผู้ดูแล');
    const [daughter, husband] = within(
      within(section).getByRole('list', { name: 'ผู้ดูแล' }),
    ).getAllByRole('listitem');
    await user.click(within(husband!).getByRole('button', { name: /^เพิ่มเบอร์/ }));
    await user.type(within(husband!).getByLabelText('เบอร์โทรศัพท์'), '0820000016');
    await user.click(within(husband!).getByRole('button', { name: 'บันทึกเบอร์' }));
    expect(calls).toContainEqual({
      method: 'POST',
      path: `${PERSON_PATH}/contact-numbers`,
      body: {
        owner: { kind: 'member', handle: 'cg-two' },
        number: '0820000016',
        effectiveDate: '2026-12-15',
      },
    });

    await user.click(within(daughter!).getByRole('button', { name: 'เลิกใช้ เบอร์ 081-000-0016…' }));
    const day = within(daughter!).getByLabelText('วัน');
    await user.clear(day);
    await user.type(day, '14');
    await user.click(within(daughter!).getByRole('button', { name: 'ยืนยันเลิกใช้เบอร์' }));
    expect(calls).toContainEqual({
      method: 'POST',
      path: `${PERSON_PATH}/contact-numbers/no-one/end`,
      body: { effectiveDate: '2026-12-14' },
    });
  });
});

describe('adding a Caregiver (#1 story 106)', () => {
  const ok = (call: Call) =>
    call.method === 'POST' ? Response.json({ added: true }, { status: 201 }) : undefined;

  it('opens from the person page', async () => {
    serve();
    renderAt('/person#handle-one');

    const section = await sectionTitled('เครือข่ายผู้ดูแล');
    expect(within(section).getByRole('link', { name: 'เพิ่มผู้ดูแล' })).toHaveAttribute(
      'href',
      '/person/caregiver#handle-one',
    );
  });

  it('adds a Caregiver by name with a role, the first one Primary unless unticked, then says so on the person page', async () => {
    onTheFifteenth();
    const calls = serve(PERSON, ok);
    renderAt('/person/caregiver#handle-one');
    const user = userEvent.setup();

    expect(await screen.findByRole('heading', { name: 'เพิ่มผู้ดูแล' })).toBeInTheDocument();
    await user.type(await screen.findByLabelText('ชื่อผู้ดูแล'), 'นางสาวสมมติ หลานดูแลใหม่');
    await user.click(screen.getByRole('radio', { name: 'ญาติ' }));
    expect(screen.getByRole('checkbox', { name: 'เป็นผู้ดูแลหลัก' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'บันทึกผู้ดูแล' }));

    expect(calls).toContainEqual({
      method: 'POST',
      path: `${PERSON_PATH}/caregivers`,
      body: {
        who: { name: 'นางสาวสมมติ หลานดูแลใหม่' },
        role: 'other_relative',
        primary: true,
        effectiveDate: '2026-12-15',
      },
    });
    expect(await screen.findByText('เพิ่มผู้ดูแลแล้ว')).toBeInTheDocument();
  });

  it('links someone in the registry who lives in the same house, without retyping them', async () => {
    onTheFifteenth();
    const calls = serve(
      {
        ...WITH_CARE_NETWORK,
        coResidents: [{ handle: 'p-two', fullName: 'นายสมมติ หลานบ้านเดียวกัน' }],
      },
      ok,
    );
    renderAt('/person/caregiver#handle-one');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('radio', { name: 'นายสมมติ หลานบ้านเดียวกัน' }));
    expect(screen.queryByLabelText('ชื่อผู้ดูแล')).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'ญาติ' }));
    // Someone is already Primary: a new Caregiver is not, unless ticked.
    expect(screen.getByRole('checkbox', { name: 'เป็นผู้ดูแลหลัก' })).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'บันทึกผู้ดูแล' }));

    expect(calls).toContainEqual({
      method: 'POST',
      path: `${PERSON_PATH}/caregivers`,
      body: {
        who: { person: 'p-two' },
        role: 'other_relative',
        primary: false,
        effectiveDate: '2026-12-15',
      },
    });
  });

  it('lists what is still missing before saving, sending nothing', async () => {
    const calls = serve(PERSON, ok);
    renderAt('/person/caregiver#handle-one');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'บันทึกผู้ดูแล' }));

    const summary = screen.getByRole('alert');
    expect(summary).toHaveTextContent('ยังบันทึกไม่ได้ แก้ 2 รายการนี้ก่อน');
    expect(summary).toHaveTextContent('ชื่อผู้ดูแล');
    expect(summary).toHaveTextContent('บทบาท');
    expect(calls.filter((call) => call.method === 'POST')).toEqual([]);
  });

  it('says plainly why the Caregiver was refused, keeping what was typed', async () => {
    serve(PERSON, (call) =>
      call.method === 'POST'
        ? Response.json(
            { error: { code: 'ALREADY_IN_CARE_NETWORK', message: 'x' } },
            { status: 409 },
          )
        : undefined,
    );
    renderAt('/person/caregiver#handle-one');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('ชื่อผู้ดูแล'), 'นายสมมติ ซ้ำ');
    await user.click(screen.getByRole('radio', { name: 'คู่สมรส' }));
    await user.click(screen.getByRole('button', { name: 'บันทึกผู้ดูแล' }));

    expect(await screen.findByText('คนนี้เป็นผู้ดูแลอยู่แล้ว')).toBeInTheDocument();
    expect(screen.getByLabelText('ชื่อผู้ดูแล')).toHaveValue('นายสมมติ ซ้ำ');
  });
});

describe('the person page keeps the keyboard and the reader oriented (#16 critique)', () => {
  it('puts the focus in the form it opens, and back on what opened it when cancelled', async () => {
    serve();
    renderAt('/person#handle-one');
    const user = userEvent.setup();

    const section = await sectionTitled('เครือข่ายผู้ดูแล');
    await user.click(within(section).getByRole('button', { name: 'บันทึกว่าไม่มีผู้ดูแล…' }));
    expect(within(section).getByLabelText('วัน')).toHaveFocus();
    await user.click(within(section).getByRole('button', { name: 'ยกเลิก' }));
    expect(within(section).getByRole('button', { name: 'บันทึกว่าไม่มีผู้ดูแล…' })).toHaveFocus();
  });

  it('puts the focus on what is still missing when a save is refused before sending', async () => {
    serve();
    renderAt('/person#handle-one');
    const user = userEvent.setup();

    const section = await sectionTitled('เครือข่ายผู้ดูแล');
    await user.click(within(section).getByRole('button', { name: 'เพิ่ม อสม.' }));
    await user.click(within(section).getByRole('button', { name: 'บันทึก อสม.' }));
    expect(within(section).getByLabelText('ชื่อ อสม.')).toHaveFocus();
  });

  it('offers adding a Caregiver before recording that there is none', async () => {
    serve();
    renderAt('/person#handle-one');

    const section = await sectionTitled('เครือข่ายผู้ดูแล');
    const add = within(section).getByRole('link', { name: 'เพิ่มผู้ดูแล' });
    const none = within(section).getByRole('button', { name: 'บันทึกว่าไม่มีผู้ดูแล…' });
    expect(add.compareDocumentPosition(none) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('says who recorded each member and when, and keeps the history under its own heading', async () => {
    serve(WITH_CARE_NETWORK);
    renderAt('/person#handle-one');

    const section = await sectionTitled('เครือข่ายผู้ดูแล');
    const [daughter] = within(within(section).getByRole('list', { name: 'ผู้ดูแล' })).getAllByRole(
      'listitem',
    );
    expect(daughter).toHaveTextContent('บันทึก 15 ธ.ค. 2569 โดย สมศรี ทดสอบ');
    expect(within(section).getByRole('heading', { name: 'ผู้ดูแล' })).toBeVisible();
    await userEvent.click(within(section).getByText('ประวัติเครือข่ายผู้ดูแล (1)'));
    expect(within(section).getByRole('list', { name: 'ประวัติเครือข่ายผู้ดูแล' })).toHaveTextContent(
      'นายสมมติ หลานเคยดูแล',
    );
  });

  it('states plainly that no Health Volunteer is recorded, never in the data-quality language', async () => {
    serve();
    renderAt('/person#handle-one');

    expect(
      within(await sectionTitled('เครือข่ายผู้ดูแล')).getByText('ไม่มี อสม. ที่บันทึกไว้'),
    ).toBeInTheDocument();
  });

  it('does not offer a device already in effect', async () => {
    serve({
      ...PERSON,
      devices: {
        state: 'recorded',
        entries: [
          {
            handle: 'dev-one',
            device: 'oxygen_concentrator',
            from: '2026-11-30',
            recorded: RECORDED,
          },
        ],
      },
    });
    renderAt('/person#handle-one');
    const user = userEvent.setup();

    const health = await sectionTitled('สุขภาพ');
    await user.click(within(health).getByRole('button', { name: 'เพิ่มอุปกรณ์' }));
    expect(
      within(health).queryByRole('radio', { name: 'เครื่องผลิตออกซิเจน' }),
    ).not.toBeInTheDocument();
    expect(within(health).getByRole('radio', { name: 'ถังออกซิเจน' })).toBeInTheDocument();
  });

  it('says, before saving, who stops being the Primary Caregiver when a new one is', async () => {
    serve(WITH_CARE_NETWORK);
    renderAt('/person/caregiver#handle-one');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('checkbox', { name: 'เป็นผู้ดูแลหลัก' }));
    expect(screen.getByText('นางสาวสมมติ ลูกสาวดูแล จะไม่เป็นผู้ดูแลหลักแล้ว')).toBeInTheDocument();
  });
});
