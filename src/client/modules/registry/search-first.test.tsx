import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { MemoryRouter, useNavigate, type InitialEntry } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { COMPLETE, peoplePage } from '@/test/people-page';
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
      villages: [
        { code: '99010101', villageNumber: 1, name: 'บ้านทดสอบเหนือ' },
        { code: '99010102', villageNumber: 2, name: 'บ้านทดสอบใต้' },
      ],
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

/** Stands for the browser's own Back button. */
function BrowserBack() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => void navigate(-1)}>
      ย้อนกลับของเบราว์เซอร์
    </button>
  );
}

function renderAt(...history: InitialEntry[]) {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={history}>
        <App />
        <BrowserBack />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const searchAnswer =
  (people: object[], hasMore = false) =>
  (call: Call) =>
    call.path === `${PEOPLE}/search` ? Response.json({ people, hasMore }) : undefined;

/** The search step, told apart from the form kept behind it. */
const searchStep = () => screen.findByRole('group', { name: 'ค้นหาก่อนลงทะเบียน' });

/** Looks for a name, a birth year and a village, as registering begins. */
async function lookFor(user: UserEvent) {
  const step = within(await searchStep());
  await user.type(step.getByLabelText('ชื่อ-สกุล'), 'นางบัวเรียม สมมุติ');
  await user.type(step.getByLabelText('ปีเกิด (พ.ศ.)'), '2491');
  await user.selectOptions(step.getByLabelText('ตำบล'), 'ตำบลสมมติหนึ่ง');
  await user.selectOptions(step.getByLabelText('หมู่บ้าน'), 'ม.1 บ้านทดสอบเหนือ');
  await user.click(screen.getByRole('button', { name: 'ค้นหา' }));
}

/** The Name Title as it is written, the given name and the family name, as the form holds them. */
const nameInForm = () => [
  within(screen.getByLabelText('คำนำหน้า')).getByRole('option', { selected: true }).textContent,
  screen.getByLabelText<HTMLInputElement>('ชื่อ').value,
  screen.getByLabelText<HTMLInputElement>('นามสกุล').value,
];

/** Looks for another name only. */
async function lookForNameOnly(user: UserEvent, name: string) {
  const step = within(await searchStep());
  await user.clear(step.getByLabelText('ชื่อ-สกุล'));
  await user.type(step.getByLabelText('ชื่อ-สกุล'), name);
  await user.clear(step.getByLabelText('ปีเกิด (พ.ศ.)'));
  await user.selectOptions(step.getByLabelText('ตำบล'), 'เลือกตำบล');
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

  it('looks for anyone registered, whatever their status, never only the Active (#104)', async () => {
    serve(UNIT_STAFF);
    renderAt('/people/new');

    expect(await searchStep()).toHaveTextContent('เผื่อมีคนนี้ในทะเบียนแล้ว');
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
    await waitFor(() =>
      expect(within(results).getByRole('heading', { name: 'พบ 3 คนที่ใกล้เคียง' })).toHaveFocus(),
    );
    const [alive, moved, dead] = within(results).getAllByRole('listitem');
    const open = within(alive!).getByRole('link', {
      name: 'เปิดดู นางบัวเรียน สมมุติ ในแท็บใหม่',
    });
    expect(open).toHaveAttribute('href', '/person#handle-found');
    // Beside the search, so that checking one Person never loses the rest.
    expect(open).toHaveAttribute('target', '_blank');
    expect(alive).toHaveTextContent('ประมาณ 78 ปี');
    expect(alive).toHaveTextContent('12/1 บ้านทดสอบเหนือ ม.1');
    expect(alive).toHaveTextContent('ทะเบียน: อยู่ในทะเบียน');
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
    expect(nameInForm()).toEqual(['นาง', 'บัวเรียม', 'สมมุติ']);
    expect(screen.getByRole('radio', { name: 'ปีเกิดเท่านั้น' })).toBeChecked();
    expect(screen.getByLabelText('ปีเกิด (พ.ศ.)')).toHaveValue('2491');
    expect(screen.getByLabelText('หมู่บ้าน')).toHaveValue('99010101');
    expect(screen.getByRole('heading', { name: 'ข้อมูลของคนใหม่' })).toHaveFocus();
  });

  it.each([
    ['บัวเรียม', ['ไม่ระบุ', 'บัวเรียม', '']],
    ['นาง สมศรี ทดสอบ', ['นาง', 'สมศรี', 'ทดสอบ']],
    ['นางสาวสมศรี ณ ทดสอบ', ['นางสาว', 'สมศรี', 'ณ ทดสอบ']],
    ['ด.ช.สมชาย ทดสอบ', ['เด็กชาย', 'สมชาย', 'ทดสอบ']],
    // Nothing follows the title, so it may be the name.
    ['นาง', ['ไม่ระบุ', 'นาง', '']],
    ['นางสาว', ['ไม่ระบุ', 'นางสาว', '']],
    // No name begins with a vowel sign, so the title is the shorter one.
    ['นางสาวิตรี ทดสอบ', ['นาง', 'สาวิตรี', 'ทดสอบ']],
  ])('puts “%s”, looked for, into the parts of the name to check (#110)', async (typed, parts) => {
    serve(UNIT_STAFF);
    const user = userEvent.setup();
    renderAt('/people/new');
    await lookForNameOnly(user, typed);

    await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));

    expect(nameInForm()).toEqual(parts);
  });

  it('goes back to the answer, with the form kept as it was typed', async () => {
    serve(UNIT_STAFF, searchAnswer([found()]));
    const user = userEvent.setup();
    renderAt('/people/new');
    await lookFor(user);
    const proceed = { name: 'ไม่ใช่คนเหล่านี้ ลงทะเบียนคนใหม่' };
    await user.click(await screen.findByRole('button', proceed));
    await user.type(screen.getByLabelText('บ้านเลขที่'), '99/1');
    await user.clear(screen.getByLabelText('ชื่อ'));
    await user.type(screen.getByLabelText('ชื่อ'), 'แก้เอง');

    await user.click(screen.getByRole('button', { name: '‹ กลับไปค้นหา' }));

    const heading = await screen.findByRole('heading', { name: 'พบ 1 คนที่ใกล้เคียง' });
    await waitFor(() => expect(heading).toHaveFocus());
    await user.click(screen.getByRole('button', proceed));
    // What was typed over the search's answer stays.
    expect(nameInForm()).toEqual(['นาง', 'แก้เอง', 'สมมุติ']);
    expect(screen.getByLabelText('บ้านเลขที่')).toHaveValue('99/1');
  });

  it('fills the form from another search, and never empties what that search left out', async () => {
    serve(UNIT_STAFF);
    const user = userEvent.setup();
    renderAt('/people/new');
    await lookFor(user);
    await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));
    await user.click(screen.getByRole('button', { name: '‹ กลับไปค้นหา' }));

    await lookForNameOnly(user, 'นางอื่น สมมุติ');
    await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));

    expect(nameInForm()).toEqual(['นาง', 'อื่น', 'สมมุติ']);
    expect(screen.getByLabelText('ปีเกิด (พ.ศ.)')).toHaveValue('2491');
    expect(screen.getByLabelText('หมู่บ้าน')).toHaveValue('99010101');
  });

  const lookInOtherVillage = async (user: UserEvent) => {
    await user.click(screen.getByRole('button', { name: '‹ กลับไปค้นหา' }));
    const step = within(await searchStep());
    await user.selectOptions(step.getByLabelText('หมู่บ้าน'), 'ม.2 บ้านทดสอบใต้');
    await user.click(screen.getByRole('button', { name: 'ค้นหา' }));
    await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));
  };
  /** One house, under another handle each time the village is read, as the server gives it. */
  const aHouse = () => {
    let reads = 0;
    return (call: Call) => {
      if (call.path !== '/api/modules/registry/dwellings') return undefined;
      reads += 1;
      // The other village answers with the handle chosen before: only a reset unchooses it.
      const handle = call.search.includes('99010102') ? 'house-1' : `house-${reads}`;
      return Response.json({
        dwellings: [{ handle, houseNumber: '7', residents: ['นายสมมุติ'], location: 'none' }],
      });
    };
  };

  it('keeps a house chosen in the form, unless another village is looked in', async () => {
    serve(UNIT_STAFF, aHouse());
    const user = userEvent.setup();
    renderAt('/people/new');
    await lookFor(user);
    await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));
    await user.click(screen.getByRole('radio', { name: 'บ้านที่มีคนในความดูแลอยู่แล้ว' }));
    await user.click(await screen.findByRole('radio', { name: /บ้านเลขที่ 7/ }));

    await user.click(screen.getByRole('button', { name: '‹ กลับไปค้นหา' }));
    await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));
    expect(screen.getByRole('radio', { name: /บ้านเลขที่ 7/ })).toBeChecked();

    await lookInOtherVillage(user);
    expect(screen.getByLabelText('หมู่บ้าน')).toHaveValue('99010102');
    expect(await screen.findByRole('radio', { name: /บ้านเลขที่ 7/ })).not.toBeChecked();
  });

  it('keeps a village chosen in the form over one looked in later', async () => {
    serve(UNIT_STAFF);
    const user = userEvent.setup();
    renderAt('/people/new');
    await lookForNameOnly(user, 'นางบัวเรียม สมมุติ');
    await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));
    await user.selectOptions(screen.getByLabelText('ตำบล'), 'ตำบลสมมติหนึ่ง');
    await user.selectOptions(screen.getByLabelText('หมู่บ้าน'), 'ม.1 บ้านทดสอบเหนือ');

    await user.click(screen.getByRole('button', { name: '‹ กลับไปค้นหา' }));
    const step = within(await searchStep());
    await user.selectOptions(step.getByLabelText('ตำบล'), 'ตำบลสมมติหนึ่ง');
    await user.selectOptions(step.getByLabelText('หมู่บ้าน'), 'ม.2 บ้านทดสอบใต้');
    await user.click(screen.getByRole('button', { name: 'ค้นหา' }));
    await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));

    expect(screen.getByLabelText('หมู่บ้าน')).toHaveValue('99010101');
  });

  it('keeps a subdistrict chosen in the form over one looked in later', async () => {
    serve(UNIT_STAFF, (call) =>
      call.path === '/api/modules/registry/registration-options'
        ? Response.json({
            ...OPTIONS,
            subdistricts: [
              ...OPTIONS.subdistricts,
              { code: '990102', name: 'ตำบลสมมติสอง', villages: [] },
            ],
          })
        : undefined,
    );
    const user = userEvent.setup();
    renderAt('/people/new');
    await lookForNameOnly(user, 'นางบัวเรียม สมมุติ');
    await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));
    await user.selectOptions(screen.getByLabelText('ตำบล'), 'ตำบลสมมติสอง');

    await user.click(screen.getByRole('button', { name: '‹ กลับไปค้นหา' }));
    const step = within(await searchStep());
    await user.selectOptions(step.getByLabelText('ตำบล'), 'ตำบลสมมติหนึ่ง');
    await user.selectOptions(step.getByLabelText('หมู่บ้าน'), 'ม.1 บ้านทดสอบเหนือ');
    await user.click(screen.getByRole('button', { name: 'ค้นหา' }));
    await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));

    expect(screen.getByLabelText('ตำบล')).toHaveValue('990102');
  });

  it('takes a name of spaces for none, and does not empty the one in the form', async () => {
    serve(UNIT_STAFF);
    const user = userEvent.setup();
    renderAt('/people/new');
    await lookFor(user);
    await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));
    await user.click(screen.getByRole('button', { name: '‹ กลับไปค้นหา' }));
    const step = within(await searchStep());
    await user.clear(step.getByLabelText('ชื่อ-สกุล'));
    await user.type(step.getByLabelText('ชื่อ-สกุล'), ' ');
    await user.click(screen.getByRole('button', { name: 'ค้นหา' }));

    await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));

    expect(nameInForm()).toEqual(['นาง', 'บัวเรียม', 'สมมุติ']);
  });

  it('asks for the village of a subdistrict, rather than search past it unsaid', async () => {
    const calls = serve(UNIT_STAFF);
    const user = userEvent.setup();
    renderAt('/people/new');
    const step = within(await searchStep());
    await user.type(step.getByLabelText('ชื่อ-สกุล'), 'นางบัวเรียม');
    await user.selectOptions(step.getByLabelText('ตำบล'), 'ตำบลสมมติหนึ่ง');

    await user.click(screen.getByRole('button', { name: 'ค้นหา' }));

    expect(step.getByLabelText('หมู่บ้าน')).toHaveFocus();
    expect(step.getByLabelText('หมู่บ้าน')).toHaveAccessibleDescription(
      'เลือกหมู่บ้านด้วย หรือเปลี่ยนตำบลกลับเป็น “เลือกตำบล”',
    );
    expect(calls.some((call) => call.path === `${PEOPLE}/search`)).toBe(false);
  });

  it('still leads back to the search when the page was loaded again on the form', async () => {
    serve(UNIT_STAFF);
    const user = userEvent.setup();
    renderAt('/people/new', { pathname: '/people/new', state: 'form' });
    await lookFor(user);
    await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));
    expect(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' })).toBeVisible();

    await user.click(screen.getByRole('button', { name: '‹ กลับไปค้นหา' }));

    expect(await searchStep()).toBeVisible();
    expect(screen.queryByRole('button', { name: 'บันทึกการลงทะเบียน' })).not.toBeInTheDocument();
  });

  it("returns to the search on the browser's own Back, not out of the registration", async () => {
    serve(UNIT_STAFF);
    const user = userEvent.setup();
    renderAt('/people/new');
    await lookFor(user);
    await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));
    await user.type(screen.getByLabelText('บ้านเลขที่'), '99/1');

    await user.click(screen.getByRole('button', { name: 'ย้อนกลับของเบราว์เซอร์' }));
    expect(await searchStep()).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'ลงทะเบียนคนใหม่' }));

    expect(screen.getByLabelText('บ้านเลขที่')).toHaveValue('99/1');
  });

  it('leads back to the form already begun, also when another search failed', async () => {
    let fails = false;
    serve(UNIT_STAFF, (call) =>
      fails && call.path === `${PEOPLE}/search`
        ? Response.json({ error: { code: 'AUDIT_UNAVAILABLE', message: 'x' } }, { status: 503 })
        : undefined,
    );
    const user = userEvent.setup();
    renderAt('/people/new');
    await lookFor(user);
    expect(screen.queryByRole('button', { name: 'กลับไปที่แบบฟอร์มที่กรอกไว้' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));
    await user.type(screen.getByLabelText('บ้านเลขที่'), '99/1');
    await user.click(screen.getByRole('button', { name: '‹ กลับไปค้นหา' }));

    fails = true;
    await user.click(screen.getByRole('button', { name: 'ค้นหา' }));
    await screen.findByRole('group', { name: 'ค้นหาไม่สำเร็จ' });
    await user.click(screen.getByRole('button', { name: 'กลับไปที่แบบฟอร์มที่กรอกไว้' }));

    expect(screen.getByLabelText('บ้านเลขที่')).toHaveValue('99/1');
  });

  it('takes its answer away once what is looked for changes', async () => {
    serve(UNIT_STAFF, searchAnswer([found()]));
    const user = userEvent.setup();
    renderAt('/people/new');
    await lookFor(user);
    await screen.findByRole('heading', { name: 'พบ 1 คนที่ใกล้เคียง' });

    await user.type(within(await searchStep()).getByLabelText('ชื่อ-สกุล'), 'ก');

    expect(screen.queryByRole('heading', { name: 'พบ 1 คนที่ใกล้เคียง' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ลงทะเบียนคนใหม่/ })).not.toBeInTheDocument();
  });

  it('says that people whose birth year is unknown are in the answer', async () => {
    serve(UNIT_STAFF, searchAnswer([found(), found({ handle: 'h-2', age: null })]));
    const user = userEvent.setup();
    renderAt('/people/new');

    await lookFor(user);

    expect(await screen.findByText('รวมคนที่ไม่ทราบปีเกิดด้วย')).toBeVisible();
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
    await waitFor(() => expect(warning).toHaveFocus());
    expect(warning).toHaveTextContent('ยังไม่ได้บันทึก');
    expect(warning).toHaveTextContent('ถ้าเป็นคนเดียวกัน ไม่ต้องลงทะเบียนใหม่');
    expect(
      within(warning).getByRole('link', { name: 'เปิดดู นางบัวเรียน สมมุติ ในแท็บใหม่' }),
    ).toHaveAttribute('target', '_blank');
    expect(warning).toHaveTextContent('อาจมีคนนี้อยู่ที่ รพ.สต.ทดสอบบี (ไม่แสดงข้อมูล)');
    expect(warning).toHaveTextContent('อาจมีคนนี้ที่ยังไม่มีหน่วยรับผิดชอบ (ไม่แสดงข้อมูล)');
    expect(nameInForm()).toEqual(['นาง', 'บัวเรียม', 'สมมุติ']);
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
    await waitFor(() =>
      expect(screen.getByRole('group', { name: 'อาจมีคนนี้ในทะเบียนแล้ว' })).toHaveFocus(),
    );
    await user.click(screen.getByRole('button', { name: ANYWAY }));
    expect(await screen.findByText('ลงทะเบียนแล้ว')).toBeVisible();
    expect(registrations(calls)).toHaveLength(3);
  });

  const warned = async (user: UserEvent, answers: (call: Call) => Response | undefined) => {
    const calls = serve(UNIT_STAFF, answers);
    renderAt('/people/new');
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: SAVE }));
    await screen.findByRole('button', { name: ANYWAY });
    return calls;
  };
  const always = stopsUntil(
    () => 'seen-1',
    () => ({ people: [found()], elsewhere: [] }),
  );

  it('never registers anyway from the Enter key in a field', async () => {
    const user = userEvent.setup();
    const calls = await warned(user, always);

    await user.type(screen.getByLabelText('บ้านเลขที่'), '{Enter}');

    expect(registrations(calls)).toHaveLength(1);
  });

  it('asks one thing at a time: saving again is offered once who is compared changes', async () => {
    const user = userEvent.setup();
    await warned(user, always);
    expect(screen.queryByRole('button', { name: SAVE })).not.toBeInTheDocument();
    // The house is not compared, so the answer still stands.
    await user.type(screen.getByLabelText('บ้านเลขที่'), '2');
    expect(screen.getByRole('button', { name: ANYWAY })).toBeVisible();

    await user.type(screen.getByLabelText('ชื่อ'), 'ก');

    expect(screen.queryByRole('button', { name: ANYWAY })).not.toBeInTheDocument();
    expect(screen.queryByText('ยังไม่ได้บันทึก')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: SAVE })).toBeVisible();
    expect(screen.getByLabelText('ชื่อ')).toHaveFocus();
  });

  it('says why registering anyway failed, in place of the warning', async () => {
    const user = userEvent.setup();
    await warned(user, (call) =>
      (call.body as { registerAnyway?: object } | undefined)?.registerAnyway
        ? Response.json({ error: { code: 'AUDIT_UNAVAILABLE', message: 'x' } }, { status: 503 })
        : always(call),
    );

    await user.click(screen.getByRole('button', { name: ANYWAY }));

    expect(await screen.findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(
      'ระบบบันทึกการตรวจสอบไม่พร้อม',
    );
    expect(screen.queryByRole('button', { name: ANYWAY })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: SAVE })).toBeVisible();
  });

  /** Presses save, and gives what answers it when the test says so. */
  const savePending = async (user: UserEvent) => {
    let answer: (response: Response) => void = () => undefined;
    const answered = new Promise<Response>((resolve) => (answer = resolve));
    serve(UNIT_STAFF);
    const fetched = vi.mocked(globalThis.fetch).getMockImplementation()!;
    vi.mocked(globalThis.fetch).mockImplementation((input, init) => {
      const href = input instanceof Request ? input.url : String(input);
      const method = input instanceof Request ? input.method : init?.method;
      return method === 'POST' && href.endsWith(PEOPLE) ? answered : fetched(input, init);
    });
    renderAt('/people/new');
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: SAVE }));
    return answer;
  };

  it('does not warn of one name over another typed while it was being saved', async () => {
    const user = userEvent.setup();
    const answer = await savePending(user);
    await user.type(screen.getByLabelText('ชื่อ'), 'ก');

    answer(possibleDuplicate({ seen: 'seen-1', people: [found()], elsewhere: [] }));

    expect(await screen.findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(
      'ข้อมูลเปลี่ยนไประหว่างบันทึก',
    );
    expect(screen.queryByRole('button', { name: ANYWAY })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: SAVE })).toBeVisible();
  });

  it('says beside the search that a save failed once the form was left', async () => {
    const user = userEvent.setup();
    const answer = await savePending(user);
    await user.click(screen.getByRole('button', { name: 'ย้อนกลับของเบราว์เซอร์' }));
    await searchStep();
    expect(screen.queryByText('แบบฟอร์มที่กรอกไว้ยังไม่ได้บันทึก')).not.toBeInTheDocument();

    answer(Response.json({ error: { code: 'AUDIT_UNAVAILABLE', message: 'x' } }, { status: 503 }));

    expect(await screen.findByText('แบบฟอร์มที่กรอกไว้ยังไม่ได้บันทึก')).toBeVisible();
  });

  it('is not left on the form of someone else looked for since', async () => {
    const user = userEvent.setup();
    await warned(user, always);
    await user.click(screen.getByRole('button', { name: '‹ กลับไปค้นหา' }));
    await lookForNameOnly(user, 'นางอื่น สมมุติ');

    await user.click(await screen.findByRole('button', { name: 'ลงทะเบียนคนใหม่' }));

    expect(screen.queryByRole('button', { name: ANYWAY })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: SAVE })).toBeVisible();
  });
});

