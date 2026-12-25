import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { NOTHING_ISSUED } from '@/test/monitoring-section';
import { HUB } from '@/test/person-hub';

/**
 * The follow-up history in a Person's PM2.5 section (#47; Spec #3 stories 49, 51, 52 and 61):
 * every follow-up with its referral and outcome, recording that outcome later, and putting a
 * mistake right with a reason. The API is faked at the fetch boundary, for presentation rules
 * only. Synthetic Data only (ADR-0018).
 */

const PERSON_PATH = '/api/modules/registry/people/handle-one';
const MONITORING = '/api/modules/pm25/people/handle-one/monitoring';
const OPTIONS = '/api/modules/pm25/follow-up-options';
const OUTCOMES = '/api/modules/pm25/referral-outcomes';
const CORRECTIONS = '/api/modules/pm25/follow-up-corrections';

const UNIT = {
  user: { userId: 'u-history', displayName: 'สมศรี ทดสอบ' },
  roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['registry', 'pm25'],
};

const RECORDED = { at: '2026-12-13T03:00:00.000Z', by: 'สมศรี ทดสอบ' };
const PERSON = {
  ...HUB,
  fullName: 'นางสมใจ ทดสอบ',
  sex: 'female',
  age: { years: 86, basis: 'year' },
  dateOfBirth: { precision: 'year', year: 1940 },
  recordedAge: null,
  responsibleUnit: { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.สมมติเอ' },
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

const OFFERED = {
  lists: { version: 'follow-up-lists-synthetic-1', synthetic: true },
  advice: [
    { code: 'stay_indoors', label: 'อยู่ในอาคาร ปิดประตูหน้าต่าง' },
    { code: 'wear_mask', label: 'สวมหน้ากากเมื่อออกนอกอาคาร' },
  ],
  measures: [{ code: 'masks', label: 'แจกหน้ากาก' }],
  referralOutcomes: [
    { code: 'attended', label: 'ได้รับบริการแล้ว' },
    { code: 'declined', label: 'ปฏิเสธการส่งต่อ' },
  ],
  destinations: [
    { serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.สมมติเอ' },
    { serviceUnitId: 'SU-SYN-H', name: 'รพ.สมมติ' },
  ],
  screening: null,
};

const SCREENING = {
  version: 'screening-synthetic-test',
  synthetic: true,
  items: [
    { code: 'item_a', label: 'ข้อสมมติหนึ่ง' },
    { code: 'item_b', label: 'ข้อสมมติสอง' },
  ],
};
const ANSWERED = {
  version: 'screening-synthetic-test',
  answers: [
    { item: 'item_a', answer: 'yes' },
    { item: 'item_b', answer: 'no' },
  ],
};

const stamp = (effectiveAt: string, by = 'สมหญิง ทดสอบ') => ({
  effectiveAt,
  enteredAt: effectiveAt,
  by,
  organization: { kind: 'unit', name: 'รพ.สต.สมมติเอ' },
});

const EPISODE = { episodeId: 'ep-1', name: 'ฝุ่นสมมติ ธันวาคม', open: true };

/** Reached by home visit, given advice and masks, and referred to the hospital, outcome to come. */
const REFERRED = {
  handle: 'record-referred',
  episode: EPISODE,
  channel: 'home_visit',
  result: 'reached',
  advice: ['stay_indoors', 'wear_mask'],
  measures: ['masks'],
  screening: null,
  referral: {
    destination: { kind: 'service_unit', serviceUnitId: 'SU-SYN-H', name: 'รพ.สมมติ' },
    outcome: null,
  },
  // 10:12 in Thailand.
  recorded: stamp('2026-12-16T03:12:00.000Z'),
  corrections: [],
};

/** Tried by phone the day before, and not reached; later corrected from a mistaken channel. */
const UNREACHED = {
  handle: 'record-unreached',
  episode: EPISODE,
  channel: 'phone',
  result: 'unreachable',
  advice: [],
  measures: [],
  screening: null,
  referral: null,
  recorded: stamp('2026-12-15T09:00:00.000Z'),
  corrections: [
    {
      reason: 'บันทึกช่องทางผิด (สมมติ)',
      recorded: stamp('2026-12-15T10:00:00.000Z', 'สมชาย ทดสอบ'),
      replaced: {
        channel: 'home_visit',
        result: 'reached',
        advice: ['wear_mask'],
        measures: ['masks'],
        screening: ANSWERED,
        referral: null,
        effectiveAt: '2026-12-15T09:00:00.000Z',
      },
    },
  ],
};

const monitoring = (followUps: unknown[]) => ({
  approvedCriteria: {
    enrollment: 'enrollment-synthetic-1',
    episode_rules: null,
    level_bands: null,
    warning_sign_screening: null,
    follow_up_guidance: null,
    hazard_risk_assessment: null,
  },
  criteria: {
    version: 'enrollment-synthetic-1',
    synthetic: true,
    statement: 'ใช้อุปกรณ์ทางการแพทย์ที่ต้องใช้ไฟฟ้า (สมมติ)',
  },
  eligibility: { state: 'not_eligible' },
  enrolling: { open: false, because: 'already_enrolled' },
  enrollment: {
    handle: 'enrollment-one',
    criteria: { version: 'enrollment-synthetic-1', synthetic: true },
    reason: { device: 'oxygen_cylinder', since: '2026-11-30T17:00:00.000Z', until: null },
    started: stamp('2026-12-09T17:00:00.000Z'),
  },
  followUps,
  equipment: NOTHING_ISSUED,
  earlier: [],
});

interface Call {
  path: string;
  body: Record<string, unknown>;
}

/** Fakes the API: the section as `read` gives it, and a recorded answer to anything posted. */
function serve(
  read: () => unknown,
  answer: (call: Call) => Response = () => created(),
  options: unknown = OFFERED,
) {
  const posted: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(new URL(String(input), 'https://caremap.test'), init);
    const path = new URL(request.url).pathname;
    if (path === '/api/me') return Response.json(UNIT);
    if (path === '/api/open-events') return Response.json({ entries: [], incomplete: false });
    if (path === PERSON_PATH) return Response.json({ person: PERSON });
    if (path === MONITORING) return Response.json(read());
    if (path === OPTIONS) return options instanceof Function ? options() : Response.json(options);
    if (request.method === 'POST') {
      const call = { path, body: (await request.json()) as Record<string, unknown> };
      posted.push(call);
      return answer(call);
    }
    return refusal('NOT_FOUND', 404);
  });
  return posted;
}

const created = (body: unknown = { recorded: true }) => Response.json(body, { status: 201 });
const refusal = (code: string, status: number) =>
  Response.json({ error: { code, message: 'x' } }, { status });

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/person#handle-one']}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const history = () => screen.findByRole('list', { name: 'บันทึกการติดตาม' });
const entries = async () => within(await history()).getAllByRole('listitem');
/** What an element says, its spaces (no-break ones too) read as one. */
const textOf = (element: HTMLElement) => element.textContent?.replace(/\s+/g, ' ').trim();

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the follow-up history (Spec #3 stories 51 and 61)', () => {
  it('shows every follow-up, the latest first, with what was done in words and its dated stamp', async () => {
    serve(() => monitoring([REFERRED, UNREACHED]));
    renderPage();

    const [referred, unreached] = await entries();
    await within(referred!).findByText(/^คำแนะนำ:/);
    const said = textOf(referred!);
    expect(said).toContain('ฝุ่นสมมติ ธันวาคม');
    expect(said).toContain('เยี่ยมบ้าน ติดต่อได้');
    expect(said).toContain('16 ธ.ค. 2569 10:12');
    expect(said).toContain('รพ.สต.สมมติเอ');
    expect(said).toContain('สมหญิง ทดสอบ');
    expect(said).toContain('คำแนะนำ: อยู่ในอาคาร ปิดประตูหน้าต่าง, สวมหน้ากากเมื่อออกนอกอาคาร');
    expect(said).toContain('สิ่งที่มอบให้: แจกหน้ากาก');
    expect(said).toContain('ส่งต่อ: รพ.สมมติ');
    // Waiting for something, so dashed (DESIGN.md, The Dashed Means Pending Rule).
    expect(within(referred!).getByText('รอผลการส่งต่อ')).toHaveClass('border-dashed');
    expect(textOf(unreached!)).toContain('โทรศัพท์ ติดต่อไม่ได้');
  });

  it('says there is none yet while someone enrolled has no follow-up', async () => {
    serve(() => monitoring([]));
    renderPage();

    const region = await screen.findByRole('region', { name: 'ฝุ่น PM2.5' });
    expect(await within(region).findByText('ยังไม่มีบันทึกการติดตาม')).toBeVisible();
  });

  it('keeps each correction, with its reason and what it replaced', async () => {
    serve(() => monitoring([UNREACHED]), undefined, { ...OFFERED, screening: SCREENING });
    const user = userEvent.setup();
    renderPage();

    const [entry] = await entries();
    await within(entry!).findByText(/^คำแนะนำ:|ติดต่อไม่ได้/);
    await user.click(within(entry!).getByText('แก้ไขแล้ว 1 ครั้ง'));
    await within(entry!).findByText(/ค่าเดิม: .*สวมหน้ากาก/);
    const said = textOf(entry!);
    expect(said).toContain('เหตุผล: บันทึกช่องทางผิด (สมมติ)');
    expect(said).toContain('สมชาย ทดสอบ');
    // Everything it replaced, so a choice taken away is seen to have been made.
    expect(said).toContain(
      'ค่าเดิม: เยี่ยมบ้าน ติดต่อได้ · คำแนะนำ: สวมหน้ากากเมื่อออกนอกอาคาร · สิ่งที่มอบให้: แจกหน้ากาก' +
        ' · คัดกรองสัญญาณเตือน: ข้อสมมติหนึ่ง ใช่, ข้อสมมติสอง ไม่ใช่',
    );
  });

  it('shows an outcome once recorded, and says so when it came after the episode closed', async () => {
    const settled = {
      ...REFERRED,
      episode: { ...EPISODE, open: false },
      referral: {
        ...REFERRED.referral,
        outcome: {
          outcome: 'attended',
          afterClose: true,
          recorded: stamp('2026-12-20T02:00:00.000Z', 'สมชาย ทดสอบ'),
        },
      },
    };
    serve(() => monitoring([settled]));
    renderPage();

    const [entry] = await entries();
    await within(entry!).findByText(/ได้รับบริการแล้ว/);
    const said = textOf(entry!);
    expect(said).toContain('ผล: ได้รับบริการแล้ว');
    expect(said).toContain('บันทึกหลังปิดเหตุการณ์');
    expect(within(entry!).queryByText('รอผลการส่งต่อ')).toBeNull();
    expect(within(entry!).queryByRole('button', { name: /บันทึกผลการส่งต่อ/ })).toBeNull();
    // Corrected once the episode closed is #51's.
    expect(within(entry!).queryByRole('button', { name: /แก้ไข/ })).toBeNull();
  });
});

