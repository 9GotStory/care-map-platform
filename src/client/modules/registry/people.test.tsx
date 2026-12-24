import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { COMPLETE, peoplePage } from '@/test/people-page';
import { HUB } from '@/test/person-hub';

/** The registry's people screens (#12), with the API faked at the fetch boundary. Synthetic Data only. */

const SESSION = {
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['registry'],
};
const UNIT_STAFF_ME = {
  ...SESSION,
  user: { userId: 'u-unit', displayName: 'สมศรี ทดสอบ' },
  roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
};
const DISTRICT_STAFF_ME = {
  ...SESSION,
  user: { userId: 'u-district', displayName: 'สมชาย สาธารณสุขอำเภอ ทดสอบ' },
  roles: [{ role: 'district_health_office_staff' }],
};

const OPTIONS = {
  subdistricts: [
    {
      code: '990101',
      name: 'ตำบลสมมติหนึ่ง',
      villages: [
        { code: '99010101', villageNumber: 1, name: 'บ้านทดสอบเหนือ' },
        { code: '99010102', villageNumber: 2, name: 'บ้านทดสอบใต้' },
      ],
    },
  ],
  serviceUnits: [
    { serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง', kind: 'health_promoting_hospital' },
    { serviceUnitId: 'SU-SYN-02', name: 'สสช.ทดสอบสอง', kind: 'community_health_station' },
  ],
};

const PAGE_ONE = peoplePage(
  [
    {
      ...COMPLETE,
      handle: 'handle-one',
      fullName: 'นางสมมติ ทดสอบ',
      age: { years: 78, basis: 'year' },
      dataQualityReviews: ['registry.village_location_mismatch'],
    },
    {
      ...COMPLETE,
      handle: 'handle-two',
      fullName: 'นายตัวอย่าง ไม่ทราบอายุ',
      age: null,
      responsibleUnit: { kind: 'unassigned' },
      village: { code: '99010102', villageNumber: 2, name: 'บ้านทดสอบใต้' },
      location: 'none',
    },
  ],
  { counts: { people: 51 } },
);

const RECORDED = { at: '2026-12-13T03:00:00.000Z', by: 'สมศรี ทดสอบ' };

const PERSON = {
  ...HUB,
  fullName: 'นางสมมติ ทดสอบ',
  sex: 'female',
  age: { years: 78, basis: 'year' },
  dateOfBirth: { precision: 'year', year: 1948 },
  recordedAge: null,
  responsibleUnit: { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง' },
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
    handle: 'dwelling-one',
    houseNumber: '12/1',
    village: { code: '99010101', villageNumber: 1, name: 'บ้านทดสอบเหนือ' },
    subdistrict: { code: '990101', name: 'ตำบลสมมติหนึ่ง' },
    residenceFrom: '2026-12-13',
    location: { state: 'none', accuracyMeters: null },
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
  toComplete: ['national_id', 'dwelling_location', 'caregiver', 'medical_device_dependency'],
  careHistory: [
    {
      responsibleUnit: { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง' },
      from: '2026-12-13T03:00:00.000Z',
      to: null,
      recordedBy: 'สมศรี ทดสอบ',
      reason: null,
    },
  ],
};

interface Call {
  method: string;
  path: string;
  search: string;
  body: unknown;
}

/** A request to save something: a search is a POST too, but saves nothing (#14). */
const isSave = (call: Call) => call.method === 'POST' && !call.path.endsWith('/search');

type Handler = (call: Call) => Response | undefined;

/** Fakes the API; a handler may answer a registry call, otherwise the defaults above do. */
function serve(me: unknown, handler: Handler = () => undefined) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, 'https://caremap.test');
    if (url.pathname === '/api/me') return Response.json(me);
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
    if (url.pathname === '/api/modules/registry/people/search') {
      return Response.json({ people: [], hasMore: false });
    }
    if (url.pathname === '/api/modules/registry/people') {
      return method === 'POST'
        ? Response.json({ handle: 'handle-new' }, { status: 201 })
        : Response.json(PAGE_ONE);
    }
    if (url.pathname.startsWith('/api/modules/registry/people/')) {
      return Response.json({ person: PERSON });
    }
    return Response.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 });
  });
  return calls;
}

function renderAt(path: string | { pathname: string; hash: string; state: unknown }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("my unit's people (#12)", () => {
  it('is where Service Unit Staff start, listing name, age and village', async () => {
    serve(UNIT_STAFF_ME);
    renderAt('/');

    expect(await screen.findByRole('heading', { name: 'คนในความดูแล' })).toBeVisible();
    const rows = within(await screen.findByRole('table')).getAllByRole('row');
    expect(within(rows[1]!).getByRole('link', { name: 'นางสมมติ ทดสอบ' })).toHaveAttribute(
      'href',
      '/person#handle-one',
    );
    expect(within(rows[1]!).getByText('ประมาณ 78 ปี')).toBeVisible();
    expect(rows[1]!).toHaveTextContent('ม.1 บ้านทดสอบเหนือ ต.สมมติหนึ่ง');
    expect(within(rows[2]!).getByText('ไม่ทราบอายุ')).toBeVisible();
  });

  it('reads the next page when there is one', async () => {
    // jsdom has no scrolling: a page turned starts from its top.
    Element.prototype.scrollIntoView = vi.fn();
    const calls = serve(UNIT_STAFF_ME, (call) =>
      call.search.includes('page=2') ? Response.json({ ...PAGE_ONE, page: 2 }) : undefined,
    );
    renderAt('/people');

    await userEvent.click(await screen.findByRole('button', { name: 'หน้าถัดไป' }));

    await screen.findByText('หน้า 2 / 2');
    expect(
      calls.some(
        ({ path, search }) =>
          path.endsWith('/people') && new URLSearchParams(search).get('page') === '2',
      ),
    ).toBe(true);
  });

  it('says plainly when the unit has nobody yet, and offers to register', async () => {
    serve(UNIT_STAFF_ME, (call) =>
      call.path.endsWith('/people') && call.method === 'GET'
        ? Response.json(peoplePage([]))
        : undefined,
    );
    renderAt('/people');

    expect(await screen.findByText('ยังไม่มีคนในความดูแล')).toBeVisible();
    expect(screen.getByRole('link', { name: 'ลงทะเบียนคนใหม่' })).toHaveAttribute(
      'href',
      '/people/new',
    );
  });

  // Characterization: someone who holds both roles sees the whole district, so its name stands.
  it('is titled for the district for someone who holds both roles (#112)', async () => {
    serve({ ...DISTRICT_STAFF_ME, roles: [...UNIT_STAFF_ME.roles, ...DISTRICT_STAFF_ME.roles] });
    renderAt('/people');

    const title = 'ทะเบียนบุคคลกลุ่มเปราะบาง';
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeVisible();
    expect(screen.getAllByRole('link', { name: title })).toHaveLength(1);
    expect(screen.queryByText('คนในความดูแล')).toBeNull();
  });

  it('says plainly when nobody is in the registry yet, by its district name (#112)', async () => {
    serve(DISTRICT_STAFF_ME, (call) =>
      call.path.endsWith('/people') && call.method === 'GET'
        ? Response.json(peoplePage([]))
        : undefined,
    );
    renderAt('/people');

    expect(await screen.findByText('ยังไม่มีคนในทะเบียนบุคคลกลุ่มเปราะบาง')).toBeVisible();
  });

  it.each([
    [UNIT_STAFF_ME, 'คนในความดูแล'],
    [DISTRICT_STAFF_ME, 'ทะเบียนบุคคลกลุ่มเปราะบาง'],
  ])('is named by its title where another page leads back to it (#112)', async (me, title) => {
    serve(me, (call) =>
      call.path.startsWith('/api/modules/registry/people/handle')
        ? Response.json({ error: { code: 'PERSON_NOT_FOUND', message: 'x' } }, { status: 404 })
        : undefined,
    );
    const { unmount } = renderAt('/people/new');
    expect(await screen.findByRole('link', { name: `‹ ${title}` })).toHaveAttribute(
      'href',
      '/people',
    );
    unmount();

    renderAt('/person#handle-other');
    expect(await screen.findByRole('link', { name: `กลับไปที่${title}` })).toHaveAttribute(
      'href',
      '/people',
    );
  });

  it('names the page in the browser tab', async () => {
    serve(UNIT_STAFF_ME);
    renderAt('/people');

    await screen.findByRole('heading', { name: 'คนในความดูแล' });
    expect(document.title).toBe('คนในความดูแล · Care Map');
  });

  it('shows District Health Office Staff who is responsible for each Person, Unassigned as unknown', async () => {
    serve(DISTRICT_STAFF_ME);
    renderAt('/people');

    expect(await screen.findByRole('columnheader', { name: 'หน่วยบริการหลักที่รับผิดชอบ' })).toBeVisible();
    const rows = screen.getAllByRole('row');
    expect(within(rows[1]!).getByText('รพ.สต.ทดสอบหนึ่ง')).toBeVisible();
    expect(within(rows[2]!).getByText('ยังไม่มีหน่วยรับผิดชอบ')).toBeVisible();
  });

  it('leaves the unit out for Service Unit Staff, whose people are all their own unit', async () => {
    serve(UNIT_STAFF_ME);
    renderAt('/people');

    await screen.findByRole('columnheader', { name: 'ชื่อ-สกุล' });
    expect(
      screen.queryByRole('columnheader', { name: 'หน่วยบริการหลักที่รับผิดชอบ' }),
    ).not.toBeInTheDocument();
  });

  it('is titled the Vulnerable Person Registry for District Health Office Staff, who see the whole district (#112)', async () => {
    serve(DISTRICT_STAFF_ME);
    renderAt('/people');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'ทะเบียนบุคคลกลุ่มเปราะบาง' }),
    ).toBeVisible();
    expect(document.title).toBe('ทะเบียนบุคคลกลุ่มเปราะบาง · Care Map');
    expect(
      await screen.findByRole('table', { name: 'รายชื่อในทะเบียนบุคคลกลุ่มเปราะบาง' }),
    ).toBeVisible();
  });

  it('is offered to District Health Office Staff, and not to a System Administrator', async () => {
    serve(DISTRICT_STAFF_ME);
    const { unmount } = renderAt('/');
    expect(await screen.findByRole('link', { name: 'ทะเบียนบุคคลกลุ่มเปราะบาง' })).toHaveAttribute(
      'href',
      '/people',
    );
    unmount();

    serve({ ...UNIT_STAFF_ME, roles: [{ role: 'system_administrator' }] });
    renderAt('/people');
    await screen.findByText('สมศรี ทดสอบ');
    expect(screen.queryByRole('link', { name: 'คนในความดูแล' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'คนในความดูแล' })).not.toBeInTheDocument();
  });
});

