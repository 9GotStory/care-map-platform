import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { Address } from '@/test/address';
import { BARE, COMPLETE, peoplePage } from '@/test/people-page';

/** The full people list (#19), with the API faked at the fetch boundary. Synthetic Data only. */

const me = (role: string) => ({
  user: { userId: 'u-list', displayName: 'สมศรี ทดสอบ' },
  roles: [role === 'service_unit_staff' ? { role, serviceUnitId: 'SU-SYN-01' } : { role }],
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['registry'],
});
const UNIT = me('service_unit_staff');
const DISTRICT = me('district_health_office_staff');

const OPTIONS = {
  subdistricts: [
    {
      code: '990101',
      name: 'สมมติหนึ่ง',
      villages: [
        { code: '99010101', villageNumber: 1, name: 'บ้านทดสอบเหนือ' },
        { code: '99010102', villageNumber: 2, name: 'บ้านทดสอบใต้' },
      ],
    },
    {
      code: '990102',
      name: 'สมมติสอง',
      villages: [{ code: '99010201', villageNumber: 1, name: 'บ้านทดสอบเหนือ' }],
    },
  ],
  serviceUnits: [
    { serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง', kind: 'health_promoting_hospital' },
    { serviceUnitId: 'SU-SYN-02', name: 'สสช.ทดสอบสอง', kind: 'community_health_station' },
  ],
};

const PEOPLE = '/api/modules/registry/people';

/** One reading of the list: its filters as the address gave them, and the name in the body. */
interface Asked {
  filters: Record<string, string>;
  name?: string;
}
type Answer = (asked: Asked) => object | Response | Promise<Response>;

/** Fakes the API; keeps every reading of the list, and every address asked for. */
function serve(
  session: unknown,
  list: Answer,
  options: () => Response = () => Response.json(OPTIONS),
) {
  const readings: Asked[] = [];
  const addresses: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : String(input),
      'https://caremap.test',
    );
    addresses.push(decodeURIComponent(url.pathname + url.search));
    if (url.pathname === '/api/me') return Response.json(session);
    if (url.pathname === '/api/modules/registry/registration-options') return options();
    if (url.pathname === PEOPLE || url.pathname === `${PEOPLE}/list`) {
      const { page: _page, sort, order, ...kept } = Object.fromEntries(url.searchParams);
      const asked: Asked = {
        filters: {
          ...kept,
          ...(_page === '1' ? {} : { page: _page! }),
          ...(sort === 'name' && order === 'asc' ? {} : { sort: sort!, order: order! }),
        },
        ...(init?.body ? (JSON.parse(String(init.body)) as { name: string }) : {}),
      };
      readings.push(asked);
      const answer = await list(asked);
      return answer instanceof Response ? answer : Response.json(answer);
    }
    return Response.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 });
  });
  return { readings, addresses };
}

function renderAt(path = '/people') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <App />
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const rowOf = (name: string) => screen.findByRole('row', { name: new RegExp(name) });
/** The cell under this column heading, in the row of this person. */
async function cellOf(name: string, column: string) {
  const row = await rowOf(name);
  const headings = screen.getAllByRole('columnheader').map((heading) => heading.textContent);
  expect(headings.some((heading) => heading.startsWith(column))).toBe(true);
  return within(row).getAllByRole('cell')[
    headings.findIndex((heading) => heading.startsWith(column))
  ]!;
}
afterEach(() => {
  vi.restoreAllMocks();
});

