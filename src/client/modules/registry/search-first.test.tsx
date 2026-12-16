import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { HUB } from '@/test/person-hub';

/**
 * Search-first registration and Duplicate Detection on the screens (#14), with the API
 * faked at the fetch boundary. Synthetic Data only.
 */

const UNIT = { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง' };
const me = (role: object) => ({
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['registry'],
  user: { userId: 'u-search', displayName: 'สมศรี ทดสอบ' },
  roles: [role],
});
const UNIT_STAFF = me({ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' });
const DISTRICT_STAFF = me({ role: 'district_health_office_staff' });

const OPTIONS = {
  subdistricts: [
    {
      code: '990101',
      name: 'ตำบลสมมติหนึ่ง',
      villages: [{ code: '99010101', villageNumber: 1, name: 'บ้านทดสอบเหนือ' }],
    },
  ],
  serviceUnits: [{ serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง', kind: 'other' }],
};

const found = (change: object = {}) => ({
  handle: 'handle-found',
  fullName: 'นางบัวเรียน สมมุติ',
  age: { years: 78, basis: 'year' },
  houseNumber: '12/1',
  village: { code: '99010101', villageNumber: 1, name: 'บ้านทดสอบเหนือ' },
  responsibleUnit: UNIT,
  registrationStatus: 'active',
  vitalStatus: 'alive',
  ...change,
});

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

const PEOPLE = '/api/modules/registry/people';

function serve(session: unknown, answers: (call: Call) => Response | undefined = () => undefined) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, 'https://caremap.test');
    if (url.pathname === '/api/me') return Response.json(session);
    const method = input instanceof Request ? input.method : (init?.method ?? 'GET');
    const text = input instanceof Request ? await input.clone().text() : init?.body;
    const body: unknown = text ? JSON.parse(String(text)) : undefined;
    const call = { method, path: url.pathname, search: url.search, body };
    calls.push(call);
    const answered = answers(call);
    if (answered) return answered;
    if (url.pathname === '/api/modules/registry/registration-options') {
      return Response.json(OPTIONS);
    }
    if (url.pathname === `${PEOPLE}/search`) return Response.json({ people: [], hasMore: false });
    return Response.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 });
  });
  return calls;
}

