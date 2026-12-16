import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { HUB } from '@/test/person-hub';

/** Recording and correcting a death (#21), with the API faked at the fetch boundary. Synthetic Data only. */

const UNIT_STAFF = {
  user: { userId: 'u-unit', displayName: 'สมศรี ทดสอบ' },
  roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
  permissionSets: [],
  syntheticDataLabel: true,
  activatedModules: ['registry'],
};
const OFFICE = {
  ...UNIT_STAFF,
  user: { userId: 'u-office', displayName: 'สมชาย ทดสอบ' },
  roles: [{ role: 'district_health_office_staff' }],
};
const RECORDED = { at: '2026-12-16T03:00:00.000Z', by: 'สมศรี ทดสอบ' };
const UNIT_ONE = { serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง' };
const UNIT_TWO = { serviceUnitId: 'SU-SYN-02', name: 'สสช.ทดสอบสอง' };
const ADDRESS = {
  houseNumber: '21',
  village: { code: '99010101', villageNumber: 1, name: 'บ้านทดสอบเหนือ' },
  subdistrict: { code: '990101', name: 'สมมติหนึ่ง' },
  location: { state: 'none', accuracyMeters: null },
};

const ALIVE = {
  ...HUB,
  fullName: 'นางสมมติ ทดสอบ',
  sex: 'female',
  age: { years: 80, basis: 'year' },
  dateOfBirth: { precision: 'year', year: 1946 },
  recordedAge: null,
  responsibleUnit: { kind: 'unit', ...UNIT_ONE },
  registrationStatus: 'active',
  vitalStatus: 'alive',
  adl: { state: 'not_assessed' },
  memberships: { current: [], earlier: [] },
  adlHistory: [],
  dwelling: {
    ...ADDRESS,
    handle: 'dwelling-one',
    residenceFrom: '2026-12-01',
    dataQualityReviews: [],
  },
  nationalId: { answer: 'reason', reason: 'no_card' },
  recorded: {
    identity: RECORDED,
    nationalId: RECORDED,
    dwelling: RECORDED,
    residence: RECORDED,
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

const REPORTED = {
  ...ALIVE,
  vitalStatus: 'unknown',
  vitalStatusRecord: {
    operation: 'death_report',
    effectiveOn: '2026-12-16',
    source: 'family_or_health_volunteer',
    reason: null,
    recorded: RECORDED,
  },
};

const CONSEQUENCES = {
  memberships: ['bed_bound'],
  residence: ADDRESS,
  responsibleUnit: { kind: 'unit', ...UNIT_ONE },
  supportingUnits: [UNIT_TWO],
  endsYourAccess: true,
};

const PERSON_PATH = '/api/modules/registry/people/handle-one';

interface Call {
  method: string;
  path: string;
  body: unknown;
}
type Handler = (call: Call) => Response | undefined;

const refusal = (code: string, status = 409) =>
  Response.json({ error: { code, message: 'x' } }, { status });

/** Fakes the API: whatever `handler` answers first, then the person, their consequences and an empty list. */
function serve(me: unknown, person: () => unknown, handler: Handler = () => undefined) {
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
    if (call.path === PERSON_PATH) return Response.json({ person: person() });
    if (call.path === `${PERSON_PATH}/death-consequences`) {
      return Response.json({ consequences: CONSEQUENCES, seen: 'seen-one' });
    }
    if (call.path === '/api/modules/registry/people') {
      return Response.json({ people: [], page: 1, pageSize: 50, hasMore: false });
    }
    return refusal('NOT_FOUND', 404);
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

const saves = (calls: readonly Call[]) => calls.filter(({ method }) => method === 'POST');
const choose = async (name: string | RegExp) =>
  userEvent.click(await screen.findByRole('radio', { name }));
const press = async (name: string | RegExp) =>
  userEvent.click(await screen.findByRole('button', { name }));

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-16T03:00:00.000Z'), toFake: ['Date'] });
});
afterEach(() => {
  focusManager.setFocused(undefined);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('where a death is recorded from', () => {
  it('is one link beside the Vital Status', async () => {
    serve(UNIT_STAFF, () => ALIVE);
    renderAt('/person#handle-one');

    expect(await screen.findByRole('link', { name: 'บันทึกการเสียชีวิต…' })).toHaveAttribute(
      'href',
      '/person/death#handle-one',
    );
    expect(screen.queryByRole('link', { name: /ข่าวนี้ไม่จริง/ })).toBeNull();
  });

  it('says after an unconfirmed report where the word came from and who recorded it', async () => {
    serve(UNIT_STAFF, () => REPORTED);
    renderAt('/person#handle-one');

    expect(await screen.findByText('ไม่ทราบสถานะการมีชีวิต')).toBeVisible();
    expect(screen.getByText('มีข่าวว่าเสียชีวิต จากครอบครัวหรือ อสม.')).toBeVisible();
    expect(screen.getByText('บันทึก 16 ธ.ค. 2569 โดย สมศรี ทดสอบ')).toBeVisible();
    expect(screen.getByRole('link', { name: 'ยืนยันการเสียชีวิต…' })).toHaveAttribute(
      'href',
      '/person/death#handle-one',
    );
    // Only the office may say it was not so.
    expect(screen.queryByRole('link', { name: 'ข่าวนี้ไม่จริง…' })).toBeNull();
  });

  it('lets the office say the report was not true', async () => {
    serve(OFFICE, () => ({ ...REPORTED, canCorrectDeath: true }));
    renderAt('/person#handle-one');

    expect(await screen.findByRole('link', { name: 'ข่าวนี้ไม่จริง…' })).toHaveAttribute(
      'href',
      '/person/death-correction#handle-one',
    );
  });
});

describe('recording a death (#1 stories 112, 113)', () => {
  it('sends an unconfirmed report with its source alone, and asks nothing about what would end', async () => {
    let person: unknown = ALIVE;
    const calls = serve(
      UNIT_STAFF,
      () => person,
      (call) => {
        if (!call.path.endsWith('/death-report')) return undefined;
        person = REPORTED;
        return Response.json({ reported: true }, { status: 201 });
      },
    );
    renderAt('/person/death#handle-one');

    await choose(/^เป็นข่าว ยังไม่ยืนยัน/);
    expect(screen.queryByRole('group', { name: 'วันที่เสียชีวิต' })).toBeNull();
    await choose('ครอบครัวหรือ อสม.');
    await press('บันทึกข่าว');

    expect(await screen.findByText('บันทึกข่าวแล้ว')).toBeVisible();
    expect(screen.getByText('ไม่ทราบสถานะการมีชีวิต')).toBeVisible();
    expect(saves(calls)).toEqual([
      {
        method: 'POST',
        path: `${PERSON_PATH}/death-report`,
        body: { source: 'family_or_health_volunteer' },
      },
    ]);
    expect(calls.map(({ path }) => path)).not.toContain(`${PERSON_PATH}/death-consequences`);
  });

  it('shows everything a confirmed death will end before it can be confirmed', async () => {
    serve(UNIT_STAFF, () => ALIVE);
    renderAt('/person/death#handle-one');

    await choose(/^ยืนยันแล้ว/);

    const ends = within(await screen.findByRole('region', { name: 'เมื่อยืนยันแล้ว สิ่งเหล่านี้จะสิ้นสุด' }));
    for (const said of [
      'ติดเตียง',
      '21 บ้านทดสอบเหนือ ม.1 ต.สมมติหนึ่ง',
      'รพ.สต.ทดสอบหนึ่ง',
      'สสช.ทดสอบสอง',
      'การติดตามในโมดูลอื่น',
    ]) {
      expect(ends.getByText(said)).toBeVisible();
    }
    expect(ends.getByText(/หน่วยของคุณจะเปิดหน้าบุคคลนี้ไม่ได้/)).toBeVisible();
  });

  it('offers no way to confirm while what would end cannot be shown', async () => {
    serve(
      UNIT_STAFF,
      () => ALIVE,
      (call) => (call.path.endsWith('/death-consequences') ? refusal('X', 500) : undefined),
    );
    renderAt('/person/death#handle-one');

    await choose(/^ยืนยันแล้ว/);

    expect(await screen.findByText('โหลดรายการที่จะสิ้นสุดไม่สำเร็จ')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'ยืนยันการเสียชีวิต' })).toBeNull();
  });

  it('confirms with the day, the source and what was shown, then returns the unit to its list', async () => {
    const calls = serve(
      UNIT_STAFF,
      () => ALIVE,
      (call) =>
        call.path.endsWith('/death')
          ? Response.json({ confirmed: true }, { status: 201 })
          : undefined,
    );
    renderAt('/person/death#handle-one');

    await choose(/^ยืนยันแล้ว/);
    const day = await screen.findByRole('textbox', { name: 'วัน' });
    await userEvent.clear(day);
    await userEvent.type(day, '15');
    await choose('ทะเบียนราษฎร');
    await press('ยืนยันการเสียชีวิต');

    expect(await screen.findByRole('heading', { name: 'คนในความดูแล' })).toBeVisible();
    expect(await screen.findByText('ยืนยันการเสียชีวิตแล้ว')).toBeVisible();
    expect(saves(calls)).toEqual([
      {
        method: 'POST',
        path: `${PERSON_PATH}/death`,
        body: { diedOn: '2026-12-15', source: 'civil_registration', seen: 'seen-one' },
      },
    ]);
  });

  it('sends nothing without a source, or for a day after today, and says what to correct', async () => {
    const calls = serve(UNIT_STAFF, () => ALIVE);
    renderAt('/person/death#handle-one');

    await choose(/^ยืนยันแล้ว/);
    const day = await screen.findByRole('textbox', { name: 'วัน' });
    await userEvent.clear(day);
    await userEvent.type(day, '17');
    await press('ยืนยันการเสียชีวิต');

    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('วันที่เสียชีวิต: ต้องไม่เลยวันนี้');
    expect(summary).toHaveTextContent('ทราบจากแหล่งใด: ยังไม่ได้เลือก');
    expect(saves(calls)).toEqual([]);
  });

  it('shows the new consequences when they changed meanwhile, and confirms for those', async () => {
    let asked = 0;
    const calls = serve(
      UNIT_STAFF,
      () => ALIVE,
      (call) => {
        if (call.path.endsWith('/death-consequences')) {
          asked += 1;
          return Response.json(
            asked === 1
              ? { consequences: CONSEQUENCES, seen: 'seen-one' }
              : { consequences: { ...CONSEQUENCES, supportingUnits: [] }, seen: 'seen-two' },
          );
        }
        if (!call.path.endsWith('/death')) return undefined;
        return (call.body as { seen: string }).seen === 'seen-one'
          ? refusal('CONSEQUENCES_CHANGED')
          : Response.json({ confirmed: true }, { status: 201 });
      },
    );
    renderAt('/person/death#handle-one');

    await choose(/^ยืนยันแล้ว/);
    await choose('สถานพยาบาล');
    expect(await screen.findByText('สสช.ทดสอบสอง')).toBeVisible();
    await press('ยืนยันการเสียชีวิต');

    expect(await screen.findByText(/รายการที่จะสิ้นสุดเปลี่ยนไปหลังจากเปิดหน้านี้/)).toBeVisible();
    await waitFor(() => expect(screen.queryByText('สสช.ทดสอบสอง')).toBeNull());
    await press('ยืนยันการเสียชีวิต');
    expect(await screen.findByText('ยืนยันการเสียชีวิตแล้ว')).toBeVisible();
    expect(saves(calls).map(({ body }) => (body as { seen: string }).seen)).toEqual([
      'seen-one',
      'seen-two',
    ]);
  });

  it('asks only to confirm once a report is already recorded', async () => {
    serve(UNIT_STAFF, () => REPORTED);
    renderAt('/person/death#handle-one');

    expect(await screen.findByRole('region', { name: 'เมื่อยืนยันแล้ว สิ่งเหล่านี้จะสิ้นสุด' })).toBeVisible();
    expect(screen.queryByRole('radio', { name: /^เป็นข่าว/ })).toBeNull();
  });
});

const ENDED = { at: '2026-12-16T03:02:00.000Z', by: 'สมศรี ทดสอบ' };
const DECEASED = {
  ...ALIVE,
  vitalStatus: 'deceased',
  responsibleUnit: { kind: 'unassigned' },
  dwelling: null,
  residenceHistory: {
    earlier: [{ address: ADDRESS, from: '2026-12-01', to: '2026-12-15', recorded: ENDED }],
    corrections: [],
  },
  sections: {
    ...HUB.sections,
    residence: {
      parts: [
        { part: 'address', state: 'not_recorded' },
        { part: 'dwelling_location', state: 'not_recorded' },
      ],
      confirmed: ENDED,
    },
  },
  contactNumbers: [
    { handle: 'number-one', number: '020000001', from: '2026-12-01', recorded: RECORDED },
  ],
  canRequestTransfer: false,
  vitalStatusRecord: {
    operation: 'death_confirmation',
    effectiveOn: '2026-12-15',
    source: 'civil_registration',
    reason: null,
    recorded: RECORDED,
  },
  canCorrectDeath: true,
  endingEnrollments: [
    { moduleId: 'flood', moduleName: 'น้ำท่วม', state: 'waiting', settledAt: null },
    {
      moduleId: 'example',
      moduleName: 'โมดูลตัวอย่าง',
      state: 'confirmed',
      settledAt: '2026-12-16T03:02:00.000Z',
    },
    { moduleId: 'pm25', moduleName: 'ฝุ่น PM2.5', state: 'failed', settledAt: null },
  ],
};

describe('an ADL Assessment of a Deceased Person', () => {
  it('can still be marked recorded in error, without offering a new one', async () => {
    const entry = {
      handle: 'assessment-one',
      totalScore: 3,
      criteriaVersion: 'adl-provisional-1',
      provisional: true,
      level: 'bed_bound',
      carriedOutOn: '2026-12-10',
      dataSource: 'registration',
      assessor: 'สมศรี ทดสอบ',
      recorded: RECORDED,
      current: true,
      inError: null,
      canMarkInError: true,
    };
    serve(
      OFFICE,
      () => ({ ...DECEASED, adlHistory: [entry] }),
      (call) =>
        call.path.endsWith('/error') ? Response.json({ marked: true }, { status: 200 }) : undefined,
    );
    renderAt('/person#handle-one');

    await userEvent.click(await screen.findByText('ประวัติการประเมิน ADL (1)'));
    await press(/^บันทึกว่าผิดพลาด/);
    await userEvent.type(await screen.findByRole('textbox'), 'กรอกผิดคน');
    await press(/ยืนยัน|บันทึก/);

    expect(await screen.findByText('บันทึกว่าการประเมินผิดพลาดแล้ว')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'บันทึกการประเมิน ADL ใหม่' })).toBeNull();
  });
});