describe('a row of the people list (#1 story 64)', () => {
  it('shows a name recorded in parts with one space between them (#110)', async () => {
    const nameParts = { nameTitle: 'nang', givenName: 'สมศรี', familyName: 'ทดสอบ' };
    serve(UNIT, () => peoplePage([{ ...COMPLETE, fullName: 'นาง สมศรี ทดสอบ', nameParts }]));
    renderAt('/people');

    expect(await screen.findByRole('link', { name: 'นาง สมศรี ทดสอบ' })).toBeVisible();
  });

  it('shows who they are, where they live, their Dependency Level and the device they rely on', async () => {
    serve(UNIT, () => peoplePage([COMPLETE]));
    renderAt();

    expect(await rowOf(COMPLETE.fullName)).toHaveTextContent('82 ปี');
    expect(await cellOf(COMPLETE.fullName, 'หมู่บ้าน')).toHaveTextContent(
      'ม.1 บ้านทดสอบเหนือ ต.สมมติหนึ่ง',
    );
    expect(await cellOf(COMPLETE.fullName, 'ระดับพึ่งพิง')).toHaveTextContent('ติดเตียง');
    expect(await cellOf(COMPLETE.fullName, 'อุปกรณ์')).toHaveTextContent('เครื่องผลิตออกซิเจน');
    expect(within(await rowOf(COMPLETE.fullName)).queryByText('ข้อมูลไม่ครบ')).toBeNull();
    expect(screen.getByText('ระดับพึ่งพิงมาจากเกณฑ์ชั่วคราวที่ยังไม่ได้รับรอง')).toBeVisible();
  });

  it('names each thing that is not known, never as a nought, a dash or a blank', async () => {
    serve(DISTRICT, () => peoplePage([BARE]));
    renderAt();

    const row = await rowOf(BARE.fullName);
    for (const gap of [
      'ไม่ทราบอายุ',
      'ยังไม่บันทึกที่อยู่',
      'ยังไม่ได้ประเมิน ADL',
      'อุปกรณ์ยังไม่บันทึก',
      'ยังไม่มีหน่วยรับผิดชอบ',
      'ข้อมูลไม่ครบ',
    ]) {
      expect(within(row).getByText(gap)).toBeVisible();
    }
    for (const cell of within(row).getAllByRole('cell')) {
      expect(cell.textContent).not.toMatch(/^\s*[-–—0]?\s*$/);
    }
  });

  it('tells an Assessment Unknown from Not Assessed, and No Device from not recorded', async () => {
    serve(UNIT, () =>
      peoplePage([
        {
          ...COMPLETE,
          dependencyLevel: { state: 'unknown' },
          medicalDeviceDependency: { state: 'none' },
        },
      ]),
    );
    renderAt();

    expect(await cellOf(COMPLETE.fullName, 'ระดับพึ่งพิง')).toHaveTextContent('ไม่ทราบผลประเมิน ADL');
    expect(await cellOf(COMPLETE.fullName, 'อุปกรณ์')).toHaveTextContent('ไม่พึ่งพาอุปกรณ์');
  });

  it('flags in words those something waits to be decided about, and those due for review', async () => {
    serve(UNIT, () =>
      peoplePage(
        [
          {
            ...COMPLETE,
            possibleDuplicate: true,
            dataQualityReviews: ['registry.village_location_mismatch'],
            reviewDue: true,
          },
        ],
        { reviewScheduled: true },
      ),
    );
    renderAt();

    const row = await rowOf(COMPLETE.fullName);
    expect(within(row).getByText('อาจซ้ำกัน')).toBeVisible();
    expect(within(row).getByText('พิกัดไม่ตรงตำบล รอ สสอ. ทบทวน')).toBeVisible();
    expect(within(row).getByText('ถึงรอบทบทวน')).toBeVisible();
  });
});

describe('the figures above the list (#1 story 67)', () => {
  it('counts the people and those on a device, with what is not known apart from them', async () => {
    serve(UNIT, () =>
      peoplePage([COMPLETE], {
        counts: {
          people: 1112,
          deviceDependent: 14,
          adlNotAssessed: 9,
          deviceNotRecorded: 31,
          incomplete: 87,
        },
      }),
    );
    renderAt();

    await rowOf(COMPLETE.fullName);
    const known = screen.getByRole('list', { name: 'จำนวนคนในรายชื่อ' });
    const unknown = screen.getByRole('list', { name: 'จำนวนที่ข้อมูลยังขาด' });
    expect(
      within(known)
        .getAllByRole('listitem')
        .map((cell) => cell.textContent),
    ).toEqual(['คน 1,112 คน', 'พึ่งอุปกรณ์การแพทย์ 14 คน']);
    expect(
      within(unknown)
        .getAllByRole('listitem')
        .map((cell) => cell.textContent),
    ).toEqual(['ยังไม่ได้ประเมิน ADL 9 คน', 'อุปกรณ์ยังไม่บันทึก 31 คน', 'ข้อมูลไม่ครบ 87 คน']);
  });
});