describe("recording a referral's outcome later (Spec #3 story 49)", () => {
  it('records the outcome chosen from the list, and the history says it is saved', async () => {
    let recorded = false;
    const posted = serve(
      () =>
        monitoring([
          recorded
            ? {
                ...REFERRED,
                referral: {
                  ...REFERRED.referral,
                  outcome: {
                    outcome: 'attended',
                    afterClose: false,
                    recorded: stamp('2026-12-17T03:00:00.000Z'),
                  },
                },
              }
            : REFERRED,
        ]),
      () => {
        recorded = true;
        return created();
      },
    );
    const user = userEvent.setup();
    renderPage();

    const [entry] = await entries();
    await user.click(within(entry!).getByRole('button', { name: 'บันทึกผลการส่งต่อ…' }));
    const sheet = await screen.findByRole('dialog', { name: 'บันทึกผลการส่งต่อ' });
    expect(textOf(sheet)).toContain('ส่งต่อไป รพ.สมมติ');
    await user.click(await within(sheet).findByRole('radio', { name: 'ได้รับบริการแล้ว' }));
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(posted).toEqual([
      { path: OUTCOMES, body: { referral: 'record-referred', outcome: 'attended' } },
    ]);
    expect(
      await screen.findByText(/^บันทึกผลการส่งต่อแล้ว: ได้รับบริการแล้ว เมื่อ .*\d\d:\d\d\s?น\.$/),
    ).toBeVisible();
    await waitFor(async () => expect(textOf((await entries())[0]!)).toContain('ผล: ได้รับบริการแล้ว'));
  });

  it('asks for an outcome before saving', async () => {
    const posted = serve(() => monitoring([REFERRED]));
    const user = userEvent.setup();
    renderPage();

    const [entry] = await entries();
    await user.click(within(entry!).getByRole('button', { name: 'บันทึกผลการส่งต่อ…' }));
    const sheet = await screen.findByRole('dialog', { name: 'บันทึกผลการส่งต่อ' });
    await within(sheet).findByRole('radio', { name: 'ได้รับบริการแล้ว' });
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));

    expect(within(sheet).getByRole('group', { name: 'ผลการส่งต่อ' })).toHaveAccessibleDescription(
      'ยังไม่ได้เลือก',
    );
    expect(posted).toEqual([]);
  });
});

