import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { HUB } from '@/test/person-hub';

/** ADL history, Dependency Level and memberships (#15), with the API faked at the fetch boundary. Synthetic Data only. */

const UNIT_STAFF_ME = {
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['registry'],
  user: { userId: 'u-unit', displayName: 'สมศรี ทดสอบ' },
  roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
};

const RECORDED = { at: '2026-12-14T03:00:00.000Z', by: 'สมศรี ทดสอบ' };

const ASSESSED = {
  state: 'assessed',
  level: 'bed_bound',
  totalScore: 3,
  carriedOutOn: '2026-12-14',
  provisional: true,
  criteriaVersion: 'adl-provisional-1',
};

const PERSON = {
  ...HUB,
  fullName: 'นางสมมติ ประเมินดู',
  sex: 'female',
  age: { years: 80, basis: 'year' },
  dateOfBirth: { precision: 'year', year: 1946 },
  recordedAge: null,
  responsibleUnit: { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง' },
  registrationStatus: 'active',
  vitalStatus: 'alive',
  adl: ASSESSED,
  memberships: {
    current: [{ vulnerabilityGroup: 'bed_bound', since: '2026-12-14', recorded: RECORDED }],
    earlier: [
      {
        vulnerabilityGroup: 'home_bound',
        from: '2026-12-10',
        to: '2026-12-14',
        recorded: RECORDED,
      },
    ],
  },
  adlHistory: [
    {
      handle: 'adl-two',
      carriedOutOn: '2026-12-14',
      totalScore: 3,
      level: 'bed_bound',
      provisional: true,
      current: true,
      assessor: { kind: 'account', name: 'สมศรี ทดสอบ' },
      dataSource: 'home_visit',
      recorded: RECORDED,
      canMarkInError: true,
      inError: null,
    },
    {
      handle: 'adl-one',
      carriedOutOn: '2026-12-10',
      totalScore: 5,
      level: 'home_bound',
      provisional: true,
      current: false,
      assessor: { kind: 'named', name: 'พยาบาลสมมติ หน่วยอื่น' },
      dataSource: 'registration',
      recorded: RECORDED,
      canMarkInError: false,
      inError: null,
    },
  ],
  dwelling: null,
  nationalId: { answer: 'reason', reason: 'no_card' },
  recorded: {
    identity: RECORDED,
    nationalId: RECORDED,
    dwelling: null,
    residence: null,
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
  toComplete: ['dwelling_location', 'caregiver', 'medical_device_dependency'],
  careHistory: [],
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

/** What an element says, its spaces (no-break ones too) read as one. */
const textOf = (element: HTMLElement) => element.textContent?.replace(/\s+/g, ' ').trim();

/** Matches the paragraph that says exactly this, however its words are marked up. */
const saying = (text: string) => (_: string, element: Element | null) =>
  element?.tagName === 'P' && textOf(element as HTMLElement) === text;

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** Opens the collapsed ADL history and returns its list. */
async function openAdlHistory(
  container = screen as Pick<typeof screen, 'findByText' | 'getByRole'>,
) {
  await userEvent.click(await container.findByText(/^ประวัติการประเมิน ADL \(/));
  return container.getByRole('list', { name: 'ประวัติการประเมิน ADL' });
}

describe('the three ADL states (#1 story 101)', () => {
  it.each([
    [{ state: 'not_assessed' }, 'ยังไม่ได้ประเมิน ADL'],
    [{ state: 'unknown' }, 'ไม่ทราบผลประเมิน ADL'],
  ])('shows %j as its own state, never as a level or a score', async (adl, said) => {
    serve({ ...PERSON, adl, memberships: { current: [], earlier: [] }, adlHistory: [] });
    renderAt('/person#handle-one');

    const health = await screen.findByRole('region', { name: 'สุขภาพ' });
    expect(within(health).getByText(said)).toBeVisible();
    expect(within(health).queryByText('ระดับภาวะพึ่งพิง:')).toBeNull();
    expect(within(health).queryByText(/คะแนน ADL/)).toBeNull();
  });
});

describe('memberships on the person page (#1 stories 85, 97)', () => {
  it('shows each membership in effect with when it began and why, and the ones that ended', async () => {
    serve();
    renderAt('/person#handle-one');

    const groups = await screen.findByRole('region', { name: 'กลุ่มเปราะบาง' });
    await userEvent.click(within(groups).getByText('ประวัติกลุ่มเปราะบาง (1)'));
    expect(within(groups).getAllByRole('listitem').map(textOf)).toEqual([
      'ติดเตียง ตั้งแต่ 14 ธ.ค. 2569 · จากการประเมิน ADL · บันทึก 14 ธ.ค. 2569 โดย สมศรี ทดสอบ',
      'ติดบ้าน 10 ธ.ค. 2569 – 14 ธ.ค. 2569 · บันทึก 14 ธ.ค. 2569 โดย สมศรี ทดสอบ',
    ]);
  });

  it('says plainly when no membership is in effect, in the data-quality language', async () => {
    serve({ ...PERSON, memberships: { current: [], earlier: [] } });
    renderAt('/person#handle-one');

    const groups = await screen.findByRole('region', { name: 'กลุ่มเปราะบาง' });
    expect(within(groups).getByText('ไม่มีกลุ่มเปราะบางที่มีผลอยู่')).toBeVisible();
  });
});

describe('ADL history on the person page (#1 stories 97, 100)', () => {
  it('lists every assessment, the one carried out last first, with its source and assessor, and marks the current one', async () => {
    serve({
      ...PERSON,
      adlHistory: PERSON.adlHistory.map((entry) => ({ ...entry, canMarkInError: false })),
    });
    renderAt('/person#handle-one');

    const health = await screen.findByRole('region', { name: 'สุขภาพ' });
    const history = await openAdlHistory(within(health));
    expect(within(history).getAllByRole('listitem').map(textOf)).toEqual([
      '14 ธ.ค. 2569 · คะแนน 3/20 ติดเตียง (เกณฑ์ชั่วคราว) · ครั้งปัจจุบัน เยี่ยมบ้าน · ประเมินโดย สมศรี ทดสอบ',
      '10 ธ.ค. 2569 · คะแนน 5/20 ติดบ้าน (เกณฑ์ชั่วคราว) ตอนลงทะเบียน · ประเมินโดย พยาบาลสมมติ หน่วยอื่น · บันทึกโดย สมศรี ทดสอบ',
    ]);
  });
});

describe('an assessment recorded in error, on the person page (#1 story 99)', () => {
  it('stays in the history struck through, with why, by whom and when, and is not the current one', async () => {
    const [, registered] = PERSON.adlHistory;
    serve({
      ...PERSON,
      adlHistory: [
        {
          ...PERSON.adlHistory[0],
          current: false,
          canMarkInError: false,
          inError: { reason: 'พิมพ์คะแนนผิด', recorded: RECORDED },
        },
        { ...registered, current: true },
      ],
    });
    renderAt('/person#handle-one');

    const history = await openAdlHistory();
    const [mistyped] = within(history).getAllByRole('listitem');
    expect(textOf(mistyped!)).toBe(
      '14 ธ.ค. 2569 · คะแนน 3/20 ติดเตียง (เกณฑ์ชั่วคราว) เยี่ยมบ้าน · ประเมินโดย สมศรี ทดสอบ บันทึกผิดพลาด: พิมพ์คะแนนผิด · 14 ธ.ค. 2569 โดย สมศรี ทดสอบ',
    );
    expect(mistyped!.querySelector('s')).not.toBeNull();
  });
});

const ADL_PATH = '/api/modules/registry/people/handle-one/adl-assessments';

/** A Person whose Current Assessment, from registration, places them Home-bound. */
const HOME_BOUND = {
  ...PERSON,
  adl: { ...ASSESSED, level: 'home_bound', totalScore: 5, carriedOutOn: '2026-12-10' },
  memberships: {
    current: [{ vulnerabilityGroup: 'home_bound', since: '2026-12-10', recorded: RECORDED }],
    earlier: [],
  },
  adlHistory: [{ ...PERSON.adlHistory[1], current: true }],
};

describe('recording a new ADL Assessment (#1 stories 97, 98)', () => {
  it('records the score, the day, who assessed and where from, after saying what it will change', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-14T03:00:00.000Z'));
    const calls = serve(HOME_BOUND, (call) =>
      call.method === 'POST' && call.path === ADL_PATH
        ? Response.json({ recorded: true }, { status: 201 })
        : undefined,
    );
    renderAt('/person#handle-one');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('link', { name: 'บันทึกการประเมิน ADL ใหม่' }));
    expect(await screen.findByRole('heading', { name: 'บันทึกการประเมิน ADL' })).toBeVisible();
    await user.type(screen.getByLabelText('คะแนน ADL รวม'), '3');
    // The day it was carried out starts as today (GLOSSARY: Effective Time).
    const carriedOut = screen.getByRole('group', { name: 'วันที่ประเมิน' });
    expect(within(carriedOut).getByLabelText('วัน')).toHaveValue('14');
    expect(screen.getByRole('radio', { name: 'ฉันเป็นผู้ประเมิน' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'เยี่ยมบ้าน' }));
    // The level is worked out from the score, never chosen, and says what it rests on.
    expect(screen.getByText(saying('ผลการประเมิน: ติดเตียง (เกณฑ์ชั่วคราว ยังไม่ได้รับรอง)'))).toBeVisible();
    expect(screen.getByText('เมื่อบันทึก: เริ่มกลุ่มติดเตียง · สิ้นสุดกลุ่มติดบ้าน')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'บันทึกการประเมิน' }));

    expect(await screen.findByText('บันทึกการประเมิน ADL แล้ว')).toBeVisible();
    // A level under provisional criteria is never taken for an endorsed one (#1 story 102).
    expect(
      screen.getByText('ระดับภาวะพึ่งพิงตอนนี้: ติดบ้าน (เกณฑ์ชั่วคราว) ตามการประเมินวันที่ 10 ธ.ค. 2569'),
    ).toBeVisible();
    expect(calls.find((call) => call.method === 'POST')).toMatchObject({
      path: ADL_PATH,
      body: {
        totalScore: 3,
        carriedOutOn: '2026-12-14',
        assessor: { kind: 'account' },
        dataSource: 'home_visit',
        criteriaVersion: 'adl-provisional-1',
      },
    });
  });
});