/** Opens the registration form, by way of a search that found nobody (#14). */
async function openForm() {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('ชื่อ-สกุล'), 'น');
  await user.click(screen.getByRole('button', { name: 'ค้นหา' }));
  await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));
  await user.clear(screen.getByLabelText('ชื่อ'));
  return user;
}

/** Answers what is known of the birth date. */
const chooseBirth = (user: ReturnType<typeof userEvent.setup>, known: string) =>
  user.click(
    within(screen.getByRole('group', { name: 'ข้อมูลวันเกิด' })).getByRole('radio', { name: known }),
  );

/** Fills the minimum registration with a year of birth and an ADL total. */
async function fillMinimum(score = '3') {
  const user = await openForm();
  await user.selectOptions(screen.getByLabelText('คำนำหน้า'), 'นาง');
  await user.type(screen.getByLabelText('ชื่อ'), '  สมศรี  ');
  await user.type(screen.getByLabelText('นามสกุล'), 'ลงทะเบียน');
  await user.click(screen.getByRole('radio', { name: 'หญิง' }));
  await user.click(screen.getByRole('radio', { name: 'ปีเกิดเท่านั้น' }));
  await user.type(screen.getByLabelText('ปีเกิด (พ.ศ.)'), '2491');
  await user.selectOptions(screen.getByLabelText('เหตุที่ยังไม่มีเลข'), 'ไม่มีบัตรประชาชน');
  await user.type(screen.getByLabelText('บ้านเลขที่'), '12/1');
  await user.selectOptions(screen.getByLabelText('ตำบล'), 'ตำบลสมมติหนึ่ง');
  await user.selectOptions(screen.getByLabelText('หมู่บ้าน'), 'ม.2 บ้านทดสอบใต้');
  await user.type(screen.getByLabelText('คะแนน ADL รวม'), score);
  const assessed = screen.getByRole('group', { name: 'วันที่ประเมิน' });
  await user.type(within(assessed).getByLabelText('วัน'), '12');
  await user.selectOptions(within(assessed).getByLabelText('เดือน'), 'ธันวาคม');
  await user.type(within(assessed).getByLabelText('ปี (พ.ศ.)'), '2569');
  return user;
}

const MINIMUM_BODY = {
  nameTitle: 'nang',
  givenName: 'สมศรี',
  familyName: 'ลงทะเบียน',
  sex: 'female',
  dateOfBirth: { precision: 'year', year: 1948 },
  dwelling: { houseNumber: '12/1', villageCode: '99010102' },
  nationalId: { answer: 'reason', reason: 'no_card' },
  adl: { totalScore: 3, carriedOutOn: '2026-12-12' },
};

