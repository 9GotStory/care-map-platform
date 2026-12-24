import {
  focusManager,
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { DISTRICT_HEALTH_OFFICE } from '@/test/district-health-office';
import { HUB } from '@/test/person-hub';

/**
 * The PM2.5 section of the person page (#44; Spec #3 stories 56–62), with the API faked at the
 * fetch boundary, for presentation rules only. Synthetic Data only (ADR-0018).
 */

const PERSON_PATH = '/api/modules/registry/people/handle-one';
const MONITORING = '/api/modules/pm25/people/handle-one/monitoring';

const me = (role: string, activatedModules = ['registry', 'pm25']) => ({
  user: { userId: 'u-monitoring', displayName: 'สมศรี ทดสอบ' },
  roles: [role === 'service_unit_staff' ? { role, serviceUnitId: 'SU-SYN-01' } : { role }],
  permissionSets: [],
  syntheticDataLabel: true,
  districtHealthOffice: DISTRICT_HEALTH_OFFICE,
  activatedModules,
});
const UNIT = me('service_unit_staff');

const RECORDED = { at: '2026-12-13T03:00:00.000Z', by: 'สมศรี ทดสอบ' };
const PERSON = {
  ...HUB,
  fullName: 'นางสมมติ ฝุ่นเยอะ',
  sex: 'female',
  age: { years: 78, basis: 'year' },
  dateOfBirth: { precision: 'year', year: 1948 },
  recordedAge: null,
  responsibleUnit: { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง' },
  registrationStatus: 'active',
  vitalStatus: 'alive',
  adl: { state: 'not_assessed' },
  memberships: { current: [], earlier: [] },
  adlHistory: [],
  dwelling: null,
  nationalId: { answer: 'reason', reason: 'no_card' },
  recorded: {
    identity: RECORDED,
    nationalId: RECORDED,
    dwelling: null,
    residence: null,
    health: null,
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
  careHistory: [],
};

const CRITERIA = {
  version: 'enrollment-synthetic-1',
  synthetic: true,
  statement: 'พึ่งพาเครื่องผลิตออกซิเจน ถังออกซิเจน หรือเครื่องช่วยหายใจอยู่ตอนนี้',
};
const APPROVED = {
  enrollment: CRITERIA.version,
  episode_rules: null,
  level_bands: null,
  warning_sign_screening: null,
  follow_up_guidance: null,
  hazard_risk_assessment: null,
};
/** Relied on from 1 December in Thailand. */
const CYLINDER = {
  handle: 'reason-cylinder',
  device: 'oxygen_cylinder',
  since: '2026-11-30T17:00:00.000Z',
};
const VENTILATOR = {
  handle: 'reason-ventilator',
  device: 'home_ventilator',
  since: '2026-12-04T17:00:00.000Z',
};
const ELIGIBLE = {
  approvedCriteria: APPROVED,
  criteria: CRITERIA,
  eligibility: { state: 'eligible', reasons: [CYLINDER] },
  enrolling: { open: true },
  enrollment: null,
  followUps: [],
  earlier: [],
};
const ENROLLMENT = {
  handle: 'enrollment-one',
  criteria: { version: CRITERIA.version, synthetic: true },
  reason: { device: 'oxygen_cylinder', since: CYLINDER.since, until: null },
  started: {
    effectiveAt: '2026-12-09T17:00:00.000Z',
    enteredAt: '2026-12-12T03:00:00.000Z',
    by: 'สมหญิง ทดสอบ',
    organization: { kind: 'unit', name: 'รพ.สต.ทดสอบหนึ่ง' },
  },
};
const ENROLLED = {
  ...ELIGIBLE,
  enrolling: { open: false, because: 'already_enrolled' },
  enrollment: ENROLLMENT,
};
const PAST = {
  criteria: ENROLLMENT.criteria,
  reason: ENROLLMENT.reason,
  started: ENROLLMENT.started,
};
const ENDED = {
  ...ELIGIBLE,
  earlier: [
    {
      ...PAST,
      ended: {
        effectiveAt: '2026-12-13T17:00:00.000Z',
        enteredAt: '2026-12-15T03:00:00.000Z',
        by: 'สมชาย ทดสอบ',
        organization: { kind: 'district_health_office' },
      },
      endReason: 'ไม่ต้องใช้ออกซิเจนแล้ว (สมมติ)',
      endedBecause: null,
    },
  ],
};

interface Call {
  method: string;
  path: string;
  body: unknown;
}

/** Fakes the API: the section as `read` gives it, and `answer` for whatever is posted. */
function serve(
  read: () => unknown,
  answer: (call: Call) => Response | Promise<Response> = () => refusal('NOT_FOUND', 404),
  session: unknown = UNIT,
) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(new URL(String(input), 'https://caremap.test'), init);
    const path = new URL(request.url).pathname;
    if (path === '/api/me') return Response.json(session);
    if (path === '/api/open-events') return Response.json({ entries: [], incomplete: false });
    const posted = request.method === 'POST';
    const call = { method: request.method, path, body: posted ? await request.json() : undefined };
    calls.push(call);
    if (posted) return await answer(call);
    if (path === PERSON_PATH) return Response.json({ person: PERSON });
    if (path === MONITORING) {
      const view = await read();
      return view instanceof Response ? view : Response.json(view);
    }
    return refusal('NOT_FOUND', 404);
  });
  return calls;
}