describe('recording an ADL Assessment, when it changes nothing or cannot go on', () => {
  it('does not save a day in a Common Era year, which every dated form refuses alike (#109)', async () => {
    const calls = serve(HOME_BOUND);
    renderAt('/person/adl-assessment#handle-one');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('คะแนน ADL รวม'), '3');
    await user.click(screen.getByRole('radio', { name: 'เยี่ยมบ้าน' }));
    const year = within(screen.getByRole('group', { name: 'วันที่ประเมิน' })).getByLabelText(
      'ปี (พ.ศ.)',
    );
    await user.clear(year);
    await user.type(year, '1950');

    await user.click(screen.getByRole('button', { name: 'บันทึกการประเมิน' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('ต้องเป็นปี พ.ศ. 4 หลัก เช่น 2491');
    expect(year).toHaveAttribute('aria-invalid', 'true');
    expect(calls.filter((call) => call.method === 'POST')).toEqual([]);
  });

  // Characterization: adlConsequenceOf and the named assessor were built with the record page.
  it('says an assessment carried out before the current one only joins the history, and sends who assessed by name', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-14T03:00:00.000Z'));
    const calls = serve(HOME_BOUND, (call) =>
      call.method === 'POST' && call.path === ADL_PATH
        ? Response.json({ recorded: true }, { status: 201 })
        : undefined,
    );
    renderAt('/person/adl-assessment#handle-one');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('คะแนน ADL รวม'), '14');
    const carriedOut = screen.getByRole('group', { name: 'วันที่ประเมิน' });
    await user.clear(within(carriedOut).getByLabelText('วัน'));
    await user.type(within(carriedOut).getByLabelText('วัน'), '1');
    await user.click(screen.getByRole('radio', { name: 'ผู้อื่น (ระบุชื่อ)' }));
    await user.type(screen.getByLabelText('ชื่อผู้ประเมิน'), 'พยาบาลสมมติ จากบันทึก');
    await user.click(screen.getByRole('radio', { name: 'จากบันทึกหรือเอกสาร' }));

    expect(
      screen.getByText('ประเมินก่อนครั้งปัจจุบัน (10 ธ.ค. 2569) จึงเข้าประวัติ ไม่เปลี่ยนระดับและกลุ่มเปราะบาง'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'บันทึกการประเมิน' }));

    await screen.findByText('บันทึกการประเมิน ADL แล้ว');
    expect(calls.find((call) => call.method === 'POST')?.body).toMatchObject({
      totalScore: 14,
      carriedOutOn: '2026-12-01',
      assessor: { kind: 'named', name: 'พยาบาลสมมติ จากบันทึก' },
      dataSource: 'existing_record',
    });
  });

  // Characterization: adlAssessmentOf was built with the record page.
  it('names what is missing and sends nothing', async () => {
    const calls = serve(HOME_BOUND);
    renderAt('/person/adl-assessment#handle-one');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'บันทึกการประเมิน' }));

    const summary = screen.getByRole('alert');
    expect(within(summary).getAllByRole('link').map(textOf)).toEqual([
      'คะแนน ADL รวม: ยังไม่ได้กรอก',
      'แหล่งข้อมูล: ยังไม่ได้เลือก',
    ]);
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  // Characterization: SaveFailure says why the server refused, with the form kept.
  it('says plainly why the server refused it, and keeps what was entered', async () => {
    serve(HOME_BOUND, (call) =>
      call.method === 'POST' && call.path === ADL_PATH
        ? Response.json({ error: { code: 'FUTURE_DATE', message: 'x' } }, { status: 422 })
        : undefined,
    );
    renderAt('/person/adl-assessment#handle-one');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('คะแนน ADL รวม'), '3');
    await user.click(screen.getByRole('radio', { name: 'เยี่ยมบ้าน' }));
    await user.click(screen.getByRole('button', { name: 'บันทึกการประเมิน' }));

    expect(await screen.findByText(/วันที่ประเมินต้องไม่เลยวันนี้/)).toBeVisible();
    expect(screen.getByLabelText('คะแนน ADL รวม')).toHaveValue('3');
  });
});