describe('registering a Person (#12)', () => {
  it('registers the minimum for my own unit, in Buddhist Era dates, then opens the new person page', async () => {
    const calls = serve(UNIT_STAFF_ME);
    renderAt('/people/new');

    const user = await fillMinimum();
    expect(screen.getByText('รพ.สต.ทดสอบหนึ่ง (หน่วยของคุณ)')).toBeVisible();
    expect(screen.getByText('ติดเตียง')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));

    expect(await screen.findByText('ลงทะเบียนแล้ว')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'นางสมมติ ทดสอบ' })).toBeVisible();
    const post = calls.find(isSave);
    expect(post?.body).toEqual(MINIMUM_BODY);
    expect(calls.some((call) => call.path === '/api/modules/registry/people/handle-new')).toBe(
      true,
    );
  });

  it('asks for a Recorded Age only once the birth date is a year only or unknown (#109)', async () => {
    serve(UNIT_STAFF_ME);
    renderAt('/people/new');
    const user = await openForm();
    const age = () => screen.queryByLabelText('อายุที่บันทึก (ปี)');
    const asOf = () => screen.queryByRole('group', { name: 'อายุนี้ ณ วันที่' });
    const source = () => screen.queryByLabelText('ผู้ให้ข้อมูลอายุ');

    for (const field of [age, asOf, source]) expect(field()).not.toBeInTheDocument();
    for (const known of ['ปีเกิดเท่านั้น', 'ไม่ทราบ']) {
      await chooseBirth(user, known);
      for (const field of [age, asOf, source]) expect(field()).toBeVisible();
      await chooseBirth(user, 'วันเดือนปี');
      for (const field of [age, asOf, source]) expect(field()).not.toBeInTheDocument();
    }
  });

  it('never sends a Recorded Age typed before a full date of birth was, and asks nothing of it (#109)', async () => {
    const calls = serve(UNIT_STAFF_ME);
    renderAt('/people/new');
    const user = await fillMinimum();
    // Without its date or who stated it, which would stop the save if it were still asked for.
    await user.type(screen.getByLabelText('อายุที่บันทึก (ปี)'), '76');

    await chooseBirth(user, 'วันเดือนปี');
    const born = screen.getByRole('group', { name: 'วันเกิด' });
    await user.type(within(born).getByLabelText('วัน'), '5');
    await user.selectOptions(within(born).getByLabelText('เดือน'), 'มีนาคม');
    await user.type(within(born).getByLabelText('ปี (พ.ศ.)'), '2493');
    await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));

    await screen.findByText('ลงทะเบียนแล้ว');
    expect(calls.find(isSave)?.body).toEqual({
      ...MINIMUM_BODY,
      dateOfBirth: { precision: 'date', date: '1950-03-05' },
    });
  });

  // Characterization: the draft keeps what a hidden field held, as it does the birth date itself.
  it('shows a Recorded Age again as typed after a full date was chosen by mistake (#109)', async () => {
    serve(UNIT_STAFF_ME);
    renderAt('/people/new');
    const user = await openForm();
    await chooseBirth(user, 'ไม่ทราบ');
    await user.type(screen.getByLabelText('อายุที่บันทึก (ปี)'), '76');

    await chooseBirth(user, 'วันเดือนปี');
    await chooseBirth(user, 'ไม่ทราบ');

    expect(screen.getByLabelText('อายุที่บันทึก (ปี)')).toHaveValue('76');
  });

  it.each([
    ['in the afternoon', '2026-12-24T07:00:00.000Z', ['24', '12', '2569']],
    // 1 January in Thailand, still 31 December in UTC: day, month and year all differ.
    ['just after midnight in Thailand', '2026-12-31T17:30:00.000Z', ['1', '1', '2570']],
  ])(
    'fills a date with today in Thailand when asked, %s, and never by itself (#109)',
    async (_when, now, [day, month, year]) => {
      vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(now) });
      serve(UNIT_STAFF_ME);
      renderAt('/people/new');
      const user = await openForm();
      await chooseBirth(user, 'ไม่ทราบ');

      for (const date of ['วันที่ประเมิน', 'อายุนี้ ณ วันที่']) {
        const fields = within(screen.getByRole('group', { name: date }));
        expect(fields.getByLabelText('วัน')).toHaveValue('');
        await user.click(screen.getByRole('button', { name: `วันนี้ (${date})` }));
        expect(fields.getByLabelText('วัน')).toHaveValue(day);
        expect(fields.getByLabelText('เดือน')).toHaveValue(month);
        expect(fields.getByLabelText('ปี (พ.ศ.)')).toHaveValue(year);
        // Still theirs to change.
        await user.clear(fields.getByLabelText('วัน'));
        await user.type(fields.getByLabelText('วัน'), '9');
        expect(fields.getByLabelText('วัน')).toHaveValue('9');
      }
    },
  );

  it('says a Common Era year is not one as soon as its box is left, before any save (#109)', async () => {
    serve(UNIT_STAFF_ME);
    renderAt('/people/new');
    const user = await openForm();
    await chooseBirth(user, 'วันเดือนปี');

    for (const date of ['วันเกิด', 'วันที่ประเมิน']) {
      const fields = within(screen.getByRole('group', { name: date }));
      const year = fields.getByLabelText('ปี (พ.ศ.)');
      // Left empty, it is not wrong yet.
      await user.click(year);
      await user.tab();
      expect(year).not.toHaveAttribute('aria-invalid');

      await user.type(year, '1950');
      expect(year).not.toHaveAttribute('aria-invalid');
      await user.tab();
      expect(fields.getByText('ต้องเป็นปี พ.ศ. 4 หลัก เช่น 2491')).toBeVisible();
      expect(year).toHaveAttribute('aria-invalid', 'true');
      expect(year).toHaveAccessibleDescription('ต้องเป็นปี พ.ศ. 4 หลัก เช่น 2491');
      // The day and the month are not what is wrong.
      expect(fields.getByLabelText('วัน')).not.toHaveAttribute('aria-invalid');

      await user.clear(year);
      await user.type(year, '2493');
      expect(year).not.toHaveAttribute('aria-invalid');
      expect(fields.queryByText('ต้องเป็นปี พ.ศ. 4 หลัก เช่น 2491')).not.toBeInTheDocument();
    }
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says so only once a press that left the box is over, so nothing moves from under it (#109)', async () => {
    serve(UNIT_STAFF_ME);
    renderAt('/people/new');
    const user = await openForm();
    const assessed = within(screen.getByRole('group', { name: 'วันที่ประเมิน' }));
    await user.type(assessed.getByLabelText('ปี (พ.ศ.)'), '1950');

    const elsewhere = screen.getByRole('radio', { name: 'หญิง' });
    await user.pointer({ keys: '[MouseLeft>]', target: elsewhere });
    expect(assessed.getByLabelText('ปี (พ.ศ.)')).not.toHaveFocus();
    expect(assessed.queryByText('ต้องเป็นปี พ.ศ. 4 หลัก เช่น 2491')).not.toBeInTheDocument();

    await user.pointer({ keys: '[/MouseLeft]', target: elsewhere });
    expect(elsewhere).toBeChecked();
    expect(await assessed.findByText('ต้องเป็นปี พ.ศ. 4 หลัก เช่น 2491')).toBeVisible();
  });

  // Characterization: the limit a year of birth already had.
  it.each([
    ['2026', false],
    ['2399', false],
    ['2400', true],
  ])('takes %s for a Buddhist Era year: %s (#109)', async (typed, taken) => {
    serve(UNIT_STAFF_ME);
    renderAt('/people/new');
    const user = await openForm();
    const year = within(screen.getByRole('group', { name: 'วันที่ประเมิน' })).getByLabelText(
      'ปี (พ.ศ.)',
    );
    await user.type(year, typed);
    await user.tab();
    if (taken) expect(year).not.toHaveAttribute('aria-invalid');
    else expect(year).toHaveAttribute('aria-invalid', 'true');
  });

  it('says the same of a year of birth alone, as soon as its box is left (#109)', async () => {
    serve(UNIT_STAFF_ME);
    renderAt('/people/new');
    const user = await openForm();
    await chooseBirth(user, 'ปีเกิดเท่านั้น');
    const year = screen.getByLabelText('ปีเกิด (พ.ศ.)');

    await user.type(year, '1950');
    expect(year).not.toHaveAttribute('aria-invalid');
    await user.tab();

    expect(year).toHaveAttribute('aria-invalid', 'true');
    expect(year).toHaveAccessibleDescription('ต้องเป็นปี พ.ศ. 4 หลัก เช่น 2491');
  });

  it('does not save a date in a Common Era year, and leads to the year to correct (#109)', async () => {
    const calls = serve(UNIT_STAFF_ME);
    renderAt('/people/new');
    const user = await fillMinimum();
    const assessed = within(screen.getByRole('group', { name: 'วันที่ประเมิน' }));
    const year = assessed.getByLabelText('ปี (พ.ศ.)');
    await user.clear(year);
    await user.type(year, '1950');

    await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));

    const alert = await screen.findByRole('alert');
    await user.click(
      within(alert).getByRole('link', { name: 'วันที่ประเมิน: ต้องเป็นปี พ.ศ. 4 หลัก เช่น 2491' }),
    );
    expect(year).toHaveFocus();
    expect(calls.some(isSave)).toBe(false);
  });

  it('offers the confirmed sources of a Recorded Age in their order, and sends the one chosen (#104)', async () => {
    const calls = serve(UNIT_STAFF_ME);
    renderAt('/people/new');
    const user = await fillMinimum();

    const source = screen.getByLabelText('ผู้ให้ข้อมูลอายุ');
    expect(
      within(source)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['เลือก', 'เจ้าตัว', 'ญาติ', 'ผู้ดูแล', 'อสม.', 'เอกสาร']);

    await user.type(screen.getByLabelText('อายุที่บันทึก (ปี)'), '76');
    const asOf = screen.getByRole('group', { name: 'อายุนี้ ณ วันที่' });
    await user.type(within(asOf).getByLabelText('วัน'), '1');
    await user.selectOptions(within(asOf).getByLabelText('เดือน'), 'มิถุนายน');
    await user.type(within(asOf).getByLabelText('ปี (พ.ศ.)'), '2569');
    await user.selectOptions(source, 'อสม.');
    await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));

    await screen.findByText('ลงทะเบียนแล้ว');
    expect(calls.find(isSave)?.body).toMatchObject({
      recordedAge: { years: 76, asOf: '2026-06-01', source: 'a_health_volunteer' },
    });
  });

  it('says a Socially Active result gives no reason to register, and does not send it', async () => {
    const calls = serve(UNIT_STAFF_ME);
    renderAt('/people/new');
    const user = await fillMinimum('15');

    expect(screen.getByText(/ติดสังคม: ยังไม่มีเหตุให้อยู่ในทะเบียน/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));

    // The one save-failure message (#26); the keyboard goes to the score to correct it.
    const message = await screen.findByRole('alert');
    expect(within(message).getByText('ยังไม่ได้บันทึก')).toBeInTheDocument();
    expect(
      within(message).getByText('คะแนน ADL นี้อยู่ในระดับติดสังคม จึงยังไม่มีเหตุให้อยู่ในทะเบียน ตรวจคะแนนอีกครั้ง'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('คะแนน ADL รวม')).toHaveFocus());
    expect(calls.some(isSave)).toBe(false);
  });

  it('names what is still missing instead of sending an incomplete registration', async () => {
    const calls = serve(UNIT_STAFF_ME);
    renderAt('/people/new');

    const user = await openForm();
    await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('ยังบันทึกไม่ได้');
    await waitFor(() => expect(alert).toHaveFocus());
    expect(within(alert).getByRole('link', { name: 'ชื่อ: ยังไม่ได้กรอก' })).toBeVisible();
    // Only the given name is asked for.
    expect(within(alert).queryByRole('link', { name: /^(คำนำหน้า|นามสกุล):/ })).toBeNull();
    const name = screen.getByLabelText('ชื่อ');
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveAccessibleDescription('ยังไม่ได้กรอก');
    expect(calls.some(isSave)).toBe(false);
  });

  it('tells a value that is not valid apart from one that is missing, beside the field', async () => {
    const calls = serve(UNIT_STAFF_ME);
    renderAt('/people/new');
    const user = await fillMinimum('25');
    const assessed = screen.getByRole('group', { name: 'วันที่ประเมิน' });
    await user.clear(within(assessed).getByLabelText('วัน'));
    await user.type(within(assessed).getByLabelText('วัน'), '31');
    await user.selectOptions(within(assessed).getByLabelText('เดือน'), 'กุมภาพันธ์');

    await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));

    const alert = await screen.findByRole('alert');
    expect(
      within(alert).getByRole('link', { name: 'คะแนน ADL รวม: ต้องเป็นตัวเลข 0–20' }),
    ).toBeVisible();
    expect(within(alert).getByRole('link', { name: 'วันที่ประเมิน: ไม่มีวันนี้ในปฏิทิน' })).toBeVisible();
    expect(screen.getByLabelText('คะแนน ADL รวม')).toHaveAccessibleDescription('ต้องเป็นตัวเลข 0–20');
    expect(within(assessed).getByText('ไม่มีวันนี้ในปฏิทิน')).toBeVisible();
    expect(calls.some(isSave)).toBe(false);
  });

  it('lets District Health Office Staff choose a unit or Unassigned', async () => {
    const calls = serve(DISTRICT_STAFF_ME);
    renderAt('/people/new');
    const user = await fillMinimum();

    await user.selectOptions(screen.getByLabelText('หน่วยบริการหลักที่รับผิดชอบ'), 'ยังไม่มีหน่วยรับผิดชอบ');
    await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));

    await screen.findByText('ลงทะเบียนแล้ว');
    expect(calls.find(isSave)?.body).toMatchObject({
      responsibleUnit: { kind: 'unassigned' },
    });
  });

  it('states a refused registration plainly and keeps what was entered', async () => {
    serve(UNIT_STAFF_ME, (call) =>
      isSave(call)
        ? Response.json({ error: { code: 'FUTURE_DATE', message: 'x' } }, { status: 422 })
        : undefined,
    );
    renderAt('/people/new');
    const user = await fillMinimum();

    await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));

    expect(await screen.findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(
      'วันที่ต้องไม่เลยวันนี้',
    );
    expect(screen.getByLabelText('คำนำหน้า')).toHaveValue('nang');
    expect(screen.getByLabelText('ชื่อ')).toHaveValue('  สมศรี  ');
    expect(screen.getByLabelText('นามสกุล')).toHaveValue('ลงทะเบียน');
  });
});