describe('the page of a Deceased Person, for the office (#1 story 50)', () => {
  it('says when they died, from what source, and where each Module stands', async () => {
    serve(OFFICE, () => DECEASED);
    renderAt('/person#handle-one');

    const ending = within(await screen.findByRole('region', { name: 'การปิดการติดตามในโมดูลอื่น' }));
    const rows = ending
      .getAllByRole('listitem')
      .map((row) => row.textContent?.replace(/\s+/g, ' '));
    expect(rows).toEqual([
      'น้ำท่วม รอยืนยัน',
      'โมดูลตัวอย่าง ปิดแล้ว 16 ธ.ค. 2569 10:02 น.',
      'ฝุ่น PM2.5 ยังปิดไม่สำเร็จ',
    ]);
    expect(screen.getByText(/15 ธ\.ค\. 2569/, { selector: 'p' })).toHaveTextContent(
      'สถานะการมีชีวิต: เสียชีวิต 15 ธ.ค. 2569',
    );
    expect(screen.getByText('จากทะเบียนราษฎร')).toBeVisible();
    expect(screen.getByRole('link', { name: 'บันทึกผิด แก้ไข…' })).toHaveAttribute(
      'href',
      '/person/death-correction#handle-one',
    );
  });

  it('offers nothing more to record, and calls nothing the death ended missing', async () => {
    serve(OFFICE, () => DECEASED);
    renderAt('/person#handle-one');

    const residence = within(await screen.findByRole('region', { name: 'ที่อยู่อาศัย' }));
    expect(residence.getByText('ไม่มีที่อยู่ปัจจุบัน สิ้นสุดเมื่อเสียชีวิต')).toBeVisible();
    expect(residence.queryByText(/ยังไม่บันทึก/)).toBeNull();
    expect(residence.getByText('ประวัติที่อยู่อาศัย (1)')).toBeVisible();
    expect(screen.queryByText('ยังไม่มีหน่วยรับผิดชอบ')).toBeNull();
    for (const name of [/เพิ่ม/, /เลิกใช้/, /บันทึกว่า/, /บันทึกการประเมิน/, /ย้ายที่พัก/]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
      expect(screen.queryByRole('link', { name })).toBeNull();
    }
  });

  it('says the Modules are still to be told, just after the death is confirmed', async () => {
    serve(OFFICE, () => ({ ...DECEASED, endingEnrollments: [] }));
    renderAt('/person#handle-one');

    expect(
      within(await screen.findByRole('region', { name: 'การปิดการติดตามในโมดูลอื่น' })).getByText(
        /กำลังแจ้งโมดูลอื่น/,
      ),
    ).toBeVisible();
  });
});