const refusal = (code: string, status: number) =>
  Response.json({ error: { code, message: 'x' } }, { status });

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/person#handle-one']}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const section = () => screen.findByRole('region', { name: 'ฝุ่น PM2.5' });
/** The section once read. */
async function readSection() {
  const region = await section();
  await within(region).findByText('การประเมินความเสี่ยง');
  return region;
}
/** What an element says, its spaces (no-break ones too) read as one. */
const textOf = (element: HTMLElement) => element.textContent?.replace(/\s+/g, ' ').trim();

afterEach(() => {
  vi.restoreAllMocks();
  act(() => {
    onlineManager.setOnline(true);
    focusManager.setFocused(undefined);
  });
});

/** Comes back to the page, which reads the section again. */
const comeBack = () =>
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });

describe('what the section says (Spec #3 stories 57, 59, 61 and 62)', () => {
  it('keeps enrolment, eligibility and risk apart for someone not enrolled', async () => {
    serve(() => ELIGIBLE);
    renderPage();

    const said = textOf(await readSection());
    expect(said).toContain('ไม่ได้อยู่ในการติดตามรายบุคคล');
    expect(said).toContain('เข้าเกณฑ์: ถังออกซิเจน ตั้งแต่ 1 ธ.ค. 2569');
    expect(said).toContain(`เกณฑ์ที่ใช้อยู่ (${CRITERIA.version}): ${CRITERIA.statement}`);
    expect(said).toContain('เกณฑ์สมมติ');
    expect(said).toContain('ยังไม่มีเกณฑ์ จึงไม่แสดงระดับความเสี่ยง');
  });

  it('keeps the risk line once risk criteria are approved, and still names no level', async () => {
    serve(() => ({
      ...ELIGIBLE,
      approvedCriteria: { ...APPROVED, hazard_risk_assessment: 'risk-synthetic-1' },
    }));
    renderPage();
    await readSection();
    // A gap in the data, so in the data-quality language (DESIGN.md).
    expect(screen.getByText('ยังไม่ได้ประเมินความเสี่ยง')).toHaveClass('text-dq');
  });

  it('shows an enrolment with its day, reason, criteria and who recorded it', async () => {
    serve(() => ENROLLED);
    renderPage();

    const said = textOf(await readSection());
    expect(said).toContain('อยู่ในการติดตามรายบุคคล ตั้งแต่ 10 ธ.ค. 2569');
    expect(said).toContain('เหตุผล: ถังออกซิเจน');
    expect(said).toContain('เกณฑ์ enrollment-synthetic-1');
    expect(said).toContain('บันทึก 12 ธ.ค. 2569 โดย สมหญิง ทดสอบ (รพ.สต.ทดสอบหนึ่ง)');
    expect(said).toContain('ยังไม่มีบันทึกการติดตาม');
    expect(screen.queryByRole('button', { name: /เริ่มการติดตาม/ })).not.toBeInTheDocument();
  });

  it('still shows an enrolment whose reason has ended, and that they no longer meet the criteria', async () => {
    serve(() => ({
      ...ENROLLED,
      eligibility: { state: 'not_eligible' },
      enrollment: { ...ENROLLMENT, reason: { ...PAST.reason, until: '2026-12-13T17:00:00.000Z' } },
    }));
    renderPage();

    const said = textOf(await readSection());
    expect(said).toContain('อยู่ในการติดตามรายบุคคล ตั้งแต่');
    expect(said).toContain('ถังออกซิเจน (เลิกใช้ 14 ธ.ค. 2569)');
    expect(said).toContain('ยังไม่พบเหตุผลตามเกณฑ์ในข้อมูลที่บันทึกไว้');
  });

  it.each([
    [
      'no criteria are approved',
      { criteria: null, eligibility: { state: 'no_approved_criteria' } },
      'no_approved_criteria',
      'เริ่มการติดตามไม่ได้ เพราะยังไม่มีเกณฑ์ที่อนุมัติ',
    ],
    [
      'nothing recorded meets them',
      { eligibility: { state: 'not_eligible' } },
      'not_eligible',
      'เริ่มการติดตามได้เมื่อมีเหตุผลตามเกณฑ์ อายุหรือการตั้งครรภ์อย่างเดียวไม่ใช่เหตุผล',
    ],
    [
      'the Person is not Active',
      {},
      'person_not_active',
      'เริ่มการติดตามไม่ได้ เพราะสถานะของคนนี้ไม่ใช่ “อยู่ในทะเบียน”',
    ],
    ['the Person has died', {}, 'person_deceased', 'เริ่มการติดตามไม่ได้ เพราะบันทึกว่าเสียชีวิตแล้ว'],
  ])('offers no enrolment and says why when %s', async (_when, over, because, why) => {
    serve(() => ({ ...ELIGIBLE, ...over, enrolling: { open: false, because } }));
    renderPage();

    expect(textOf(await readSection())).toContain(why);
    expect(screen.queryByRole('button', { name: /เริ่มการติดตาม/ })).not.toBeInTheDocument();
  });

  it.each([
    ['deceased', 'เสียชีวิต'],
    ['moved_out', 'ย้ายออกนอกพื้นที่'],
    ['inactive', 'พักทะเบียน'],
    ['registered_in_error', 'ขึ้นทะเบียนผิดพลาด'],
  ])(
    'says of an enrolment the registry ended (%s) that nobody ended it by hand (#52)',
    async (endedBecause, why) => {
      const when = {
        effectiveAt: '2026-12-13T17:00:00.000Z',
        enteredAt: '2026-12-13T17:00:00.000Z',
      };
      serve(() => ({
        ...ELIGIBLE,
        earlier: [{ ...PAST, ended: when, endReason: null, endedBecause }],
      }));
      renderPage();

      const region = await readSection();
      await userEvent.click(within(region).getByText('ประวัติการติดตามรายบุคคล (1)'));
      const said = textOf(within(region).getByRole('list', { name: 'ประวัติการติดตามรายบุคคล' }));
      expect(said).toContain('10 ธ.ค. 2569 – 14 ธ.ค. 2569');
      expect(said).toContain(`เหตุผลที่ยุติ: ${why}`);
      expect(said).toContain('ยุติ: ระบบยุติให้ตามทะเบียน 14 ธ.ค. 2569');
      // Neither a nameless recorder nor the office is said to have done it.
      expect(said).not.toContain('ไม่ทราบชื่อ');
      expect(said).not.toContain('สสอ.สมมติ');
    },
  );

  it('keeps every ended enrolment in the history, with why it ended', async () => {
    serve(() => ENDED);
    renderPage();

    const region = await readSection();
    await userEvent.click(within(region).getByText('ประวัติการติดตามรายบุคคล (1)'));
    const history = within(region).getByRole('list', { name: 'ประวัติการติดตามรายบุคคล' });
    const said = textOf(history);
    expect(said).toContain('10 ธ.ค. 2569 – 14 ธ.ค. 2569');
    expect(said).toContain('ถังออกซิเจน');
    expect(said).toContain('เหตุผลที่ยุติ: ไม่ต้องใช้ออกซิเจนแล้ว (สมมติ)');
    expect(said).toContain('บันทึก 15 ธ.ค. 2569 โดย สมชาย ทดสอบ (สสอ.สมมติ)');
  });

  it('is not shown, nor asked for, while the Module is not activated', async () => {
    const calls = serve(() => ELIGIBLE, undefined, me('service_unit_staff', ['registry']));
    renderPage();
    await screen.findByRole('region', { name: 'หน่วยรับผิดชอบ' });
    expect(screen.queryByRole('region', { name: 'ฝุ่น PM2.5' })).not.toBeInTheDocument();
    expect(calls.map(({ path }) => path)).not.toContain(MONITORING);
  });

  it('says it could not be read and offers to try again, while the page stands', async () => {
    let up = false;
    serve(() => (up ? ELIGIBLE : refusal('INTERNAL', 500)));
    renderPage();

    const region = await section();
    expect(await within(region).findByRole('alert')).toHaveTextContent(
      'ข้อมูลส่วนนี้ยังไม่ได้แสดง ส่วนอื่นของหน้านี้ยังใช้ได้',
    );
    expect(screen.getByRole('region', { name: 'หน่วยรับผิดชอบ' })).toBeVisible();
    up = true;
    await userEvent.click(within(region).getByRole('button', { name: 'ลองใหม่' }));
    expect(textOf(await readSection())).toContain('ไม่ได้อยู่ในการติดตามรายบุคคล');
  });
});