describe('the person page (#12)', () => {
  it('reads the Person by the handle in the fragment, never by a Person ID in the path', async () => {
    const calls = serve(UNIT_STAFF_ME);
    renderAt('/person#handle-one');

    expect(await screen.findByRole('heading', { name: 'นางสมมติ ทดสอบ' })).toBeVisible();
    expect(calls.map((call) => call.path)).toContain('/api/modules/registry/people/handle-one');
  });

  it.each([
    ['the ordinary list', null, 'กลับไปรายชื่อ', '/people'],
    [
      'the list it was opened from',
      { wayBack: { path: '/flood/events/e-1?page=2', label: 'รายชื่อในเหตุการณ์น้ำท่วม' } },
      'รายชื่อในเหตุการณ์น้ำท่วม',
      '/flood/events/e-1?page=2',
    ],
  ])('leads back to %s', async (_label, state, name, path) => {
    serve(UNIT_STAFF_ME);
    renderAt({ pathname: '/person', hash: '#handle-one', state });

    expect(await screen.findByRole('link', { name: `‹ ${name}` })).toHaveAttribute('href', path);
  });

  it('leads back to the page of the people list it was opened from', async () => {
    serve(UNIT_STAFF_ME);
    renderAt('/people?level=bed_bound');

    await userEvent.click(await screen.findByRole('link', { name: 'นางสมมติ ทดสอบ' }));

    expect(await screen.findByRole('link', { name: '‹ กลับไปรายชื่อ' })).toHaveAttribute(
      'href',
      '/people?level=bed_bound',
    );
  });

  it('shows the three parts of the name, one not recorded told in plain words and never as a gap', async () => {
    const parted = {
      ...PERSON,
      fullName: 'นาง สมศรี',
      nameParts: { nameTitle: 'nang', givenName: 'สมศรี', familyName: null },
    };
    serve(UNIT_STAFF_ME, (call) =>
      call.path === '/api/modules/registry/people/handle-one'
        ? Response.json({ person: parted })
        : undefined,
    );
    renderAt('/person#handle-one');

    expect(await screen.findByRole('heading', { name: 'นาง สมศรี' })).toBeVisible();
    const identity = screen.getByRole('region', { name: 'ตัวตน' });
    expect(identity).toHaveTextContent('คำนำหน้า: นาง ชื่อ: สมศรี นามสกุล: ไม่ได้ระบุ');
  });

  it('shows all three parts of a name that has them', async () => {
    const parted = {
      ...PERSON,
      fullName: 'นาง สมศรี ทดสอบ',
      nameParts: { nameTitle: 'nang', givenName: 'สมศรี', familyName: 'ทดสอบ' },
    };
    serve(UNIT_STAFF_ME, (call) =>
      call.path === '/api/modules/registry/people/handle-one'
        ? Response.json({ person: parted })
        : undefined,
    );
    renderAt('/person#handle-one');

    expect(await screen.findByRole('heading', { name: 'นาง สมศรี ทดสอบ' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'ตัวตน' })).toHaveTextContent(
      'คำนำหน้า: นาง ชื่อ: สมศรี นามสกุล: ทดสอบ',
    );
  });

  it('shows a name recorded before it had parts as it was recorded', async () => {
    serve(UNIT_STAFF_ME, (call) =>
      call.path === '/api/modules/registry/people/handle-one'
        ? Response.json({ person: { ...PERSON, nameParts: null } })
        : undefined,
    );
    renderAt('/person#handle-one');

    const identity = await screen.findByRole('region', { name: 'ตัวตน' });
    expect(identity).toHaveTextContent('ชื่อ-สกุลตามที่บันทึก: นางสมมติ ทดสอบ');
    expect(identity).not.toHaveTextContent('คำนำหน้า');
  });

  it('shows the header, both statuses apart, and what is still to complete', async () => {
    serve(UNIT_STAFF_ME);
    renderAt('/person#handle-one');

    await screen.findByRole('heading', { name: 'นางสมมติ ทดสอบ' });
    expect(screen.getByText('ประมาณ 78 ปี (จากปีเกิด) · หญิง')).toBeVisible();
    expect(screen.getByText('สถานะการขึ้นทะเบียน: อยู่ในทะเบียน')).toBeVisible();
    expect(screen.getByText('สถานะการมีชีวิต: มีชีวิต')).toBeVisible();
    const toComplete = screen.getByRole('region', { name: 'ยังต้องเพิ่ม' });
    expect(
      within(toComplete)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['เลขประจำตัวประชาชน', 'พิกัดที่อยู่', 'ผู้ดูแล', 'อุปกรณ์การแพทย์']);
  });

  it('shows each section with when and by whom it was recorded, and unknowns as unknown', async () => {
    serve(UNIT_STAFF_ME);
    renderAt('/person#handle-one');

    const health = await screen.findByRole('region', { name: 'สุขภาพ' });
    expect(health).toHaveTextContent(
      'การประเมิน ADL: คะแนน 3/20 · ประเมินเมื่อ 12 ธ.ค. 2569 · บันทึก 13 ธ.ค. 2569 โดย สมศรี ทดสอบ',
    );
    const dwelling = screen.getByRole('region', { name: 'ที่อยู่อาศัย' });
    expect(within(dwelling).getByText('12/1 บ้านทดสอบเหนือ ม.1 ต.ตำบลสมมติหนึ่ง')).toBeVisible();
    expect(within(dwelling).getByText('ไม่มีพิกัด')).toBeVisible();
    const identity = screen.getByRole('region', { name: 'ตัวตน' });
    expect(within(identity).getByText('ปีเกิด พ.ศ. 2491')).toBeVisible();
    // Each fact with its own stamp: who they are, and the national ID.
    expect(within(identity).getAllByText('· บันทึก 13 ธ.ค. 2569 โดย สมศรี ทดสอบ')).toHaveLength(2);
    expect(within(identity).getByText(/ไม่มีบัตรประชาชน/)).toBeVisible();
    const care = screen.getByRole('region', { name: 'เครือข่ายผู้ดูแล' });
    expect(within(care).getByText('ผู้ดูแลยังไม่บันทึก')).toBeVisible();
  });

  it.each([
    ['a_relative', 'ญาติ'],
    ['a_caregiver', 'ผู้ดูแล'],
    ['a_health_volunteer', 'อสม.'],
  ])(
    'shows a Recorded Age stated by %s, with its date, beside an unknown Date of Birth',
    async (source, statedBy) => {
      serve(UNIT_STAFF_ME, (call) =>
        call.path.startsWith('/api/modules/registry/people/')
          ? Response.json({
              person: {
                ...PERSON,
                age: { years: 70, basis: 'recorded', asOf: '2020-06-01' },
                dateOfBirth: { precision: 'unknown' },
                recordedAge: { years: 70, asOf: '2020-06-01', source },
              },
            })
          : undefined,
      );
      renderAt('/person#handle-one');

      expect(
        await screen.findByText(`70 ปี เมื่อ 1 มิ.ย. 2563 (อายุที่บันทึก จาก${statedBy}) · หญิง`),
      ).toBeVisible();
      const identity = screen.getByRole('region', { name: 'ตัวตน' });
      expect(within(identity).getByText('ไม่ทราบวันเกิด')).toBeVisible();
    },
  );

  it('shows Unassigned and an unknown age in the data-quality language', async () => {
    serve(DISTRICT_STAFF_ME, (call) =>
      call.path.startsWith('/api/modules/registry/people/')
        ? Response.json({
            person: {
              ...PERSON,
              age: null,
              dateOfBirth: { precision: 'unknown' },
              vitalStatus: 'unknown',
              responsibleUnit: { kind: 'unassigned' },
              toComplete: ['date_of_birth', ...PERSON.toComplete, 'responsible_unit'],
            },
          })
        : undefined,
    );
    renderAt('/person#handle-one');

    expect(await screen.findByText('ไม่ทราบอายุ')).toBeVisible();
    expect(screen.getByText('ไม่ทราบสถานะการมีชีวิต')).toBeVisible();
    expect(screen.getAllByText('ยังไม่มีหน่วยรับผิดชอบ')[0]).toBeVisible();
  });

  it('shows a number not yet entered as something still to complete, not as a settled answer', async () => {
    serve(UNIT_STAFF_ME, (call) =>
      call.path.startsWith('/api/modules/registry/people/')
        ? Response.json({
            person: { ...PERSON, nationalId: { answer: 'reason', reason: 'number_pending_entry' } },
          })
        : undefined,
    );
    renderAt('/person#handle-one');

    const identity = await screen.findByRole('region', { name: 'ตัวตน' });
    expect(within(identity).getByText('มีเลขแล้ว รอบันทึกในระบบ')).toBeVisible();
    expect(document.title).toBe('หน้าบุคคล · Care Map');
  });

  it('says the Person cannot be opened when the handle is not in reach', async () => {
    serve(UNIT_STAFF_ME, (call) =>
      call.path.startsWith('/api/modules/registry/people/')
        ? Response.json({ error: { code: 'PERSON_NOT_FOUND', message: 'x' } }, { status: 404 })
        : undefined,
    );
    renderAt('/person#handle-other');

    expect(await screen.findByText('เปิดหน้าบุคคลนี้ไม่ได้')).toBeVisible();
    expect(screen.getByRole('link', { name: 'กลับไปที่คนในความดูแล' })).toHaveAttribute(
      'href',
      '/people',
    );
  });
});