function renderAt(path: string) {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const searchAnswer =
  (people: object[], hasMore = false) =>
  (call: Call) =>
    call.path === `${PEOPLE}/search` ? Response.json({ people, hasMore }) : undefined;

/** Looks for a name, a birth year and a village, as registering begins. */
async function lookFor(user: UserEvent) {
  await user.type(await screen.findByLabelText('ชื่อ-สกุล'), 'นางบัวเรียม สมมุติ');
  await user.type(screen.getByLabelText('ปีเกิด (พ.ศ.)'), '2491');
  await user.selectOptions(screen.getByLabelText('ตำบล'), 'ตำบลสมมติหนึ่ง');
  await user.selectOptions(screen.getByLabelText('หมู่บ้าน'), 'ม.1 บ้านทดสอบเหนือ');
  await user.click(screen.getByRole('button', { name: 'ค้นหา' }));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('registering begins with a search (#1 story 71)', () => {
  it('offers no form until someone has been looked for', async () => {
    serve(UNIT_STAFF);
    renderAt('/people/new');

    expect(await screen.findByRole('button', { name: 'ค้นหา' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'บันทึกการลงทะเบียน' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ลงทะเบียนคนใหม่/ })).not.toBeInTheDocument();
  });

  it('shows who may be meant, each opening their page, and never puts the name in an address', async () => {
    const calls = serve(
      UNIT_STAFF,
      searchAnswer([
        found(),
        found({
          handle: 'handle-moved',
          fullName: 'นางบัวเรียง สมมุติ',
          age: null,
          houseNumber: null,
          village: null,
          registrationStatus: 'moved_out',
        }),
        found({ handle: 'handle-dead', fullName: 'นางบัวเลียม สมมุติ', vitalStatus: 'deceased' }),
      ]),
    );
    const user = userEvent.setup();
    renderAt('/people/new');

    await lookFor(user);

    const results = await screen.findByRole('region', { name: 'พบ 3 คนที่ใกล้เคียง' });
    expect(within(results).getByRole('heading', { name: 'พบ 3 คนที่ใกล้เคียง' })).toHaveFocus();
    const [alive, moved, dead] = within(results).getAllByRole('listitem');
    expect(within(alive!).getByRole('link', { name: 'นางบัวเรียน สมมุติ' })).toHaveAttribute(
      'href',
      '/person#handle-found',
    );
    expect(alive).toHaveTextContent('ประมาณ 78 ปี');
    expect(alive).toHaveTextContent('12/1 ม.1 บ้านทดสอบเหนือ');
    expect(alive).toHaveTextContent('ใช้งาน');
    expect(moved).toHaveTextContent('ย้ายออกนอกพื้นที่');
    expect(moved).toHaveTextContent('ไม่ทราบอายุ');
    expect(moved).toHaveTextContent('ไม่มีที่อยู่');
    expect(dead).toHaveTextContent('เสียชีวิต');
    const asked = calls.find((call) => call.path === `${PEOPLE}/search`);
    expect(asked).toMatchObject({
      method: 'POST',
      search: '',
      body: { name: 'นางบัวเรียม สมมุติ', birthYear: 1948, village: '99010101' },
    });
  });

  it('carries what was looked for into the form, once nobody found is the one', async () => {
    serve(UNIT_STAFF, searchAnswer([found()]));
    const user = userEvent.setup();
    renderAt('/people/new');
    await lookFor(user);

    await user.click(await screen.findByRole('button', { name: 'ไม่ใช่คนเหล่านี้ ลงทะเบียนคนใหม่' }));

    expect(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'ค้นหา' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('ชื่อ-สกุล')).toHaveValue('นางบัวเรียม สมมุติ');
    expect(screen.getByRole('radio', { name: 'ปีเกิดเท่านั้น' })).toBeChecked();
    expect(screen.getByLabelText('ปีเกิด (พ.ศ.)')).toHaveValue('2491');
    expect(screen.getByLabelText('หมู่บ้าน')).toHaveValue('99010101');
    expect(screen.getByRole('heading', { name: 'ข้อมูลของคนใหม่' })).toHaveFocus();
  });

  it('keeps what was typed in the form when going back to search again', async () => {
    serve(UNIT_STAFF);
    const user = userEvent.setup();
    renderAt('/people/new');
    await lookFor(user);
    await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));
    await user.type(screen.getByLabelText('บ้านเลขที่'), '99/1');

    await user.click(screen.getByRole('button', { name: '‹ กลับไปค้นหา' }));
    await user.clear(screen.getByLabelText('ชื่อ-สกุล'));
    await user.type(screen.getByLabelText('ชื่อ-สกุล'), 'นางอื่น สมมุติ');
    await user.click(screen.getByRole('button', { name: 'ค้นหา' }));
    await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));

    expect(screen.getByLabelText('ชื่อ-สกุล')).toHaveValue('นางอื่น สมมุติ');
    expect(screen.getByLabelText('บ้านเลขที่')).toHaveValue('99/1');
  });

  it('says when nobody is found, and when there are more than it shows', async () => {
    let people: object[] = [];
    serve(UNIT_STAFF, (call) => searchAnswer(people, people.length > 0)(call));
    const user = userEvent.setup();
    renderAt('/people/new');

    await lookFor(user);
    expect(await screen.findByRole('heading', { name: 'ไม่พบคนที่ใกล้เคียงในความดูแล' })).toBeVisible();

    people = [found()];
    await user.click(screen.getByRole('button', { name: 'ค้นหา' }));
    expect(await screen.findByText(/ยังมีอีก ใส่ข้อมูลเพิ่ม/)).toBeVisible();
  });

  it('asks for something to look for, and for a year that can be one', async () => {
    const calls = serve(UNIT_STAFF);
    const user = userEvent.setup();
    renderAt('/people/new');

    await user.click(await screen.findByRole('button', { name: 'ค้นหา' }));
    expect(screen.getByLabelText('ชื่อ-สกุล')).toHaveAccessibleDescription(
      'กรอกชื่อ ปีเกิด หรือหมู่บ้านอย่างน้อยหนึ่งอย่าง',
    );
    expect(screen.getByLabelText('ชื่อ-สกุล')).toHaveFocus();
    await user.type(screen.getByLabelText('ปีเกิด (พ.ศ.)'), '1948');
    await user.click(screen.getByRole('button', { name: 'ค้นหา' }));
    expect(screen.getByLabelText('ปีเกิด (พ.ศ.)')).toHaveAccessibleDescription(
      'ต้องเป็นปี พ.ศ. 4 หลัก เช่น 2491',
    );
    expect(calls.some((call) => call.path === `${PEOPLE}/search`)).toBe(false);
  });

  it('says when the search failed, and offers no registration on it', async () => {
    serve(UNIT_STAFF, (call) =>
      call.path === `${PEOPLE}/search`
        ? Response.json({ error: { code: 'AUDIT_UNAVAILABLE', message: 'x' } }, { status: 503 })
        : undefined,
    );
    const user = userEvent.setup();
    renderAt('/people/new');

    await lookFor(user);

    expect(await screen.findByRole('group', { name: 'ค้นหาไม่สำเร็จ' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /ลงทะเบียนคนใหม่/ })).not.toBeInTheDocument();
  });

  it('says whose each Person is to District Health Office Staff, who see many units', async () => {
    serve(DISTRICT_STAFF, searchAnswer([found()]));
    const user = userEvent.setup();
    renderAt('/people/new');

    await lookFor(user);

    expect(await screen.findByText('รพ.สต.ทดสอบหนึ่ง')).toBeVisible();
  });
});