describe('marking an assessment recorded in error (#1 story 99)', () => {
  it('offers the mark only where it may be made, asks why, and then offers to record a new one', async () => {
    let marked = false;
    const calls = serve(PERSON, (call) => {
      if (call.method === 'POST' && call.path === `${ADL_PATH}/adl-two/error`) {
        marked = true;
        return Response.json({ markedInError: true });
      }
      if (call.path === PERSON_PATH && marked) {
        return Response.json({
          person: {
            ...HOME_BOUND,
            adlHistory: [
              {
                ...PERSON.adlHistory[0],
                current: false,
                canMarkInError: false,
                inError: { reason: 'พิมพ์คะแนนผิด', recorded: RECORDED },
              },
              ...HOME_BOUND.adlHistory,
            ],
          },
        });
      }
      return undefined;
    });
    renderAt('/person#handle-one');
    const user = userEvent.setup();

    const history = await openAdlHistory();
    const [latest, registered] = within(history).getAllByRole('listitem');
    // Only its recorder on the day, or the District Health Office, may mark it.
    expect(within(registered!).queryByRole('button')).toBeNull();
    await user.click(within(latest!).getByRole('button', { name: /^บันทึกว่าผิดพลาด… การประเมิน 14/ }));
    // A reason is always given; without one nothing is sent.
    await user.click(screen.getByRole('button', { name: 'ยืนยันว่าผิดพลาด' }));
    expect(screen.getByText('ยังไม่ได้กรอก')).toBeVisible();
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
    await user.type(screen.getByLabelText('เหตุผลที่บันทึกผิดพลาด'), 'พิมพ์คะแนนผิด');
    await user.click(screen.getByRole('button', { name: 'ยืนยันว่าผิดพลาด' }));

    expect(await screen.findByText('บันทึกว่าการประเมินผิดพลาดแล้ว')).toBeVisible();
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      reason: 'พิมพ์คะแนนผิด',
    });
    const notice = screen.getByText('บันทึกว่าการประเมินผิดพลาดแล้ว').closest('[role="status"]');
    expect(
      within(notice as HTMLElement).getByRole('link', { name: 'บันทึกการประเมิน ADL ใหม่' }),
    ).toHaveAttribute('href', '/person/adl-assessment#handle-one');
  });
});