/** Fakes the browser's geolocation: one answer to every request for the position. */
function fakeGeolocation(
  answer:
    { coords: { latitude: number; longitude: number; accuracy: number } } | { code: 1 | 2 | 3 },
) {
  const getCurrentPosition = vi.fn(
    (success: PositionCallback, failure?: PositionErrorCallback | null) => {
      if ('coords' in answer) success(answer as unknown as GeolocationPosition);
      else failure?.({ ...answer, message: '', PERMISSION_DENIED: 1 } as GeolocationPositionError);
    },
  );
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition },
  });
  return getCurrentPosition;
}

describe('the history of the Primary Responsible Unit (Spec #4 story 99)', () => {
  it('shows the unit assigned by the District Health Office with who assigned it, when and why, and who was responsible before', async () => {
    serve(UNIT_STAFF_ME, (call) =>
      call.path === '/api/modules/registry/people/handle-one'
        ? Response.json({
            person: {
              ...PERSON,
              careHistory: [
                {
                  responsibleUnit: PERSON.responsibleUnit,
                  from: '2026-12-14T03:00:00.000Z',
                  to: null,
                  recordedBy: 'สมชาย สาธารณสุขอำเภอ ทดสอบ',
                  reason: 'โทรสอบถาม รพ.สต. แล้ว ยืนยันว่าดูแลอยู่',
                },
                {
                  responsibleUnit: { kind: 'unassigned' },
                  from: '2026-12-13T03:00:00.000Z',
                  to: '2026-12-14T03:00:00.000Z',
                  recordedBy: 'สมศรี ทดสอบ',
                  reason: null,
                },
              ],
            },
          })
        : undefined,
    );
    renderAt('/person#handle-one');

    const care = await screen.findByRole('region', { name: 'หน่วยรับผิดชอบ' });
    const header = screen.getByRole('heading', { level: 1 }).closest('header')!;
    expect(
      within(header).getByText(
        'ตั้งแต่ 14 ธ.ค. 2569 · กำหนดโดย สมชาย สาธารณสุขอำเภอ ทดสอบ · เหตุผล: โทรสอบถาม รพ.สต. แล้ว ยืนยันว่าดูแลอยู่',
      ),
    ).toBeVisible();
    await userEvent.click(within(care).getByText('ประวัติหน่วยรับผิดชอบ (1)'));
    expect(within(care).getByText('ยังไม่มีหน่วยรับผิดชอบ')).toBeVisible();
    expect(
      within(care).getByText('13 ธ.ค. 2569 – 14 ธ.ค. 2569 · กำหนดโดย สมศรี ทดสอบ'),
    ).toBeVisible();
  });
});

describe('the Primary Responsible Unit with no assignment behind it', () => {
  // Characterization: a registration states no reason, so the line says since when and by whom only.
  it('shows a Person registered to the unit with since when, and no reason or earlier period', async () => {
    serve(UNIT_STAFF_ME);
    renderAt('/person#handle-one');

    const care = await screen.findByRole('region', { name: 'หน่วยรับผิดชอบ' });
    const header = screen.getByRole('heading', { level: 1 }).closest('header')!;
    expect(within(header).getByText('รพ.สต.ทดสอบหนึ่ง')).toBeVisible();
    expect(within(header).getByText('ตั้งแต่ 13 ธ.ค. 2569 · กำหนดโดย สมศรี ทดสอบ')).toBeVisible();
    expect(within(care).queryByText(/ประวัติ/)).not.toBeInTheDocument();
  });
});