const START = 'เริ่มการติดตามรายบุคคล…';
const END = 'ยุติการติดตาม…';

/** Types a day in place of today's. */
async function enterDay(form: HTMLElement, day: string) {
  const field = within(form).getByLabelText('วัน');
  await userEvent.clear(field);
  await userEvent.type(field, day);
}

async function openForm(opener: string, name: string) {
  const region = await readSection();
  await userEvent.click(within(region).getByRole('button', { name: opener }));
  return within(region).getByRole('form', { name });
}
const openStart = () => openForm(START, 'เริ่มการติดตามรายบุคคล');
const openEnd = () => openForm(END, 'ยุติการติดตาม');

describe('starting it (Spec #3 stories 56 and 58)', () => {
  it('cites the only accepted reason, dates it today, and says it has started', async () => {
    let enrolled = false;
    const calls = serve(
      () => (enrolled ? ENROLLED : ELIGIBLE),
      () => {
        enrolled = true;
        return Response.json({ enrolled: true }, { status: 201 });
      },
    );
    renderPage();

    const form = await openStart();
    expect(within(form).getByLabelText('เหตุผลด้านสุขภาพ')).toHaveFocus();
    expect(within(form).getByLabelText('เหตุผลด้านสุขภาพ')).toHaveValue('oxygen_cylinder');
    const today = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await userEvent.click(within(form).getByRole('button', { name: 'เริ่มการติดตาม' }));

    const notice = (await screen.findByText('เริ่มการติดตามรายบุคคลแล้ว')).closest('[role="status"]');
    await waitFor(() => expect(notice).toHaveFocus());
    expect(calls.find(({ method }) => method === 'POST')).toMatchObject({
      path: MONITORING,
      body: { reason: 'reason-cylinder', effectiveDate: today },
    });
    const said = textOf(await readSection());
    expect(said).toContain('เริ่มการติดตามรายบุคคลแล้ว ตั้งแต่วันที่ 10 ธ.ค. 2569');
    expect(said).toContain('อยู่ในการติดตามรายบุคคล ตั้งแต่');
    expect(screen.queryByRole('button', { name: START })).not.toBeInTheDocument();
  });

  it('asks which reason when there are several, and sends nothing until one is chosen', async () => {
    const calls = serve(
      () => ({ ...ELIGIBLE, eligibility: { state: 'eligible', reasons: [CYLINDER, VENTILATOR] } }),
      () => Response.json({ enrolled: true }, { status: 201 }),
    );
    renderPage();

    const form = await openStart();
    const reason = within(form).getByLabelText('เหตุผลด้านสุขภาพ');
    await userEvent.click(within(form).getByRole('button', { name: 'เริ่มการติดตาม' }));
    expect(reason).toHaveAccessibleDescription('ยังไม่ได้เลือกเหตุผลด้านสุขภาพ');
    expect(reason).toHaveFocus();
    expect(calls.some(({ method }) => method === 'POST')).toBe(false);

    await userEvent.selectOptions(reason, 'home_ventilator');
    await userEvent.click(within(form).getByRole('button', { name: 'เริ่มการติดตาม' }));
    await waitFor(() =>
      expect(calls.find(({ method }) => method === 'POST')).toMatchObject({
        body: { reason: 'reason-ventilator' },
      }),
    );
  });

  it('keeps what was entered when the day is refused, and says why', async () => {
    serve(
      () => ELIGIBLE,
      () => refusal('BEFORE_REASON', 422),
    );
    renderPage();

    const form = await openStart();
    await enterDay(form, '1');
    await userEvent.click(within(form).getByRole('button', { name: 'เริ่มการติดตาม' }));

    expect(await within(form).findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(
      'วันที่เริ่มต้องไม่ก่อนวันที่เริ่มใช้อุปกรณ์ที่อ้างเป็นเหตุผล',
    );
    expect(within(form).getByLabelText('วัน')).toHaveValue('1');
  });

  it('says so when the Person is no longer Active on saving', async () => {
    serve(
      () => ELIGIBLE,
      () => refusal('PERSON_NOT_ACTIVE', 409),
    );
    renderPage();

    const form = await openStart();
    await userEvent.click(within(form).getByRole('button', { name: 'เริ่มการติดตาม' }));

    expect(await screen.findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(
      'สถานะของคนนี้ไม่ใช่ “อยู่ในทะเบียน”',
    );
  });

  it('says so when a colleague has started it meanwhile, and shows theirs', async () => {
    let enrolled = false;
    serve(
      () => (enrolled ? ENROLLED : ELIGIBLE),
      () => {
        enrolled = true;
        return refusal('ALREADY_ENROLLED', 409);
      },
    );
    renderPage();

    const form = await openStart();
    await userEvent.click(within(form).getByRole('button', { name: 'เริ่มการติดตาม' }));

    await waitFor(() => expect(form).not.toBeInTheDocument());
    const told = screen.getByRole('group', { name: 'ยังไม่ได้บันทึก' });
    await waitFor(() => expect(told).toHaveFocus());
    expect(told).toHaveTextContent('คนนี้อยู่ในการติดตามแล้ว');
    expect(textOf(await readSection())).toContain('โดย สมหญิง ทดสอบ');
  });

  it('names the first day that counts, and sends nothing dated before it', async () => {
    const calls = serve(() => ELIGIBLE);
    renderPage();

    const form = await openStart();
    expect(
      within(form).getByRole('option', { name: /^ถังออกซิเจน \(ใช้ตั้งแต่ 1\sธ\.ค\.\s2569\)$/ }),
    ).toBeInTheDocument();
    const year = within(form).getByLabelText('ปี (พ.ศ.)');
    await userEvent.clear(year);
    await userEvent.type(year, '2568');
    await userEvent.click(within(form).getByRole('button', { name: 'เริ่มการติดตาม' }));

    expect(textOf(form)).toContain('ต้องไม่ก่อน 1 ธ.ค. 2569 ซึ่งเป็นวันที่เริ่มใช้อุปกรณ์');
    expect(calls.some(({ method }) => method === 'POST')).toBe(false);
  });

  it('never cites another reason than the one chosen, when that one is gone', async () => {
    let reasons = [CYLINDER, VENTILATOR];
    const calls = serve(() => ({ ...ELIGIBLE, eligibility: { state: 'eligible', reasons } }));
    renderPage();

    const form = await openStart();
    const reason = within(form).getByLabelText('เหตุผลด้านสุขภาพ');
    await userEvent.selectOptions(reason, 'home_ventilator');
    reasons = [CYLINDER];
    comeBack();
    await waitFor(() => expect(reason).toHaveValue(''));

    await userEvent.click(within(form).getByRole('button', { name: 'เริ่มการติดตาม' }));
    expect(reason).toHaveAccessibleDescription('ยังไม่ได้เลือกเหตุผลด้านสุขภาพ');
    expect(calls.some(({ method }) => method === 'POST')).toBe(false);
  });

  it('says why an open form closed, when a colleague acted before anything was sent', async () => {
    let enrolled = false;
    serve(() => (enrolled ? ENROLLED : ELIGIBLE));
    renderPage();

    const form = await openStart();
    enrolled = true;
    comeBack();
    await waitFor(() => expect(form).not.toBeInTheDocument());
    const told = screen.getByRole('group', { name: 'ฟอร์มปิดแล้ว เพราะสถานะเปลี่ยนไป' });
    expect(told).toHaveTextContent('ยังไม่ได้บันทึกสิ่งที่กรอกไว้');
    await waitFor(() => expect(told).toHaveFocus());
  });

  it('never brings back a failure whose form was cancelled', async () => {
    let enrolled = false;
    serve(
      () => (enrolled ? ENROLLED : ELIGIBLE),
      () => refusal('AUDIT_UNAVAILABLE', 503),
    );
    renderPage();

    const form = await openStart();
    await userEvent.click(within(form).getByRole('button', { name: 'เริ่มการติดตาม' }));
    await within(form).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    await userEvent.click(within(form).getByRole('button', { name: 'ยกเลิก' }));
    enrolled = true;
    comeBack();
    await screen.findByRole('button', { name: END });
    expect(screen.queryByRole('group', { name: 'ยังไม่ได้บันทึก' })).not.toBeInTheDocument();
  });

  it('never holds up a registry form while it is read again', async () => {
    let added = false;
    serve(
      () => (added ? new Promise(() => undefined) : ELIGIBLE),
      () => {
        added = true;
        return Response.json({}, { status: 201 });
      },
    );
    renderPage();

    await readSection();
    await userEvent.click(screen.getByRole('button', { name: 'เพิ่มอุปกรณ์' }));
    const form = screen.getByRole('form', { name: 'เพิ่มอุปกรณ์' });
    await userEvent.click(within(form).getByRole('radio', { name: 'ถังออกซิเจน' }));
    await userEvent.click(within(form).getByRole('button', { name: 'บันทึกอุปกรณ์' }));
    await waitFor(() => expect(form).not.toBeInTheDocument());
  });

  it('never offers again what was saved when the newest state cannot be read', async () => {
    let state: 'before' | 'unread' | 'after' = 'before';
    serve(
      () =>
        state === 'before' ? ELIGIBLE : state === 'after' ? ENROLLED : refusal('INTERNAL', 500),
      () => {
        state = 'unread';
        return Response.json({ enrolled: true }, { status: 201 });
      },
    );
    renderPage();

    const form = await openStart();
    await userEvent.click(within(form).getByRole('button', { name: 'เริ่มการติดตาม' }));

    expect(await screen.findByText('เริ่มการติดตามรายบุคคลแล้ว')).toBeVisible();
    const region = await section();
    expect(within(region).getByRole('alert')).toHaveTextContent(
      'บันทึกแล้ว แต่ยังอ่านสถานะล่าสุดมาแสดงไม่ได้',
    );
    expect(textOf(region)).not.toContain('ไม่ได้อยู่ในการติดตามรายบุคคล');
    expect(screen.queryByRole('button', { name: START })).not.toBeInTheDocument();

    state = 'after';
    await userEvent.click(within(region).getByRole('button', { name: 'ลองใหม่' }));
    await waitFor(() => expect(textOf(region)).toContain('อยู่ในการติดตามรายบุคคล ตั้งแต่'));
    expect(within(region).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps nothing on screen once the Person may no longer be seen', async () => {
    let gone = false;
    serve(
      () => (gone ? refusal('PERSON_NOT_FOUND', 404) : ELIGIBLE),
      () => {
        gone = true;
        return refusal('PERSON_NOT_FOUND', 404);
      },
    );
    renderPage();

    const form = await openStart();
    await userEvent.click(within(form).getByRole('button', { name: 'เริ่มการติดตาม' }));
    await waitFor(() => expect(form).not.toBeInTheDocument());
    expect(textOf(await section())).not.toContain('ถังออกซิเจน');
    expect(textOf(await section())).toContain('ไม่พบข้อมูลของคนนี้');
  });

  it('fails at once while offline, and is never sent later', async () => {
    const calls = serve(
      () => ELIGIBLE,
      () => Promise.reject(new TypeError('offline')),
    );
    renderPage();

    const form = await openStart();
    act(() => onlineManager.setOnline(false));
    await userEvent.click(within(form).getByRole('button', { name: 'เริ่มการติดตาม' }));
    expect(await within(form).findByRole('group', { name: 'ยังไม่แน่ใจว่าบันทึกแล้ว' })).toBeVisible();
    act(() => onlineManager.setOnline(true));
    expect(calls.filter(({ method }) => method === 'POST')).toHaveLength(1);
  });

  it('is offered as soon as a device the criteria accept is recorded on the same page', async () => {
    let added = false;
    serve(
      () =>
        added
          ? ELIGIBLE
          : {
              ...ELIGIBLE,
              eligibility: { state: 'not_eligible' },
              enrolling: { open: false, because: 'not_eligible' },
            },
      () => {
        added = true;
        return Response.json({}, { status: 201 });
      },
    );
    renderPage();

    await readSection();
    expect(screen.queryByRole('button', { name: START })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'เพิ่มอุปกรณ์' }));
    const form = screen.getByRole('form', { name: 'เพิ่มอุปกรณ์' });
    await userEvent.click(within(form).getByRole('radio', { name: 'ถังออกซิเจน' }));
    await userEvent.click(within(form).getByRole('button', { name: 'บันทึกอุปกรณ์' }));

    expect(await screen.findByRole('button', { name: START })).toBeVisible();
  });
});

describe('ending it (Spec #3 story 60)', () => {
  it('asks for a reason, names the enrolment shown, and says it has ended', async () => {
    let ended = false;
    const calls = serve(
      () => (ended ? ENDED : ENROLLED),
      () => {
        ended = true;
        return Response.json({ ended: true });
      },
    );
    renderPage();

    const form = await openEnd();
    const reason = within(form).getByLabelText('เหตุผลที่ยุติ');
    expect(reason).toHaveFocus();
    await userEvent.click(within(form).getByRole('button', { name: 'ยืนยันยุติการติดตาม' }));
    expect(reason).toHaveAccessibleDescription('ระบุเหตุผลที่ยุติ');
    expect(reason).toHaveFocus();
    expect(calls.some(({ method }) => method === 'POST')).toBe(false);

    await userEvent.type(reason, ' ไม่ต้องใช้ออกซิเจนแล้ว ');
    await userEvent.click(within(form).getByRole('button', { name: 'ยืนยันยุติการติดตาม' }));

    const notice = (await screen.findByText('ยุติการติดตามรายบุคคลแล้ว')).closest('[role="status"]');
    await waitFor(() => expect(notice).toHaveFocus());
    expect(calls.find(({ method }) => method === 'POST')).toMatchObject({
      path: `${MONITORING}/end`,
      body: { enrollment: 'enrollment-one', reason: 'ไม่ต้องใช้ออกซิเจนแล้ว' },
    });
    const said = textOf(await readSection());
    expect(said).toContain('ยุติการติดตามรายบุคคลแล้ว ถึงวันที่ 14 ธ.ค. 2569');
    expect(said).toContain('ไม่ได้อยู่ในการติดตามรายบุคคล');
    expect(said).toContain('ประวัติการติดตามรายบุคคล (1)');

    // Said once: it makes way for what is done next.
    await openStart();
    expect(screen.queryByText('ยุติการติดตามรายบุคคลแล้ว')).not.toBeInTheDocument();
  });

  it('never carries what was written over to an enrolment begun since', async () => {
    let overtaken = false;
    const later = {
      ...ENROLLMENT,
      handle: 'enrollment-two',
      started: { ...ENROLLMENT.started, enteredAt: '2026-12-16T02:00:00.000Z' },
    };
    serve(
      () =>
        overtaken ? { ...ENDED, ...ENROLLED, earlier: ENDED.earlier, enrollment: later } : ENROLLED,
      () => {
        overtaken = true;
        return refusal('ALREADY_ENDED', 409);
      },
    );
    renderPage();

    const form = await openEnd();
    await userEvent.type(within(form).getByLabelText('เหตุผลที่ยุติ'), 'หน้าเก่า');
    await userEvent.click(within(form).getByRole('button', { name: 'ยืนยันยุติการติดตาม' }));

    await waitFor(() => expect(form).not.toBeInTheDocument());
    expect(screen.getByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(
      'การติดตามครั้งนี้ยุติไปแล้ว',
    );
    expect(within(await readSection()).getByRole('button', { name: END })).toBeVisible();
  });

  it('sends nothing dated before the enrolment began', async () => {
    const calls = serve(() => ENROLLED);
    renderPage();
    const form = await openEnd();
    await userEvent.type(within(form).getByLabelText('เหตุผลที่ยุติ'), 'ทดสอบ');
    const year = within(form).getByLabelText('ปี (พ.ศ.)');
    await userEvent.clear(year);
    await userEvent.type(year, '2568');
    await userEvent.click(within(form).getByRole('button', { name: 'ยืนยันยุติการติดตาม' }));
    expect(textOf(form)).toContain('ต้องไม่ก่อน 10 ธ.ค. 2569 ซึ่งเป็นวันที่เริ่มติดตาม');
    expect(calls.some(({ method }) => method === 'POST')).toBe(false);
  });

  it('keeps what was written when nothing was saved', async () => {
    serve(
      () => ENROLLED,
      () => refusal('AUDIT_UNAVAILABLE', 503),
    );
    renderPage();

    const form = await openEnd();
    await userEvent.type(within(form).getByLabelText('เหตุผลที่ยุติ'), 'ย้ายออก (สมมติ)');
    await userEvent.click(within(form).getByRole('button', { name: 'ยืนยันยุติการติดตาม' }));
    expect(await within(form).findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(
      'ระบบบันทึกการตรวจสอบไม่พร้อม',
    );
    expect(within(form).getByLabelText('เหตุผลที่ยุติ')).toHaveValue('ย้ายออก (สมมติ)');
  });
});