const CHECKLIST = [
  { kind: 'membership', vulnerabilityGroup: 'bed_bound', state: 'to_confirm' },
  { kind: 'residence', address: ADDRESS, state: 'to_confirm' },
  { kind: 'responsible_unit', unit: UNIT_ONE, state: 'to_confirm' },
  { kind: 'supporting_unit', unit: UNIT_TWO, state: 'settled' },
];
const CORRECTED = {
  ...DECEASED,
  vitalStatus: 'alive',
  endingEnrollments: [],
  vitalStatusRecord: {
    operation: 'death_correction',
    effectiveOn: '2026-12-15',
    source: 'district_health_office',
    reason: 'บันทึกผิดคน',
    recorded: RECORDED,
  },
  deathCorrection: { checklist: CHECKLIST },
};

describe('correcting a mistaken record of death (#1 story 114)', () => {
  it('says what comes back and what does not, needs a reason, then shows the checklist', async () => {
    let person: unknown = DECEASED;
    const calls = serve(
      OFFICE,
      () => person,
      (call) => {
        if (!call.path.endsWith('/death-correction')) return undefined;
        person = CORRECTED;
        return Response.json({ corrected: true, checklist: CHECKLIST }, { status: 201 });
      },
    );
    renderAt('/person/death-correction#handle-one');

    expect(await screen.findByText('บันทึกไว้ว่าเสียชีวิต 15 ธ.ค. 2569 จากทะเบียนราษฎร')).toBeVisible();
    expect(screen.getByText(/การติดตามที่ปิดไปแล้วจะไม่เปิดใหม่/)).toBeVisible();
    await press('บันทึกการแก้ไข');
    expect(await screen.findByText('ระบุเหตุผลที่แก้ไข')).toBeVisible();
    expect(saves(calls)).toEqual([]);

    await userEvent.type(screen.getByRole('textbox', { name: 'เหตุผล' }), 'บันทึกผิดคน');
    await press('บันทึกการแก้ไข');

    expect(await screen.findByText('แก้ไขแล้ว สถานะการมีชีวิตเป็น “มีชีวิต”')).toBeVisible();
    expect(screen.getByRole('region', { name: 'ข้อมูลที่สิ้นสุดเพราะบันทึกผิด' })).toBeVisible();
    expect(saves(calls)).toEqual([
      { method: 'POST', path: `${PERSON_PATH}/death-correction`, body: { reason: 'บันทึกผิดคน' } },
    ]);
  });

  it('for a report that was not true, says that nothing had ended', async () => {
    serve(OFFICE, () => ({ ...REPORTED, canCorrectDeath: true }));
    renderAt('/person/death-correction#handle-one');

    expect(await screen.findByText('มีข่าวว่าเสียชีวิต จากครอบครัวหรือ อสม.')).toBeVisible();
    expect(screen.getByText(/ไม่มีข้อมูลใดสิ้นสุดเพราะข่าวนี้/)).toBeVisible();
    expect(screen.queryByText(/การติดตามที่ปิดไปแล้ว/)).toBeNull();
  });

  it('is not offered to a reader who may not correct, nor where nothing is recorded', async () => {
    for (const person of [{ ...DECEASED, canCorrectDeath: false }, ALIVE]) {
      serve(OFFICE, () => person);
      const page = renderAt('/person/death-correction#handle-one');
      expect(await screen.findByRole('heading', { name: 'เปิดหน้านี้ไม่ได้' })).toBeVisible();
      page.unmount();
      vi.restoreAllMocks();
    }
  });
});