const address = () => screen.getByTestId('address').textContent;
const last = (readings: Asked[]) => readings.at(-1);
/** A list of one that stays the same whatever it is kept to. */
const ONE = () => peoplePage([COMPLETE]);

describe('what the list is kept to (#1 stories 65 and 66)', () => {
  it.each([
    ['ระดับพึ่งพิง', 'ติดเตียง', { level: 'bed_bound' }],
    ['ระดับพึ่งพิง', 'ยังไม่ได้ประเมิน', { level: 'not_assessed' }],
    ['ระดับพึ่งพิง', 'ไม่ทราบผลประเมิน', { level: 'unknown' }],
    ['ตำบล', 'สมมติสอง', { subdistrict: '990102' }],
    ['หมู่บ้าน', 'ม.2 บ้านทดสอบใต้ ต.สมมติหนึ่ง', { village: '99010102' }],
    ['หน่วย', 'สสช.ทดสอบสอง', { unit: 'SU-SYN-02' }],
    ['หน่วย', 'ยังไม่มีหน่วยรับผิดชอบ', { unit: 'unassigned' }],
  ])('%s: %s', async (label, option, filters) => {
    const { readings } = serve(DISTRICT, ONE);
    renderAt('/people?page=3');
    await screen.findByRole('option', { name: 'สสช.ทดสอบสอง' });

    await userEvent.selectOptions(screen.getByRole('combobox', { name: label }), option);

    await rowOf(COMPLETE.fullName);
    // From the first page again, and in the address, so that back and reload return to it.
    expect(last(readings)).toEqual({ filters });
    expect(address()).toBe(`/people?${new URLSearchParams(filters)}`);
  });

  it.each([
    ['พึ่งอุปกรณ์การแพทย์', { device: 'dependent' }],
    ['ไม่มีผู้ดูแล', { caregiver: 'none' }],
    ['ข้อมูลไม่ครบ', { incomplete: 'yes' }],
    ['ถึงรอบทบทวน', { review: 'due' }],
  ])('only those: %s', async (label, filters) => {
    const { readings } = serve(UNIT, ONE);
    renderAt();

    await userEvent.click(await screen.findByRole('checkbox', { name: label }));

    expect(last(readings)).toEqual({ filters });
    expect(address()).toBe(`/people?${new URLSearchParams(filters)}`);
    await userEvent.click(screen.getByRole('checkbox', { name: label }));
    expect(last(readings)).toEqual({ filters: {} });
  });

  // Found by the Spec review: the filters went with the list, and the keyboard with them.
  it('stays in place, with the keyboard, when the list it asks for cannot be read', async () => {
    serve(UNIT, ({ filters }) =>
      filters.device
        ? Response.json({ error: { code: 'X', message: 'x' } }, { status: 500 })
        : peoplePage([COMPLETE]),
    );
    renderAt();
    const box = await screen.findByRole('checkbox', { name: 'พึ่งอุปกรณ์การแพทย์' });

    await userEvent.click(box);

    expect(await screen.findByText('โหลดรายชื่อไม่สำเร็จ')).toBeVisible();
    expect(box).toBeChecked();
    await waitFor(() => expect(box).toHaveFocus());
    expect(screen.queryByText(COMPLETE.fullName)).toBeNull();
    expect(screen.queryByRole('list', { name: 'จำนวนคนในรายชื่อ' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'ล้างตัวกรอง' }));
    await rowOf(COMPLETE.fullName);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'รายชื่อ' })).toHaveFocus());
  });

  it('offers the villages of the subdistrict chosen, and lets go of one elsewhere', async () => {
    const { readings } = serve(UNIT, ONE);
    renderAt('/people?village=99010102');
    await screen.findByRole('option', { name: 'สมมติสอง' });

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'ตำบล' }), 'สมมติสอง');

    expect(last(readings)).toEqual({ filters: { subdistrict: '990102' } });
    const villages = within(screen.getByRole('combobox', { name: 'หมู่บ้าน' }));
    expect(villages.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'ทุกหมู่บ้าน',
      'ม.1 บ้านทดสอบเหนือ',
    ]);
  });

  it('clears every filter at once and keeps the order', async () => {
    const { readings } = serve(UNIT, ONE);
    renderAt('/people?level=bed_bound&device=dependent&sort=age&order=desc');

    await userEvent.click(await screen.findByRole('button', { name: 'ล้างตัวกรอง' }));

    expect(last(readings)).toEqual({ filters: { sort: 'age', order: 'desc' } });
    expect(address()).toBe('/people?sort=age&order=desc');
    expect(screen.queryByRole('button', { name: 'ล้างตัวกรอง' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'รายชื่อ' })).toHaveFocus();
  });

  it('keeps the filters behind a button on a phone, which says how many are in use', async () => {
    serve(UNIT, ONE);
    renderAt('/people?level=bed_bound&device=dependent');

    const button = await screen.findByRole('button', { name: 'ตัวกรอง ใช้อยู่ 2' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(screen.getByRole('button', { name: 'ล้างตัวกรอง' }));
    expect(screen.getByRole('button', { name: 'ตัวกรอง' })).toBeInTheDocument();
  });

  it('gives a unit no choice of unit, whatever an address it was given names', async () => {
    const { readings } = serve(UNIT, ONE);
    renderAt('/people?unit=SU-SYN-02');

    await rowOf(COMPLETE.fullName);
    expect(screen.queryByRole('combobox', { name: 'หน่วย' })).toBeNull();
    expect(readings).toEqual([{ filters: {} }]);
    expect(screen.queryByRole('button', { name: 'ล้างตัวกรอง' })).toBeNull();
  });

  it('leaves out what an address asks that means nothing here', async () => {
    const { readings } = serve(UNIT, ONE);
    renderAt('/people?level=bad&device=no&name=ใครคนหนึ่ง&sort=handle');

    await rowOf(COMPLETE.fullName);
    expect(readings).toEqual([{ filters: {} }]);
  });

  it('leads back from a person to the list as it was kept', async () => {
    serve(UNIT, () => peoplePage([COMPLETE], { page: 2, counts: { people: 51 } }));
    renderAt('/people?level=bed_bound&page=2');

    await userEvent.click(await screen.findByRole('link', { name: COMPLETE.fullName }));
    expect(address()).toBe('/person');
    await userEvent.click(screen.getByRole('button', { name: 'back' }));

    await rowOf(COMPLETE.fullName);
    expect(address()).toBe('/people?level=bed_bound&page=2');
  });

  it('still lists when the places to choose from cannot be read, and offers to read them again', async () => {
    let fails = true;
    serve(UNIT, ONE, () =>
      fails
        ? Response.json({ error: { code: 'X', message: 'x' } }, { status: 500 })
        : Response.json(OPTIONS),
    );
    renderAt();

    await rowOf(COMPLETE.fullName);
    expect(await screen.findByText('โหลดตัวเลือกตำบลและหมู่บ้านไม่สำเร็จ')).toBeVisible();
    expect(screen.queryByRole('combobox', { name: 'ตำบล' })).toBeNull();
    fails = false;
    await userEvent.click(screen.getByRole('button', { name: 'โหลดตัวเลือกอีกครั้ง' }));
    expect(await screen.findByRole('option', { name: 'สมมติสอง' })).toBeInTheDocument();
  });
});