describe('a Dwelling location (#17)', () => {
  it('keeps a row whose Dwelling has no location in the list, marked as having none', async () => {
    serve(UNIT_STAFF_ME);
    renderAt('/people');

    const rows = within(await screen.findByRole('table')).getAllByRole('row');
    expect(within(rows[2]!).getByText('ไม่มีพิกัด')).toBeVisible();
    expect(within(rows[1]!).queryByText('ไม่มีพิกัด')).toBeNull();
  });

  it('keeps a Person with no Residence in the list, with their place marked as not recorded (#21)', async () => {
    serve(UNIT_STAFF_ME, (call) =>
      call.path === '/api/modules/registry/people'
        ? Response.json({
            ...PAGE_ONE,
            people: [{ ...PAGE_ONE.people[0], village: null, location: 'none' }],
          })
        : undefined,
    );
    renderAt('/people');

    const rows = within(await screen.findByRole('table')).getAllByRole('row');
    expect(within(rows[1]!).getByText('ยังไม่บันทึกที่อยู่')).toBeVisible();
    expect(within(rows[1]!).queryByText('ไม่มีพิกัด')).toBeNull();
  });

  it('flags a Person whose data waits for the office in the list, and nobody else (Spec #4 story 46)', async () => {
    serve(UNIT_STAFF_ME);
    renderAt('/people');

    const rows = within(await screen.findByRole('table')).getAllByRole('row');
    expect(within(rows[1]!).getByText('พิกัดไม่ตรงตำบล รอ สสอ. ทบทวน')).toBeVisible();
    expect(within(rows[2]!).queryByText(/รอ สสอ\. ทบทวน/)).toBeNull();
  });

  it('shows how far to trust a verified location, and a village sent to Data Quality Review', async () => {
    serve(UNIT_STAFF_ME, (call) =>
      call.path.endsWith('/handle-one')
        ? Response.json({
            person: {
              ...PERSON,
              dwelling: {
                ...PERSON.dwelling,
                location: { state: 'verified', accuracyMeters: 12.4 },
                dataQualityReviews: ['registry.village_location_mismatch'],
              },
            },
          })
        : undefined,
    );
    renderAt('/person#handle-one');

    const dwelling = await screen.findByRole('region', { name: 'ที่อยู่อาศัย' });
    expect(within(dwelling).getByText('ยืนยันพิกัดแล้ว ±12 ม.')).toBeVisible();
    expect(within(dwelling).getByText('พิกัดไม่ตรงตำบล รอ สสอ. ทบทวน')).toBeVisible();
  });

  it('records the location taken from this device as verified, sent only to Care Map', async () => {
    const calls = serve(UNIT_STAFF_ME);
    fakeGeolocation({ coords: { latitude: 0.05, longitude: 0.04, accuracy: 12.4 } });
    renderAt('/people/new');
    const user = await fillMinimum();

    await user.click(screen.getByRole('button', { name: 'ใช้ตำแหน่งจากเครื่องนี้' }));
    expect(await screen.findByText('พิกัดยืนยันจากเครื่องนี้ คลาดเคลื่อนประมาณ ±12 ม.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));

    await screen.findByText('ลงทะเบียนแล้ว');
    const post = calls.find(isSave);
    expect(post?.body).toEqual({
      ...MINIMUM_BODY,
      dwelling: {
        ...MINIMUM_BODY.dwelling,
        location: { state: 'verified', latitude: 0.05, longitude: 0.04, accuracyMeters: 12.4 },
      },
    });
    // The position goes to Care Map's own API and nowhere else (ADR-0031).
    const sentTo = vi
      .mocked(fetch)
      .mock.calls.map(
        ([input]) =>
          new URL(String(input instanceof Request ? input.url : input), 'https://caremap.test'),
      );
    expect(
      sentTo.every(
        (url) => url.origin === 'https://caremap.test' && url.pathname.startsWith('/api/'),
      ),
    ).toBe(true);
  });

  it('keeps the focus on the button while it looks for the position, and asks only once', async () => {
    serve(UNIT_STAFF_ME);
    // A position that never comes.
    const asked = vi.fn();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition: asked },
    });
    renderAt('/people/new');
    const user = await fillMinimum();

    await user.click(screen.getByRole('button', { name: 'ใช้ตำแหน่งจากเครื่องนี้' }));
    const locating = screen.getByRole('button', { name: 'กำลังหาตำแหน่ง…' });
    expect(locating).toHaveFocus();
    expect(screen.getByText('กำลังหาตำแหน่ง อาจใช้เวลาถึง 20 วินาที')).toBeVisible();
    expect(locating).toHaveAttribute('aria-disabled', 'true');
    await user.click(locating);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it("offers the control as the house's optional location, described by what it does", async () => {
    serve(UNIT_STAFF_ME);
    renderAt('/people/new');
    await openForm();

    const group = await screen.findByRole('group', { name: 'พิกัดบ้าน (ไม่บังคับ)' });
    expect(
      within(group).getByRole('button', { name: 'ใช้ตำแหน่งจากเครื่องนี้' }),
    ).toHaveAccessibleDescription('กดเมื่ออยู่ที่บ้านหลังนี้ ตำแหน่งส่งไปที่ Care Map เท่านั้น ไม่มีพิกัดก็บันทึกได้');
    expect(within(group).getByText('Care Map')).toHaveAttribute('lang', 'en');
  });

  it('keeps the keyboard on the next control after a fix comes and after it is dropped', async () => {
    serve(UNIT_STAFF_ME);
    fakeGeolocation({ coords: { latitude: 0.05, longitude: 0.04, accuracy: 9 } });
    renderAt('/people/new');
    const user = await fillMinimum();

    await user.click(screen.getByRole('button', { name: 'ใช้ตำแหน่งจากเครื่องนี้' }));
    const button = await screen.findByRole('button', { name: 'ไม่ใช้ตำแหน่งนี้' });
    await waitFor(() => expect(button).toHaveFocus());
    await user.click(button);
    expect(screen.getByRole('button', { name: 'ใช้ตำแหน่งจากเครื่องนี้' })).toHaveFocus();
  });

  it('does not take a fix coarser than 100 metres, and says so', async () => {
    const calls = serve(UNIT_STAFF_ME);
    fakeGeolocation({ coords: { latitude: 0.05, longitude: 0.04, accuracy: 1500 } });
    renderAt('/people/new');
    const user = await fillMinimum();

    await user.click(screen.getByRole('button', { name: 'ใช้ตำแหน่งจากเครื่องนี้' }));
    expect(
      await screen.findByText('ตำแหน่งหยาบเกินไป คลาดเคลื่อน ±1,500 ม. ลองอีกครั้งกลางแจ้ง ไม่มีพิกัดก็บันทึกได้'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));

    await screen.findByText('ลงทะเบียนแล้ว');
    expect(calls.find(isSave)?.body).toEqual(MINIMUM_BODY);
  });

  it('lets a location taken in the wrong place be dropped before saving', async () => {
    const calls = serve(UNIT_STAFF_ME);
    fakeGeolocation({ coords: { latitude: 0.05, longitude: 0.04, accuracy: 30 } });
    renderAt('/people/new');
    const user = await fillMinimum();

    await user.click(screen.getByRole('button', { name: 'ใช้ตำแหน่งจากเครื่องนี้' }));
    await user.click(await screen.findByRole('button', { name: 'ไม่ใช้ตำแหน่งนี้' }));
    await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));

    await screen.findByText('ลงทะเบียนแล้ว');
    expect(calls.find(isSave)?.body).toEqual(MINIMUM_BODY);
  });

  it.each([
    [1, 'เครื่องนี้ไม่อนุญาตให้ใช้ตำแหน่ง เปิดสิทธิ์ตำแหน่งให้เว็บนี้ในการตั้งค่าเบราว์เซอร์ แล้วกดอีกครั้ง ไม่มีพิกัดก็บันทึกได้'],
    [2, 'หาตำแหน่งไม่ได้ในตอนนี้ ลองอีกครั้งกลางแจ้ง ไม่มีพิกัดก็บันทึกได้'],
    [3, 'หาตำแหน่งไม่ได้ในตอนนี้ ลองอีกครั้งกลางแจ้ง ไม่มีพิกัดก็บันทึกได้'],
  ] as const)(
    'states plainly why no position came (code %i), and still saves',
    async (code, said) => {
      const calls = serve(UNIT_STAFF_ME);
      fakeGeolocation({ code });
      renderAt('/people/new');
      const user = await fillMinimum();

      await user.click(screen.getByRole('button', { name: 'ใช้ตำแหน่งจากเครื่องนี้' }));
      expect(await screen.findByText(said)).toBeVisible();
      await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));

      await screen.findByText('ลงทะเบียนแล้ว');
      expect(calls.find(isSave)?.body).toEqual(MINIMUM_BODY);
    },
  );
});

const VILLAGE_DWELLINGS = {
  dwellings: [
    {
      handle: 'dwelling-seven',
      houseNumber: '7',
      residents: ['นางสมมติ ภรรยา', 'นายสมมติ เจ้าบ้าน'],
      location: 'none',
    },
    {
      handle: 'dwelling-nine',
      houseNumber: '9',
      residents: ['นายตัวอย่าง ลำพัง'],
      location: 'verified',
    },
  ],
};

/** Answers the Dwellings of village 99010102 (ม.2) with VILLAGE_DWELLINGS, and any other village with none. */
const villageDwellings: Handler = (call) =>
  call.path === '/api/modules/registry/dwellings'
    ? Response.json(call.search === '?village=99010102' ? VILLAGE_DWELLINGS : { dwellings: [] })
    : undefined;