describe('correcting a follow-up (Spec #3 story 52)', () => {
  it('starts from what stands, needs a reason, and keeps the original', async () => {
    const posted = serve(() => monitoring([UNREACHED]));
    const user = userEvent.setup();
    renderPage();

    const [entry] = await entries();
    await user.click(within(entry!).getByRole('button', { name: 'แก้ไข…' }));
    const sheet = await screen.findByRole('dialog', { name: 'แก้ไขบันทึกการติดตาม' });
    expect(within(sheet).getByRole('radio', { name: 'โทรศัพท์' })).toBeChecked();
    expect(within(sheet).getByRole('radio', { name: 'ติดต่อไม่ได้' })).toBeChecked();
    expect(within(sheet).getByText('บันทึกเดิมจะถูกเก็บไว้ในประวัติ')).toBeVisible();
    await user.click(within(sheet).getByRole('radio', { name: 'เยี่ยมบ้าน' }));
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));
    const reason = within(sheet).getByRole('textbox', { name: 'เหตุผลที่แก้ไข' });
    expect(reason).toHaveAccessibleDescription(/ยังไม่ได้กรอก/);
    expect(posted).toEqual([]);
    await user.type(reason, 'ไปเยี่ยมบ้านจริง (สมมติ)');
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(posted).toEqual([
      {
        path: CORRECTIONS,
        body: {
          correction: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
          record: 'record-unreached',
          reason: 'ไปเยี่ยมบ้านจริง (สมมติ)',
          channel: 'home_visit',
          result: 'unreachable',
        },
      },
    ]);
    // 16:00 in Thailand, the time it took effect, which the correction left as it was.
    expect(
      await screen.findByText(/^แก้ไขบันทึกการติดตามแล้ว: เยี่ยมบ้าน ติดต่อไม่ได้ เมื่อ .*16:00\s?น\.$/),
    ).toBeVisible();
  });

  it('keeps the destination of a referral whose outcome is recorded', async () => {
    const settled = {
      ...REFERRED,
      referral: {
        ...REFERRED.referral,
        outcome: {
          outcome: 'attended',
          afterClose: false,
          recorded: stamp('2026-12-17T03:00:00.000Z'),
        },
      },
    };
    const posted = serve(() => monitoring([settled]));
    const user = userEvent.setup();
    renderPage();

    const [entry] = await entries();
    await user.click(within(entry!).getByRole('button', { name: 'แก้ไข…' }));
    const sheet = await screen.findByRole('dialog', { name: 'แก้ไขบันทึกการติดตาม' });
    expect(
      await within(sheet).findByText('ส่งต่อ: รพ.สมมติ — บันทึกผลแล้ว จึงเปลี่ยนหรือเอาออกไม่ได้'),
    ).toBeVisible();
    expect(within(sheet).queryByRole('radio', { name: 'ไม่ส่งต่อ' })).toBeNull();
    await user.click(within(sheet).getByRole('checkbox', { name: 'แจกหน้ากาก' }));
    await user.type(within(sheet).getByRole('textbox', { name: 'เหตุผลที่แก้ไข' }), 'ไม่ได้แจก');
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]?.body).toMatchObject({
      measures: [],
      referral: { kind: 'service_unit', serviceUnitId: 'SU-SYN-H' },
    });
  });

  it('says why a correction was refused, and keeps what was entered', async () => {
    serve(
      () => monitoring([UNREACHED]),
      () => refusal('ALREADY_CORRECTED', 409),
    );
    const user = userEvent.setup();
    renderPage();

    const [entry] = await entries();
    await user.click(within(entry!).getByRole('button', { name: 'แก้ไข…' }));
    const sheet = await screen.findByRole('dialog', { name: 'แก้ไขบันทึกการติดตาม' });
    await user.type(within(sheet).getByRole('textbox', { name: 'เหตุผลที่แก้ไข' }), 'ซ้ำ');
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));

    const failure = await within(sheet).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(failure).toHaveTextContent('บันทึกนี้ถูกแก้ไขไปแล้ว');
    expect(within(sheet).getByRole('textbox', { name: 'เหตุผลที่แก้ไข' })).toHaveValue('ซ้ำ');
  });
});