/** Fills the rest of the minimum registration, after a search that found nobody. */
async function fillForm(user: UserEvent) {
  await lookFor(user);
  await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));
  await user.click(screen.getByRole('radio', { name: 'หญิง' }));
  await user.selectOptions(screen.getByLabelText('เหตุที่ยังไม่มีเลข'), 'ไม่มีบัตรประชาชน');
  await user.type(screen.getByLabelText('บ้านเลขที่'), '12/1');
  await user.type(screen.getByLabelText('คะแนน ADL รวม'), '3');
  const assessed = screen.getByRole('group', { name: 'วันที่ประเมิน' });
  await user.type(within(assessed).getByLabelText('วัน'), '12');
  await user.selectOptions(within(assessed).getByLabelText('เดือน'), 'ธันวาคม');
  await user.type(within(assessed).getByLabelText('ปี (พ.ศ.)'), '2569');
}

const possibleDuplicate = (details: unknown) =>
  Response.json({ error: { code: 'POSSIBLE_DUPLICATE', message: 'x', details } }, { status: 409 });

const ELSEWHERE = [
  { kind: 'unit', serviceUnitId: 'SU-SYN-02', name: 'รพ.สต.ทดสอบบี' },
  { kind: 'unassigned' },
];

const ANYWAY = 'ลงทะเบียนต่อ และส่งให้ สสอ. ตรวจ';
const SAVE = 'บันทึกการลงทะเบียน';

/** Stops each registration as a possible duplicate until it is confirmed for `seen`. */
const stopsUntil =
  (seen: () => string, details: () => object) =>
  (call: Call): Response | undefined => {
    if (call.method === 'POST' && call.path === PEOPLE) {
      const { registerAnyway } = call.body as { registerAnyway?: { seen: string } };
      return registerAnyway?.seen === seen()
        ? Response.json({ handle: 'handle-new' }, { status: 201 })
        : possibleDuplicate({ ...details(), seen: seen() });
    }
    return call.path === `${PEOPLE}/handle-new`
      ? Response.json({ person: { ...PERSON } })
      : undefined;
  };

const registrations = (calls: Call[]) =>
  calls.filter((call) => call.method === 'POST' && call.path === PEOPLE).map((call) => call.body);