describe('choosing a Dwelling someone already lives at (#17)', () => {
  it('registers the Person at a house chosen from the village, by who lives there', async () => {
    const calls = serve(UNIT_STAFF_ME, villageDwellings);
    renderAt('/people/new');
    const user = await fillMinimum();

    await user.click(screen.getByRole('radio', { name: 'บ้านที่มีคนในความดูแลอยู่แล้ว' }));
    const houses = await screen.findByRole('group', { name: 'บ้านใน ม.2 บ้านทดสอบใต้' });
    expect(within(houses).getByText('นางสมมติ ภรรยา, นายสมมติ เจ้าบ้าน')).toBeVisible();
    expect(within(houses).getByText('ไม่มีพิกัด')).toBeVisible();
    expect(screen.queryByLabelText('บ้านเลขที่')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'พิกัดบ้าน (ไม่บังคับ)' })).not.toBeInTheDocument();
    await user.click(within(houses).getByRole('radio', { name: /บ้านเลขที่ 7/ }));
    await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));

    await screen.findByText('ลงทะเบียนแล้ว');
    expect(calls.find(isSave)?.body).toEqual({
      ...MINIMUM_BODY,
      dwelling: { handle: 'dwelling-seven' },
    });
  });
});

const RELOCATION_PATH = '/api/modules/registry/people/handle-one/relocation';

describe('a Relocation (#17)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('moves the Person to a new house from the day they moved, and says the responsible unit stays as it was', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-14T03:00:00.000Z'));
    const calls = serve(UNIT_STAFF_ME, (call) =>
      call.method === 'POST' && call.path === RELOCATION_PATH
        ? Response.json({ relocated: true })
        : villageDwellings(call),
    );
    renderAt('/person#handle-one');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('link', { name: 'ย้ายที่พักอาศัย' }));
    expect(await screen.findByRole('heading', { name: 'ย้ายที่พักอาศัย' })).toBeVisible();
    expect(screen.getByText('12/1 บ้านทดสอบเหนือ ม.1 ต.ตำบลสมมติหนึ่ง')).toBeVisible();
    await user.selectOptions(screen.getByLabelText('ตำบล'), 'ตำบลสมมติหนึ่ง');
    await user.selectOptions(screen.getByLabelText('หมู่บ้าน'), 'ม.2 บ้านทดสอบใต้');
    await user.type(screen.getByLabelText('บ้านเลขที่'), '3');
    // The day they moved starts as today (GLOSSARY: Effective Time).
    const moved = screen.getByRole('group', { name: 'วันที่ย้าย' });
    expect(within(moved).getByLabelText('วัน')).toHaveValue('14');
    expect(within(moved).getByLabelText('ปี (พ.ศ.)')).toHaveValue('2569');
    // Said before saving too: the move leaves the responsible unit as it is.
    expect(screen.getByText('หลังย้าย หน่วยบริการหลักที่รับผิดชอบยังเป็น รพ.สต.ทดสอบหนึ่ง')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'บันทึกการย้าย' }));

    const notice = (await screen.findByText('ย้ายที่พักอาศัยแล้ว')).closest('[role="status"]');
    expect(notice).toBeInstanceOf(HTMLElement);
    expect(
      within(notice as HTMLElement).getByText(
        'หน่วยบริการหลักที่รับผิดชอบยังเป็น รพ.สต.ทดสอบหนึ่ง ถ้าหน่วยอื่นควรดูแลต่อ ให้ขอโอนความรับผิดชอบผ่าน สสอ.',
      ),
    ).toBeVisible();
    // The keyboard and the view go to what was saved, wherever the form was scrolled to.
    await waitFor(() => expect(notice).toHaveFocus());
    // The matcher's text is compared with the page's text after its no-break spaces collapse.
    expect(screen.getByText(/^อยู่ที่นี่ตั้งแต่ 13 ธ.ค. 2569/)).toBeVisible();
    expect(calls.find(isSave)).toMatchObject({
      path: RELOCATION_PATH,
      body: {
        dwelling: { houseNumber: '3', villageCode: '99010102' },
        effectiveDate: '2026-12-14',
      },
    });
  });
});

// Characterization: the picker and the shared form parts were built with the slices above.
describe('choosing a Dwelling, when it cannot go on (#17)', () => {
  it('names the house still to choose, and sends nothing', async () => {
    const calls = serve(UNIT_STAFF_ME, villageDwellings);
    renderAt('/people/new');
    const user = await fillMinimum();

    await user.click(screen.getByRole('radio', { name: 'บ้านที่มีคนในความดูแลอยู่แล้ว' }));
    await screen.findByRole('group', { name: 'บ้านใน ม.2 บ้านทดสอบใต้' });
    await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));

    expect(
      within(await screen.findByRole('alert')).getByRole('link', {
        name: 'บ้านที่มีคนในความดูแลอยู่แล้ว: ยังไม่ได้เลือกบ้าน',
      }),
    ).toBeVisible();
    expect(calls.some(isSave)).toBe(false);
  });

  it('says when no house of the village has someone in my scope, and points to a new house', async () => {
    serve(UNIT_STAFF_ME, villageDwellings);
    renderAt('/people/new');
    const user = await openForm();
    await user.selectOptions(screen.getByLabelText('ตำบล'), 'ตำบลสมมติหนึ่ง');
    await user.selectOptions(screen.getByLabelText('หมู่บ้าน'), 'ม.1 บ้านทดสอบเหนือ');

    await user.click(screen.getByRole('radio', { name: 'บ้านที่มีคนในความดูแลอยู่แล้ว' }));

    expect(
      await screen.findByText('หมู่บ้านนี้ยังไม่มีบ้านที่มีคนในความดูแลของคุณอยู่ เลือก “บ้านที่ยังไม่มีในระบบ” แทน'),
    ).toBeVisible();
  });

  it('moves the Person into a house someone already lives at, and says why a refused move saved nothing', async () => {
    const calls = serve(UNIT_STAFF_ME, (call) =>
      call.method === 'POST' && call.path === RELOCATION_PATH
        ? Response.json(
            { error: { code: 'BEFORE_CURRENT_RESIDENCE', message: 'x' } },
            { status: 422 },
          )
        : villageDwellings(call),
    );
    renderAt('/person/relocation#handle-one');
    const user = userEvent.setup();

    await user.selectOptions(await screen.findByLabelText('ตำบล'), 'ตำบลสมมติหนึ่ง');
    await user.selectOptions(screen.getByLabelText('หมู่บ้าน'), 'ม.2 บ้านทดสอบใต้');
    await user.click(screen.getByRole('radio', { name: 'บ้านที่มีคนในความดูแลอยู่แล้ว' }));
    await user.click(await screen.findByRole('radio', { name: /บ้านเลขที่ 9/ }));
    await user.click(screen.getByRole('button', { name: 'บันทึกการย้าย' }));

    const message = await screen.findByRole('group', { name: /ยังไม่ได้บันทึก/ });
    expect(
      within(message).getByText('วันที่ย้ายต้องไม่ก่อนวันที่เริ่มอยู่บ้านปัจจุบัน', { exact: false }),
    ).toBeInTheDocument();
    await waitFor(() => expect(message).toHaveFocus());
    expect(calls.find(isSave)?.body).toMatchObject({
      dwelling: { handle: 'dwelling-nine' },
    });
  });
});