describe('a Person registered despite a possible duplicate (#1 story 72)', () => {
  it('is flagged in the list until the office decides', async () => {
    serve(UNIT_STAFF, (call) =>
      call.path === PEOPLE
        ? Response.json(
            peoplePage([
              { ...COMPLETE, possibleDuplicate: true },
              { ...COMPLETE, handle: 'h-2', fullName: 'นางอื่น สมมุติ' },
            ]),
          )
        : undefined,
    );
    renderAt('/people');

    const [, flagged, other] = await screen.findAllByRole('row');
    expect(within(flagged!).getByText('อาจซ้ำกัน')).toBeVisible();
    expect(within(other!).queryByText('อาจซ้ำกัน')).not.toBeInTheDocument();
  });

  it.each([
    ['who they may be, told apart', [found()], false],
    ['who they may be, and that another is out of reach', [found()], true],
    ['only that they are out of reach', [], true],
  ])('says on their page %s', async (_what, mayBe, outOfReach) => {
    serve(UNIT_STAFF, (call) =>
      call.path === `${PEOPLE}/handle-new`
        ? Response.json({
            person: {
              ...PERSON,
              openItems: [
                {
                  kind: 'possible_duplicate',
                  opened: { at: '2026-12-16T03:00:00.000Z', by: 'สมศรี ทดสอบ' },
                  mayBe: mayBe.map((person) => ({ ...person, review: null })),
                  outOfReach,
                },
              ],
            },
          })
        : undefined,
    );
    renderAt('/person#handle-new');

    const waiting = await screen.findByRole('region', { name: 'เรื่องที่รอ สสอ.' });
    expect(within(waiting).getByText('อาจซ้ำกัน')).toBeVisible();
    expect(
      within(waiting)
        .queryAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(mayBe.map(() => '/person#handle-found'));
    if (mayBe.length > 0) expect(waiting).toHaveTextContent('12/1 บ้านทดสอบเหนือ ม.1');
    expect(waiting.textContent.includes('คนที่อยู่นอกความดูแลของบัญชีนี้')).toBe(outOfReach);
  });
});