describe('a registration that meets a possible duplicate (#1 stories 72, 73)', () => {
  it('says nothing was saved, who it may be, and of another unit only its name', async () => {
    serve(
      UNIT_STAFF,
      stopsUntil(
        () => 'seen-1',
        () => ({ people: [found()], elsewhere: ELSEWHERE }),
      ),
    );
    const user = userEvent.setup();
    renderAt('/people/new');
    await fillForm(user);

    await user.click(screen.getByRole('button', { name: SAVE }));

    const warning = await screen.findByRole('group', { name: 'อาจมีคนนี้ในทะเบียนแล้ว' });
    expect(warning).toHaveFocus();
    expect(warning).toHaveTextContent('ยังไม่ได้บันทึก');
    expect(
      within(warning).getByRole('link', { name: 'เปิดดู นางบัวเรียน สมมุติ ในแท็บใหม่' }),
    ).toHaveAttribute('target', '_blank');
    expect(warning).toHaveTextContent('อาจมีคนนี้อยู่ที่ รพ.สต.ทดสอบบี (ไม่แสดงข้อมูล)');
    expect(warning).toHaveTextContent('อาจมีคนนี้ที่ยังไม่มีหน่วยรับผิดชอบ (ไม่แสดงข้อมูล)');
    expect(screen.getByLabelText('ชื่อ-สกุล')).toHaveValue('นางบัวเรียม สมมุติ');
    expect(screen.getByLabelText('คะแนน ADL รวม')).toHaveValue('3');
  });

  it('registers anyway on what was shown, then opens the new person page', async () => {
    const calls = serve(
      UNIT_STAFF,
      stopsUntil(
        () => 'seen-1',
        () => ({ people: [found()], elsewhere: [] }),
      ),
    );
    const user = userEvent.setup();
    renderAt('/people/new');
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: SAVE }));

    await user.click(await screen.findByRole('button', { name: ANYWAY }));

    expect(await screen.findByText('ลงทะเบียนแล้ว')).toBeVisible();
    const [first, second] = registrations(calls);
    expect(first).not.toHaveProperty('registerAnyway');
    expect(second).toEqual({ ...(first as object), registerAnyway: { seen: 'seen-1' } });
  });

  it('shows the new list when someone else was registered since, and saves nothing', async () => {
    let seen = 'seen-1';
    let people = [found()];
    const calls = serve(
      UNIT_STAFF,
      stopsUntil(
        () => seen,
        () => ({ people, elsewhere: [] }),
      ),
    );
    const user = userEvent.setup();
    renderAt('/people/new');
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: SAVE }));
    await screen.findByRole('button', { name: ANYWAY });

    seen = 'seen-2';
    people = [found(), found({ handle: 'handle-since', fullName: 'นางบัวเรียง สมมุติ' })];
    await user.click(screen.getByRole('button', { name: ANYWAY }));

    expect(await screen.findByText('นางบัวเรียง สมมุติ')).toBeVisible();
    expect(screen.getByRole('group', { name: 'อาจมีคนนี้ในทะเบียนแล้ว' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: ANYWAY }));
    expect(await screen.findByText('ลงทะเบียนแล้ว')).toBeVisible();
    expect(registrations(calls)).toHaveLength(3);
  });

  it('never registers anyway from the Enter key in a field', async () => {
    const calls = serve(
      UNIT_STAFF,
      stopsUntil(
        () => 'seen-1',
        () => ({ people: [found()], elsewhere: [] }),
      ),
    );
    const user = userEvent.setup();
    renderAt('/people/new');
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: SAVE }));
    await screen.findByRole('button', { name: ANYWAY });

    await user.type(screen.getByLabelText('บ้านเลขที่'), '{Enter}');

    await vi.waitFor(() => expect(registrations(calls)).toHaveLength(2));
    for (const body of registrations(calls)) expect(body).not.toHaveProperty('registerAnyway');
  });
});

describe('a Person registered despite a possible duplicate (#1 story 72)', () => {
  it('is flagged in the list until the office decides', async () => {
    const listed = { ...found(), location: 'verified', dataQualityReviews: [] };
    serve(UNIT_STAFF, (call) =>
      call.path === PEOPLE
        ? Response.json({
            people: [
              { ...listed, possibleDuplicate: true },
              { ...listed, handle: 'h-2', fullName: 'นางอื่น สมมุติ', possibleDuplicate: false },
            ],
            page: 1,
            pageSize: 50,
            hasMore: false,
          })
        : undefined,
    );
    renderAt('/people');

    const [, flagged, other] = await screen.findAllByRole('row');
    expect(within(flagged!).getByText('อาจซ้ำกัน')).toBeVisible();
    expect(within(other!).queryByText('อาจซ้ำกัน')).not.toBeInTheDocument();
  });

  it.each([
    [
      'who they may be',
      [{ handle: 'handle-found', fullName: 'นางบัวเรียน สมมุติ' }],
      'อาจเป็นคนเดียวกับ นางบัวเรียน สมมุติ',
    ],
    ['only that they are out of reach', [], 'อาจเป็นคนเดียวกับคนที่อยู่นอกความดูแลของบัญชีนี้'],
  ])('says on their page %s', async (_what, mayBe, said) => {
    serve(UNIT_STAFF, (call) =>
      call.path === `${PEOPLE}/handle-new`
        ? Response.json({
            person: {
              ...PERSON,
              openItems: [
                {
                  kind: 'possible_duplicate',
                  opened: { at: '2026-12-16T03:00:00.000Z', by: 'สมศรี ทดสอบ' },
                  mayBe,
                },
              ],
            },
          })
        : undefined,
    );
    renderAt('/person#handle-new');

    const waiting = await screen.findByRole('region', { name: 'เรื่องที่รอ สสอ.' });
    expect(within(waiting).getByText('อาจซ้ำกัน')).toBeVisible();
    expect(waiting).toHaveTextContent(said);
    expect(within(waiting).queryAllByRole('link')).toHaveLength(mayBe.length);
  });
});