describe('choosing a house, kept from going wrong (#17, design critique)', () => {
  it('warns that a typed house number is a house someone in my care lives at, and offers to choose it', async () => {
    const calls = serve(UNIT_STAFF_ME, villageDwellings);
    renderAt('/people/new');
    const user = await fillMinimum();
    expect(screen.getByRole('radio', { name: 'บ้านที่ยังไม่มีในระบบ' })).toBeChecked();

    await user.clear(screen.getByLabelText('บ้านเลขที่'));
    await user.type(screen.getByLabelText('บ้านเลขที่'), '7');
    expect(
      await screen.findByText('บ้านเลขที่ 7 ในหมู่บ้านนี้มีคนในความดูแลอยู่แล้ว: นางสมมติ ภรรยา, นายสมมติ เจ้าบ้าน'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'เลือกบ้านหลังนี้' }));

    const houses = screen.getByRole('group', { name: 'บ้านใน ม.2 บ้านทดสอบใต้' });
    expect(within(houses).getByRole('radio', { name: /บ้านเลขที่ 7/ })).toBeChecked();
    expect(within(houses).getByRole('radio', { name: /บ้านเลขที่ 7/ })).toHaveFocus();
    expect(screen.getByText('บ้านที่มีแต่คนของหน่วยอื่นจะไม่แสดงในรายการนี้')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));
    await screen.findByText('ลงทะเบียนแล้ว');
    expect(calls.find(isSave)?.body).toMatchObject({
      dwelling: { handle: 'dwelling-seven' },
    });
  });

  it.each([
    ['1', 'ต้องไม่ก่อนวันที่เริ่มอยู่บ้านปัจจุบัน (13\u00a0ธ.ค.\u00a02569)'],
    ['15', 'ต้องไม่เลยวันนี้'],
  ])(
    'says before sending that a move on day %s of December 2569 cannot be recorded',
    async (day, why) => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-14T03:00:00.000Z'));
      const calls = serve(UNIT_STAFF_ME, villageDwellings);
      renderAt('/person/relocation#handle-one');
      const user = userEvent.setup();
      await user.selectOptions(await screen.findByLabelText('ตำบล'), 'ตำบลสมมติหนึ่ง');
      await user.selectOptions(screen.getByLabelText('หมู่บ้าน'), 'ม.2 บ้านทดสอบใต้');
      await user.type(screen.getByLabelText('บ้านเลขที่'), '3');
      const moved = screen.getByRole('group', { name: 'วันที่ย้าย' });
      await user.clear(within(moved).getByLabelText('วัน'));
      await user.type(within(moved).getByLabelText('วัน'), day);

      await user.click(screen.getByRole('button', { name: 'บันทึกการย้าย' }));

      expect(
        within(await screen.findByRole('alert')).getByRole('link', { name: `วันที่ย้าย: ${why}` }),
      ).toBeVisible();
      expect(calls.some(isSave)).toBe(false);
      vi.useRealTimers();
    },
  );
});

const DWELLING = {
  houseNumber: '12/1',
  village: { code: '99010101', villageNumber: 1, name: 'บ้านทดสอบเหนือ' },
  subdistrict: { code: '990101', name: 'ตำบลสมมติหนึ่ง' },
  location: { state: 'none', accuracyMeters: null as number | null },
  residents: ['นางสมมติ ทดสอบ', 'นายสมมติ สามี'],
  othersCount: 1,
  residentsSeen: 'seen-three',
};
const DWELLING_PATH = '/api/modules/registry/dwellings/dwelling-one';

/** Answers the Dwelling being corrected, its correction with `answer`, and the village's houses. */
const correcting =
  (
    answer: () => Response = () => Response.json({ corrected: true }),
    dwelling = DWELLING,
  ): Handler =>
  (call) => {
    if (call.path === DWELLING_PATH) return Response.json({ dwelling });
    if (call.method === 'POST' && call.path === `${DWELLING_PATH}/correction`) return answer();
    return villageDwellings(call);
  };

describe('a Dwelling Correction (#17; #1 story 105)', () => {
  it('shows everyone living there before the correction, and says how many it is saved for', async () => {
    const calls = serve(UNIT_STAFF_ME, correcting());
    renderAt('/person#handle-one');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('link', { name: 'แก้ไขข้อมูลหลังคาเรือน' }));
    expect(await screen.findByRole('heading', { name: 'แก้ไขข้อมูลหลังคาเรือน' })).toBeVisible();
    const living = screen.getByRole('region', { name: 'คนที่อยู่บ้านหลังนี้ 3 คน' });
    expect(within(living).getByText('นางสมมติ ทดสอบ')).toBeVisible();
    expect(within(living).getByText('นายสมมติ สามี')).toBeVisible();
    expect(within(living).getByText('และอีก 1 คนในความรับผิดชอบของหน่วยอื่น')).toBeVisible();
    // The record as it stands, to put right.
    expect(screen.getByLabelText('บ้านเลขที่')).toHaveValue('12/1');
    expect(screen.getByLabelText('หมู่บ้าน')).toHaveValue('99010101');
    await user.clear(screen.getByLabelText('บ้านเลขที่'));
    await user.type(screen.getByLabelText('บ้านเลขที่'), '12/2');
    await user.click(screen.getByRole('button', { name: 'บันทึกการแก้ไขสำหรับ 3 คน' }));

    const notice = (await screen.findByText('แก้ไขข้อมูลหลังคาเรือนแล้ว')).closest('[role="status"]');
    expect(within(notice as HTMLElement).getByText('มีผลกับทุกคนที่อยู่บ้านหลังนี้ 3 คน')).toBeVisible();
    expect(calls.find(isSave)).toMatchObject({
      path: `${DWELLING_PATH}/correction`,
      body: { houseNumber: '12/2', villageCode: '99010101', residentsSeen: 'seen-three' },
    });
  });

  // Characterization: written after the page, which already says why.
  it('says why a correction was refused when who lives there changed, and keeps the form', async () => {
    serve(
      UNIT_STAFF_ME,
      correcting(() =>
        Response.json(
          { error: { code: 'RESIDENTS_CHANGED', message: 'changed' } },
          { status: 409 },
        ),
      ),
    );
    renderAt('/person/dwelling-correction#handle-one');
    const user = userEvent.setup();

    await user.clear(await screen.findByLabelText('บ้านเลขที่'));
    await user.type(screen.getByLabelText('บ้านเลขที่'), '12/2');
    await user.click(screen.getByRole('button', { name: 'บันทึกการแก้ไขสำหรับ 3 คน' }));

    expect(await screen.findByText(/มีคนย้ายเข้าหรือออกจากบ้านหลังนี้หลังจากเปิดหน้านี้/)).toBeVisible();
    expect(screen.getByRole('heading', { name: 'แก้ไขข้อมูลหลังคาเรือน' })).toBeVisible();
  });

  it('removes a wrong location recorded for the house, without taking a new one', async () => {
    const calls = serve(
      UNIT_STAFF_ME,
      correcting(undefined, {
        ...DWELLING,
        location: { state: 'verified', accuracyMeters: 8 },
      }),
    );
    renderAt('/person/dwelling-correction#handle-one');
    const user = userEvent.setup();

    expect(await screen.findByText('ยืนยันพิกัดแล้ว ±8 ม.')).toBeVisible();
    await user.click(screen.getByRole('checkbox', { name: 'พิกัดที่บันทึกไว้ผิด ลบออก' }));
    // Characterization (design critique F2): the removal is named before it is saved.
    expect(
      within(screen.getByRole('region', { name: 'สิ่งที่จะเปลี่ยน' })).getByText(
        'พิกัด: ลบพิกัดที่บันทึกไว้ หลังบันทึกบ้านหลังนี้จะไม่มีพิกัด',
      ),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'บันทึกการแก้ไขสำหรับ 3 คน' }));

    await screen.findByText('แก้ไขข้อมูลหลังคาเรือนแล้ว');
    expect(calls.find(isSave)?.body).toEqual({
      houseNumber: '12/1',
      villageCode: '99010101',
      location: { state: 'none' },
      residentsSeen: 'seen-three',
    });
  });

  it('shows what is recorded beside what it becomes, so the correction is checked before it is saved', async () => {
    serve(UNIT_STAFF_ME, correcting());
    renderAt('/person/dwelling-correction#handle-one');
    const user = userEvent.setup();

    const living = await screen.findByRole('region', { name: 'คนที่อยู่บ้านหลังนี้ 3 คน' });
    expect(
      within(living).getByText('ที่บันทึกไว้ตอนนี้: 12/1 บ้านทดสอบเหนือ ม.1 ต.ตำบลสมมติหนึ่ง'),
    ).toBeVisible();
    expect(screen.getByRole('group', { name: 'แก้เป็น' })).toBeVisible();
    await user.clear(screen.getByLabelText('บ้านเลขที่'));
    await user.type(screen.getByLabelText('บ้านเลขที่'), '12/2');

    const summary = screen.getByRole('region', { name: 'สิ่งที่จะเปลี่ยน' });
    expect(within(summary).getByText('บ้านเลขที่ 12/1 → 12/2')).toBeVisible();
  });

  // Characterization (design critique F4): written with the fix.
  it('says nothing was changed and sends nothing when the record is saved as it stands', async () => {
    const calls = serve(UNIT_STAFF_ME, correcting());
    renderAt('/person/dwelling-correction#handle-one');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'บันทึกการแก้ไขสำหรับ 3 คน' }));

    expect(screen.getByRole('region', { name: 'สิ่งที่จะเปลี่ยน' })).toHaveFocus();
    expect(screen.getByText(/ยังไม่ได้แก้อะไร/)).toBeVisible();
    expect(calls.filter(isSave)).toEqual([]);
  });
});