describe('an outcome where no lists are in force', () => {
  it('says why it cannot be recorded, and sends nothing', async () => {
    const posted = serve(
      () => monitoring([REFERRED]),
      () => created(),
      { ...OFFERED, lists: null, advice: [], measures: [], referralOutcomes: [] },
    );
    const user = userEvent.setup();
    renderPage();

    const [entry] = await entries();
    await user.click(within(entry!).getByRole('button', { name: 'บันทึกผลการส่งต่อ…' }));
    const sheet = await screen.findByRole('dialog', { name: 'บันทึกผลการส่งต่อ' });
    expect(
      await within(sheet).findByText('ยังไม่มีรายการผลการส่งต่อที่อนุมัติ จึงยังบันทึกผลไม่ได้'),
    ).toBeVisible();
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));

    const message = await within(sheet).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    await waitFor(() => expect(message).toHaveFocus());
    expect(posted).toEqual([]);
  });
});

describe('a correction never loses what it was not shown', () => {
  /** Reached, with screening answered, and nothing referred. */
  const SCREENED = {
    ...REFERRED,
    handle: 'record-screened',
    screening: ANSWERED,
    referral: null,
  };

  it('keeps the screening answers when the lists could not be loaded', async () => {
    const posted = serve(
      () => monitoring([SCREENED]),
      () => created(),
      () => refusal('INTERNAL', 500),
    );
    const user = userEvent.setup();
    renderPage();

    const [entry] = await entries();
    await user.click(within(entry!).getByRole('button', { name: 'แก้ไข…' }));
    const sheet = await screen.findByRole('dialog', { name: 'แก้ไขบันทึกการติดตาม' });
    await user.click(within(sheet).getByRole('radio', { name: 'โทรศัพท์' }));
    await user.type(within(sheet).getByRole('textbox', { name: 'เหตุผลที่แก้ไข' }), 'โทรจริง');
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));

    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]?.body).toMatchObject({
      channel: 'phone',
      result: 'reached',
      advice: ['stay_indoors', 'wear_mask'],
      measures: ['masks'],
      screening: ANSWERED,
    });
  });

  it('does not let a referral whose outcome is recorded go with a change to unreachable', async () => {
    const settled = {
      ...REFERRED,
      referral: {
        ...REFERRED.referral,
        outcome: {
          outcome: 'attended',
          afterClose: false,
          recorded: stamp('2026-12-17T03:00:00.000Z'),
        },
      },
    };
    const posted = serve(() => monitoring([settled]));
    const user = userEvent.setup();
    renderPage();

    const [entry] = await entries();
    await user.click(within(entry!).getByRole('button', { name: 'แก้ไข…' }));
    const sheet = await screen.findByRole('dialog', { name: 'แก้ไขบันทึกการติดตาม' });
    await user.click(within(sheet).getByRole('radio', { name: 'ติดต่อไม่ได้' }));
    await user.type(within(sheet).getByRole('textbox', { name: 'เหตุผลที่แก้ไข' }), 'ติดต่อไม่ได้จริง');
    await user.click(within(sheet).getByRole('button', { name: 'บันทึก' }));

    const result = within(sheet).getByRole('group', { name: 'ผล' });
    expect(result).toHaveAccessibleDescription('ส่งต่อไป รพ.สมมติ และบันทึกผลแล้ว จึงต้องเป็นติดต่อได้');
    expect(posted).toEqual([]);
  });
});