describe('what a filter cannot tell (#1 story 69)', () => {
  it.each([
    ['device=dependent', { device: 4 }, 'อีก 4 คนยังไม่บันทึกอุปกรณ์ จึงไม่อยู่ในรายชื่อนี้'],
    ['caregiver=none', { caregiver: 20 }, 'อีก 20 คนยังไม่บันทึกผู้ดูแล จึงไม่อยู่ในรายชื่อนี้'],
    ['level=bed_bound', { level: 9 }, 'อีก 9 คนยังไม่มีระดับพึ่งพิง จึงไม่อยู่ในรายชื่อนี้'],
    ['subdistrict=990101', { residence: 2 }, 'อีก 2 คนยังไม่บันทึกที่อยู่ จึงไม่อยู่ในรายชื่อนี้'],
  ])(
    '%s says how many it leaves out because nobody recorded it',
    async (search, leftOut, words) => {
      serve(UNIT, () => peoplePage([COMPLETE], { leftOut }));
      renderAt(`/people?${search}`);

      expect(await screen.findByText(words)).toBeVisible();
      expect(screen.queryByText(/นับในมากกว่าหนึ่งข้อ/)).toBeNull();
    },
  );

  it('says that one person may be counted twice when two filters leave people out', async () => {
    serve(UNIT, () => peoplePage([COMPLETE], { leftOut: { device: 2, caregiver: 3 } }));
    renderAt('/people?device=dependent&caregiver=none');

    expect(await screen.findByText(/^อีก 2 คนยังไม่บันทึกอุปกรณ์/)).toBeVisible();
    expect(screen.getByText(/^อีก 3 คนยังไม่บันทึกผู้ดูแล/)).toBeVisible();
    expect(screen.getByText('คนเดียวกันอาจนับในมากกว่าหนึ่งข้อ')).toBeVisible();
  });

  it('says nothing of it when nobody is left out so', async () => {
    serve(UNIT, () => peoplePage([COMPLETE], { leftOut: { device: 0 } }));
    renderAt('/people?device=dependent');

    await rowOf(COMPLETE.fullName);
    expect(screen.queryByText(/จึงไม่อยู่ในรายชื่อนี้/)).toBeNull();
  });

  it('says that nobody matches, beside whom it could not tell of', async () => {
    serve(UNIT, () => peoplePage([], { leftOut: { caregiver: 20 } }));
    renderAt('/people?caregiver=none');

    expect(await screen.findByText('ไม่มีคนตรงกับตัวกรองนี้')).toBeVisible();
    expect(screen.getByText(/^อีก 20 คนยังไม่บันทึกผู้ดูแล/)).toBeVisible();
    expect(screen.queryByText('ยังไม่มีคนในความดูแล')).toBeNull();
  });

  it('says no review interval is set, never that nought are due', async () => {
    serve(UNIT, () => peoplePage([]));
    renderAt('/people?review=due');

    expect(await screen.findByText('ยังไม่กำหนดรอบทบทวน จึงยังไม่มีใครถึงกำหนด')).toBeVisible();
    expect(screen.queryByRole('list', { name: 'จำนวนคนในรายชื่อ' })).toBeNull();
    expect(screen.queryByText('ไม่มีคนตรงกับตัวกรองนี้')).toBeNull();
  });

  it('never leaves the figures or people of one choice standing under the next', async () => {
    serve(UNIT, ({ filters }) =>
      filters.level
        ? new Promise<Response>(() => {})
        : peoplePage([COMPLETE], { counts: { people: 34 } }),
    );
    renderAt();
    await screen.findByText('34');

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'ระดับพึ่งพิง' }), 'ติดเตียง');

    expect(screen.queryByText('34')).toBeNull();
    expect(screen.queryByRole('row', { name: new RegExp(COMPLETE.fullName) })).toBeNull();
  });
});