describe('restoring what a mistaken death ended, one item at a time (BEH-067)', () => {
  it('restores only the item pressed, and reads the page again', async () => {
    let person: unknown = CORRECTED;
    const calls = serve(
      OFFICE,
      () => person,
      (call) => {
        if (!call.path.endsWith('/death-correction/membership')) return undefined;
        person = {
          ...CORRECTED,
          deathCorrection: {
            checklist: CHECKLIST.map((item) =>
              item.kind === 'membership' ? { ...item, state: 'settled' } : item,
            ),
          },
        };
        return Response.json({ restored: true }, { status: 201 });
      },
    );
    renderAt('/person#handle-one');

    const list = within(await screen.findByRole('region', { name: 'ข้อมูลที่สิ้นสุดเพราะบันทึกผิด' }));
    expect(list.getAllByRole('button').map((button) => button.textContent)).toEqual([
      expect.stringContaining('คืนที่อยู่'),
      expect.stringContaining('คืนกลุ่ม'),
      expect.stringContaining('คืนหน่วย'),
    ]);
    expect(list.getByRole('button', { name: 'คืนหน่วย' })).toHaveAccessibleDescription(
      'หน่วยบริการหลักที่รับผิดชอบ รพ.สต.ทดสอบหนึ่ง',
    );
    expect(list.getAllByText('เรียบร้อยแล้ว')).toHaveLength(1);

    await userEvent.click(list.getByRole('button', { name: /^คืนกลุ่ม/ }));

    await waitFor(() => expect(list.getAllByText('เรียบร้อยแล้ว')).toHaveLength(2));
    expect(saves(calls)).toEqual([
      {
        method: 'POST',
        path: `${PERSON_PATH}/death-correction/membership`,
        body: { vulnerabilityGroup: 'bed_bound' },
      },
    ]);
  });

  it('comes before whatever else the page asks for, on a phone too', async () => {
    serve(OFFICE, () => ({ ...CORRECTED, toComplete: ['caregiver'] }));
    renderAt('/person#handle-one');

    const list = await screen.findByRole('region', { name: 'ข้อมูลที่สิ้นสุดเพราะบันทึกผิด' });
    const others = screen.getByRole('region', { name: 'ยังต้องเพิ่ม' });
    expect(list.compareDocumentPosition(others)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('says why an item was not restored', async () => {
    serve(
      OFFICE,
      () => CORRECTED,
      (call) =>
        call.path.endsWith('/death-correction/residence')
          ? refusal('NOTHING_TO_RESTORE')
          : undefined,
    );
    renderAt('/person#handle-one');

    await press(/^คืนที่อยู่/);

    expect(await screen.findByText(/รายการนี้เรียบร้อยไปแล้ว/)).toBeVisible();
  });

  it('lets a new address be recorded instead, and goes once every item is settled', async () => {
    serve(OFFICE, () => CORRECTED);
    const page = renderAt('/person#handle-one');
    expect(await screen.findByRole('link', { name: 'บันทึกที่อยู่ใหม่' })).toHaveAttribute(
      'href',
      '/person/relocation#handle-one',
    );
    page.unmount();
    vi.restoreAllMocks();

    serve(OFFICE, () => ({
      ...CORRECTED,
      deathCorrection: { checklist: CHECKLIST.map((item) => ({ ...item, state: 'settled' })) },
    }));
    renderAt('/person#handle-one');
    expect(await screen.findByRole('region', { name: 'ที่อยู่อาศัย' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'ข้อมูลที่สิ้นสุดเพราะบันทึกผิด' })).toBeNull();
  });
});

describe('when something else happens meanwhile', () => {
  it('never says a confirmation was not saved when its first try got no answer', async () => {
    let tries = 0;
    serve(
      UNIT_STAFF,
      () => ALIVE,
      (call) => {
        if (!call.path.endsWith('/death')) return undefined;
        tries += 1;
        // Saved, its answer lost; the Person is then no longer the unit's to open.
        if (tries === 1) throw new TypeError('network');
        return refusal('PERSON_NOT_FOUND', 404);
      },
    );
    renderAt('/person/death#handle-one');
    await choose(/^ยืนยันแล้ว/);
    await choose('ทะเบียนราษฎร');

    await press('ยืนยันการเสียชีวิต');
    expect(await screen.findByText('ยังไม่แน่ใจว่าบันทึกแล้ว')).toBeVisible();
    expect(screen.getByText(/ถ้าไม่มีชื่อคนนี้ในคนในความดูแลแล้ว แปลว่าบันทึกแล้ว/)).toBeVisible();

    await press('ยืนยันการเสียชีวิต');
    await waitFor(() => expect(tries).toBe(2));
    expect(await screen.findByText('ยังไม่แน่ใจว่าบันทึกแล้ว')).toBeVisible();
    expect(screen.queryByText('ยังไม่ได้บันทึก')).toBeNull();
  });

  it('keeps the question of whether it is confirmed when a colleague reports the death first', async () => {
    let person: unknown = ALIVE;
    const calls = serve(
      UNIT_STAFF,
      () => person,
      (call) => (call.path.endsWith('/death-report') ? refusal('ALREADY_REPORTED') : undefined),
    );
    renderAt('/person/death#handle-one');
    await choose(/^เป็นข่าว/);
    await choose('สถานพยาบาล');

    person = REPORTED;
    const reads = () => calls.filter(({ path }) => path === PERSON_PATH).length;
    const before = reads();
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
    await press('บันทึกข่าว');

    expect(await screen.findByText(/มีข่าวการเสียชีวิตของคนนี้บันทึกไว้แล้ว/)).toBeVisible();
    await choose(/^ยืนยันแล้ว/);
    expect(await screen.findByRole('button', { name: 'ยืนยันการเสียชีวิต' })).toBeVisible();
  });

  it('never shows the Person in the list that says they are gone, even if it cannot be read', async () => {
    let confirmed = false;
    const listed = {
      handle: 'handle-one',
      fullName: ALIVE.fullName,
      age: ALIVE.age,
      responsibleUnit: ALIVE.responsibleUnit,
      village: ADDRESS.village,
      location: 'none',
      dataQualityReviews: [],
    };
    serve(
      UNIT_STAFF,
      () => ALIVE,
      (call) => {
        if (call.path.endsWith('/death')) {
          confirmed = true;
          return Response.json({ confirmed: true }, { status: 201 });
        }
        if (call.path !== '/api/modules/registry/people') return undefined;
        return confirmed
          ? refusal('X', 500)
          : Response.json({ people: [listed], page: 1, pageSize: 50, hasMore: false });
      },
    );
    renderAt('/people');
    await userEvent.click(await screen.findByRole('link', { name: ALIVE.fullName }));
    await userEvent.click(await screen.findByRole('link', { name: 'บันทึกการเสียชีวิต…' }));
    await choose(/^ยืนยันแล้ว/);
    await choose('ทะเบียนราษฎร');
    await press('ยืนยันการเสียชีวิต');

    expect(await screen.findByText('ยืนยันการเสียชีวิตแล้ว')).toBeVisible();
    expect(screen.queryByRole('link', { name: ALIVE.fullName })).toBeNull();
    expect(await screen.findByText('โหลดรายชื่อไม่สำเร็จ')).toBeVisible();
    expect(screen.queryByRole('link', { name: ALIVE.fullName })).toBeNull();
  });
});

describe('an irreversible confirmation (DESIGN.md, Irreversible action)', () => {
  it('stands last, after the way out', async () => {
    serve(UNIT_STAFF, () => ALIVE);
    renderAt('/person/death#handle-one');
    await choose(/^ยืนยันแล้ว/);

    const confirm = await screen.findByRole('button', { name: 'ยืนยันการเสียชีวิต' });
    const cancel = screen.getByRole('link', { name: 'ยกเลิก' });
    expect(cancel.compareDocumentPosition(confirm)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});

describe('a Deceased Person reached another way', () => {
  it.each([
    ['/person/caregiver', 'เพิ่มผู้ดูแล'],
    ['/person/relocation', 'ย้ายที่พักอาศัย'],
    ['/person/adl-assessment', 'บันทึกการประเมิน ADL'],
  ])('is told nothing more is recorded at %s, with no form', async (path, title) => {
    serve(
      OFFICE,
      () => DECEASED,
      (call) =>
        call.path.endsWith('/registration-options')
          ? Response.json({ subdistricts: [], serviceUnits: [] })
          : undefined,
    );
    renderAt(`${path}#handle-one`);

    expect(await screen.findByRole('heading', { name: title })).toBeVisible();
    expect(await screen.findByText('คนนี้ยืนยันการเสียชีวิตแล้ว จึงบันทึกเพิ่มไม่ได้')).toBeVisible();
    expect(screen.queryByRole('button', { name: /บันทึก|ยืนยัน|เพิ่ม/ })).toBeNull();
  });

  it('never claims a unit ended for someone who had none, nor asks for what is missing in violet', async () => {
    serve(OFFICE, () => DECEASED);
    renderAt('/person#handle-one');

    const units = within(await screen.findByRole('region', { name: 'หน่วยรับผิดชอบ' }));
    expect(units.getByText('ไม่มีหน่วยรับผิดชอบ')).toBeVisible();
    expect(units.queryByText(/สิ้นสุดเมื่อเสียชีวิต/)).toBeNull();
    expect(screen.getByText('ผู้ดูแลยังไม่บันทึก')).not.toHaveClass('text-dq');
  });
});

describe('a new address instead of the one a mistaken death ended', () => {
  it('is not dated before the old one ended, and says so without speaking of a current home', async () => {
    const calls = serve(
      OFFICE,
      () => ({ ...CORRECTED, dwelling: null }),
      (call) =>
        call.path.endsWith('/registration-options')
          ? Response.json({ subdistricts: [], serviceUnits: [] })
          : undefined,
    );
    renderAt('/person/relocation#handle-one');

    const day = await screen.findByRole('textbox', { name: 'วัน' });
    await userEvent.clear(day);
    await userEvent.type(day, '1');
    await press('บันทึกการย้าย');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'ต้องไม่ก่อนวันที่ที่อยู่เดิมสิ้นสุด (15 ธ.ค. 2569)',
    );
    expect(saves(calls)).toEqual([]);
  });
});