describe('the order of the list', () => {
  const heading = (name: string) => screen.getByRole('columnheader', { name });

  it('goes by name, and by what a heading names once it is pressed, then the other way', async () => {
    const { readings } = serve(UNIT, ONE);
    renderAt();
    await rowOf(COMPLETE.fullName);
    expect(heading('ชื่อ-สกุล')).toHaveAttribute('aria-sort', 'ascending');

    await userEvent.click(screen.getByRole('button', { name: 'อายุ' }));
    expect(last(readings)).toEqual({ filters: { sort: 'age', order: 'asc' } });
    expect(address()).toBe('/people?sort=age');
    expect(await screen.findByText('เรียงตามอายุ น้อยไปมาก คนที่ไม่ทราบอายุอยู่ท้าย')).toBeVisible();
    expect(heading('อายุ')).toHaveAttribute('aria-sort', 'ascending');
    expect(heading('ชื่อ-สกุล')).not.toHaveAttribute('aria-sort');

    await userEvent.click(screen.getByRole('button', { name: 'อายุ' }));
    expect(last(readings)).toEqual({ filters: { sort: 'age', order: 'desc' } });
    await waitFor(() => expect(heading('อายุ')).toHaveAttribute('aria-sort', 'descending'));
  });

  // Found by the Standards review: the date was that of no reading at all, in 1970.
  it('says of the rows still shown in what order they are and when they were read', async () => {
    serve(UNIT, ({ filters }) =>
      filters.sort ? new Promise<Response>(() => {}) : peoplePage([COMPLETE]),
    );
    renderAt();
    await rowOf(COMPLETE.fullName);
    const read = screen.getByText(/^ข้อมูลเมื่อ/).textContent;

    await userEvent.click(screen.getByRole('button', { name: 'อายุ' }));

    expect(address()).toBe('/people?sort=age');
    expect(screen.getByText(/^ข้อมูลเมื่อ/).textContent).toBe(read);
    expect(screen.getByText('เรียงตามชื่อ')).toBeVisible();
    expect(heading('ชื่อ-สกุล')).toHaveAttribute('aria-sort', 'ascending');
    expect(heading('อายุ')).not.toHaveAttribute('aria-sort');
  });

  it('can go by name, age, village and Dependency Level, and by nothing else', async () => {
    serve(DISTRICT, ONE);
    renderAt();
    await rowOf(COMPLETE.fullName);

    expect(
      within(screen.getByRole('table'))
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['ชื่อ-สกุล', 'อายุ', 'หมู่บ้าน ตำบล', 'ระดับพึ่งพิง']);
  });

  it('can be put back by name where there are no headings to press', async () => {
    const { readings } = serve(UNIT, ONE);
    renderAt('/people?sort=level&order=desc&level=bed_bound');

    await userEvent.click(await screen.findByRole('button', { name: 'เรียงตามชื่อ' }));

    expect(last(readings)).toEqual({ filters: { level: 'bed_bound' } });
    expect(address()).toBe('/people?level=bed_bound');
  });
});

describe('looking for a name in the list (Spec #1: no name in an address)', () => {
  const look = async (name: string) => {
    const box = await screen.findByRole('searchbox', { name: 'ค้นชื่อ' });
    await userEvent.clear(box);
    await userEvent.type(box, `${name}{Enter}`);
  };

  it('keeps the list to the name besides its filters, and the name out of every address', async () => {
    const { readings, addresses } = serve(UNIT, ({ name }) =>
      peoplePage(name ? [COMPLETE] : [COMPLETE, BARE]),
    );
    renderAt('/people?incomplete=yes&page=2');
    await rowOf(BARE.fullName);

    await look(' บัวเรียน ');

    expect(await screen.findByText('ชื่อใกล้เคียง “บัวเรียน” 1 คน')).toBeVisible();
    expect(last(readings)).toEqual({ filters: { incomplete: 'yes' }, name: 'บัวเรียน' });
    expect(address()).toBe('/people?incomplete=yes');
    expect(addresses.join()).not.toContain('บัวเรียน');
  });

  it('says so when no name comes near it', async () => {
    serve(UNIT, ({ name }) => peoplePage(name ? [] : [COMPLETE]));
    renderAt();

    await look('ไม่มีใคร');

    expect(await screen.findByText('ไม่พบชื่อใกล้เคียง “ไม่มีใคร” ในรายชื่อนี้')).toBeVisible();
  });

  it('lets the name go when it is emptied, and with the filters', async () => {
    const { readings } = serve(UNIT, ONE);
    renderAt();
    await look('บัวเรียน');
    await screen.findByText(/^ชื่อใกล้เคียง/);

    await userEvent.clear(screen.getByRole('searchbox'));
    await userEvent.type(screen.getByRole('searchbox'), '{Enter}');
    await waitFor(() => expect(screen.queryByText(/^ชื่อใกล้เคียง/)).toBeNull());

    await look('บัวเรียน');
    await screen.findByText(/^ชื่อใกล้เคียง/);
    await userEvent.click(screen.getByRole('button', { name: 'ล้างตัวกรอง' }));

    await waitFor(() => expect(screen.queryByText(/^ชื่อใกล้เคียง/)).toBeNull());
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(readings.filter(({ name }) => name === undefined)).not.toHaveLength(0);
  });

  // Found by the Spec review: the page of what was found was kept as a page of everyone.
  it('turns its pages without the address, so that coming back starts the whole list again', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const { readings } = serve(UNIT, ({ filters }) =>
      peoplePage([COMPLETE], { page: Number(filters.page ?? 1), counts: { people: 120 } }),
    );
    renderAt('/people?incomplete=yes&page=2');
    await look('บัวเรียน');
    await screen.findByText(/^ชื่อใกล้เคียง/);
    // Read once, from its first page, and never as page 2 of another list.
    expect(readings.filter(({ name }) => name)).toEqual([
      { filters: { incomplete: 'yes' }, name: 'บัวเรียน' },
    ]);

    await userEvent.click(screen.getByRole('button', { name: 'หน้าถัดไป' }));
    await screen.findByText('หน้า 2 / 3');
    expect(last(readings)).toEqual({
      filters: { incomplete: 'yes', page: '2' },
      name: 'บัวเรียน',
    });
    expect(address()).toBe('/people?incomplete=yes');

    await userEvent.click(screen.getByRole('checkbox', { name: 'ข้อมูลไม่ครบ' }));
    await screen.findByText('หน้า 1 / 3');
    expect(last(readings)).toEqual({ filters: {}, name: 'บัวเรียน' });

    await userEvent.click(screen.getByRole('button', { name: 'หน้าถัดไป' }));
    await screen.findByText('หน้า 2 / 3');
    await userEvent.click(screen.getByRole('link', { name: COMPLETE.fullName }));
    await userEvent.click(screen.getByRole('button', { name: 'back' }));
    await screen.findByText('หน้า 1 / 3');
    expect(last(readings)).toEqual({ filters: {} });
  });

  it('forgets the name once the list is left', async () => {
    const { readings } = serve(UNIT, ONE);
    renderAt();
    await look('บัวเรียน');
    await screen.findByText(/^ชื่อใกล้เคียง/);

    await userEvent.click(screen.getByRole('link', { name: COMPLETE.fullName }));
    await userEvent.click(screen.getByRole('button', { name: 'back' }));

    await rowOf(COMPLETE.fullName);
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(last(readings)).toEqual({ filters: {} });
  });
});

describe('a list that may no longer be read', () => {
  it('takes the people off the screen, with no way to try again', async () => {
    let refused = false;
    serve(UNIT, () =>
      refused
        ? Response.json({ error: { code: 'FORBIDDEN', message: 'x' } }, { status: 403 })
        : peoplePage([COMPLETE]),
    );
    renderAt();
    await rowOf(COMPLETE.fullName);

    refused = true;
    await userEvent.click(screen.getByRole('button', { name: 'โหลดใหม่' }));

    expect(await screen.findByText('บัญชีนี้ไม่มีสิทธิ์ดูรายชื่อคนในความดูแล')).toBeVisible();
    expect(screen.queryByText(COMPLETE.fullName)).toBeNull();
  });
});
