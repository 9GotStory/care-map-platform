import { focusManager } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HUB } from '@/test/person-hub';
import {
  ADDRESS,
  ALIVE,
  choose,
  OFFICE,
  PERSON_PATH,
  press,
  RECORDED,
  refusal,
  renderAt,
  saves,
  serve,
  UNIT_ONE,
  UNIT_STAFF,
  UNIT_TWO,
} from '@/test/person-screens';

/**
 * Moved Out, Inactive, Return to Active and Registered in Error on screen (#22), with the API
 * faked at the fetch boundary. Synthetic Data only.
 */

const REGISTERED = {
  status: 'active',
  operation: null,
  effectiveOn: '2026-12-01',
  reason: null,
  recorded: { at: '2026-12-01T03:00:00.000Z', by: 'สมศรี ทดสอบ' },
};
const MOVED_OUT_RECORD = {
  status: 'moved_out',
  operation: 'moved_out',
  effectiveOn: '2026-12-12',
  reason: 'ไปอยู่กับลูกที่ต่างจังหวัด',
  recorded: RECORDED,
};
const MOVED_OUT = {
  ...ALIVE,
  registrationStatus: 'moved_out',
  registrationStatusRecord: MOVED_OUT_RECORD,
  earlierRegistrationStatuses: [REGISTERED],
  statusChangesOffered: ['return_to_active'],
  movedOut: { checklist: [], endsYourAccess: true },
};

const linkTo = async (name: string) =>
  (await screen.findByRole('link', { name })).getAttribute('href');
const heading = (name: string) => screen.findByRole('heading', { name });

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-16T03:00:00.000Z'), toFake: ['Date'] });
});
afterEach(() => {
  focusManager.setFocused(undefined);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the Registration Status at the head of the person page', () => {
  it('is changed from one link beside it, for whoever may change it', async () => {
    serve(UNIT_STAFF, () => ALIVE);
    renderAt('/person#handle-one');

    expect(await linkTo('เปลี่ยนสถานะ…')).toBe('/person/registration-status#handle-one');
    expect(screen.queryByRole('link', { name: 'กลับเข้าทะเบียน…' })).toBeNull();
  });

  it('offers nothing to a reader who may change nothing', async () => {
    serve(UNIT_STAFF, () => ({ ...ALIVE, statusChangesOffered: [] }));
    renderAt('/person#handle-one');

    await heading('นางสมมติ ทดสอบ');
    expect(screen.queryByRole('link', { name: /สถานะ…|กลับเข้า|ผิดพลาด…/ })).toBeNull();
  });

  it('says from when, why and by whom, with what stood before', async () => {
    serve(UNIT_STAFF, () => MOVED_OUT);
    renderAt('/person#handle-one');

    expect(await screen.findByText('ย้ายออกนอกพื้นที่')).toBeVisible();
    expect(screen.getByText(/ตั้งแต่ 12 ธ.ค. 2569/)).toBeVisible();
    expect(screen.getByText('เหตุผล: ไปอยู่กับลูกที่ต่างจังหวัด')).toBeVisible();
    expect(await linkTo('กลับเข้าทะเบียน…')).toBe('/person/return-to-active#handle-one');

    await userEvent.click(screen.getByText('ประวัติสถานะการขึ้นทะเบียน (1)'));
    const history = screen.getByRole('list', { name: 'ประวัติสถานะการขึ้นทะเบียน' });
    expect(within(history).getByRole('listitem')).toHaveTextContent(
      'อยู่ในทะเบียน ตั้งแต่ 1 ธ.ค. 2569 · ลงทะเบียน · บันทึก 1 ธ.ค. 2569 โดย สมศรี ทดสอบ',
    );
  });

  it('never dates what a reversal gave back by the day of the reversal', async () => {
    serve(OFFICE, () => ({
      ...MOVED_OUT,
      registrationStatusRecord: {
        ...MOVED_OUT_RECORD,
        operation: 'error_reversal',
        effectiveOn: '2026-12-16',
        reason: 'ตรวจแล้วเป็นคนจริง',
      },
    }));
    renderAt('/person#handle-one');

    expect(
      await screen.findByText('ยกเลิกการทำเครื่องหมายผิดพลาด 16 ธ.ค. 2569 · เหตุผล: ตรวจแล้วเป็นคนจริง'),
    ).toBeVisible();
    expect(screen.getByText(/^สถานะการขึ้นทะเบียน:/)).not.toHaveTextContent('16 ธ.ค. 2569');
  });

  it('lets a Registry Steward mark a record in error when nothing else can change, and reverse it', async () => {
    let person: unknown = {
      ...MOVED_OUT,
      statusChangesOffered: ['return_to_active', 'registered_in_error'],
    };
    serve(OFFICE, () => person);
    const first = renderAt('/person#handle-one');
    expect(await linkTo('ทำเครื่องหมายว่าขึ้นทะเบียนผิดพลาด…')).toBe(
      '/person/registration-status#handle-one',
    );
    first.unmount();

    person = {
      ...ALIVE,
      registrationStatus: 'registered_in_error',
      registrationStatusRecord: {
        ...MOVED_OUT_RECORD,
        status: 'registered_in_error',
        operation: 'registered_in_error',
        reason: 'บันทึกซ้ำคน',
      },
      statusChangesOffered: ['error_reversal'],
    };
    renderAt('/person#handle-one');
    expect(await linkTo('ยกเลิกการทำเครื่องหมายผิดพลาด…')).toBe('/person/error-reversal#handle-one');
  });
});

describe('the page of someone who is not Active', () => {
  it('offers nothing that would be refused, and calls nothing that ended missing (#141)', async () => {
    serve(OFFICE, () => ({
      ...MOVED_OUT,
      dwelling: null,
      responsibleUnit: { kind: 'unassigned' },
      sections: {
        ...HUB.sections,
        residence: { parts: [{ part: 'address', state: 'not_recorded' }], confirmed: RECORDED },
      },
    }));
    renderAt('/person#handle-one');

    expect(await screen.findByText('ไม่มีที่อยู่ปัจจุบัน')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'บันทึกการประเมิน ADL ใหม่' })).toBeNull();
    expect(screen.queryByText('ที่อยู่ยังไม่บันทึก')).toBeNull();
    expect(screen.queryByText(/ยังไม่บันทึก:/)).toBeNull();
    expect(screen.queryByText('ยังไม่มีหน่วยรับผิดชอบ')).toBeNull();
    // What may still be recorded of them is.
    expect(screen.getByRole('link', { name: 'บันทึกการเสียชีวิต…' })).toBeVisible();
    expect(screen.getByRole('link', { name: /เพิ่มผู้ดูแล/ })).toBeVisible();
  });

  it('offers no move while a Residence is still in effect, also not by its address', async () => {
    serve(UNIT_STAFF, () => MOVED_OUT);
    const first = renderAt('/person#handle-one');
    expect(await screen.findByRole('link', { name: 'แก้ไขข้อมูลหลังคาเรือน' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'ย้ายที่พักอาศัย' })).toBeNull();
    first.unmount();

    for (const path of ['/person/relocation', '/person/adl-assessment']) {
      const page = renderAt(`${path}#handle-one`);
      expect(
        await screen.findByText(
          'สถานะของคนนี้ไม่ใช่ “อยู่ในทะเบียน” จึงบันทึกไม่ได้ ดูสถานะและสิ่งที่ทำได้ในหน้าบุคคล',
        ),
      ).toBeVisible();
      page.unmount();
    }
  });

  it('keeps what a mistaken death ended for when they are Active again', async () => {
    serve(OFFICE, () => ({
      ...MOVED_OUT,
      canCorrectDeath: true,
      deathCorrection: {
        checklist: [
          {
            kind: 'responsible_unit',
            state: 'to_confirm',
            unit: { serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง' },
          },
        ],
      },
    }));
    renderAt('/person#handle-one');

    await heading('นางสมมติ ทดสอบ');
    expect(screen.queryByRole('button', { name: 'คืนหน่วย' })).toBeNull();
  });
});

/** The Person of a save that went through: what the server answers from then on. */
function changing(before: unknown, after: unknown) {
  let person = before;
  return {
    now: () => person,
    saved: (body: unknown = {}) => {
      person = after;
      return Response.json(body, { status: 201 });
    },
  };
}

const STEWARD_CHOICES = ['moved_out', 'set_inactive', 'registered_in_error'];
const KEPT = {
  memberships: ['bed_bound'],
  residence: ADDRESS,
  responsibleUnit: { kind: 'unit', ...UNIT_ONE },
  supportingUnits: [UNIT_TWO],
};
const ERROR_CONSEQUENCES = {
  consequences: {
    from: 'active',
    to: 'registered_in_error',
    kept: KEPT,
    cancelsTransfers: [] as (typeof UNIT_ONE)[],
  },
  seen: 'seen-one',
};
const type = async (label: string, text: string) =>
  userEvent.type(await screen.findByLabelText(label), text);

describe('recording Moved Out', () => {
  it('asks a unit only when and why, says nothing ends yet, then shows the page', async () => {
    const person = changing(ALIVE, MOVED_OUT);
    const calls = serve(UNIT_STAFF, person.now, ({ method }) =>
      method === 'POST' ? person.saved({ movedOut: true, checklist: [] }) : undefined,
    );
    renderAt('/person/registration-status#handle-one');

    // Nothing else is theirs to choose, so nothing is asked.
    expect(await heading('ย้ายออกนอกพื้นที่')).toBeVisible();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByText('ไปอยู่นอกอำเภอแล้ว ไม่ใช่ย้ายบ้านภายในอำเภอ')).toBeVisible();
    expect(screen.getByText(/ข้อมูลในทะเบียนยังไม่สิ้นสุดตอนบันทึก/)).toBeVisible();

    await press('บันทึกการย้ายออก');
    expect(screen.getByRole('alert')).toHaveTextContent('เหตุผล: ยังไม่ได้กรอก');
    expect(saves(calls)).toEqual([]);

    await type('เหตุผล', ' ไปอยู่กับลูก ');
    await press('บันทึกการย้ายออก');
    expect(await screen.findByText('บันทึกการย้ายออกแล้ว')).toBeVisible();
    expect(await screen.findByText('เหตุผล: ไปอยู่กับลูกที่ต่างจังหวัด')).toBeVisible();
    expect(saves(calls)).toEqual([
      {
        method: 'POST',
        path: `${PERSON_PATH}/moved-out`,
        body: { movedOutOn: '2026-12-16', reason: 'ไปอยู่กับลูก' },
      },
    ]);
  });

  it('is never dated after today', async () => {
    const calls = serve(UNIT_STAFF, () => ALIVE);
    renderAt('/person/registration-status#handle-one');
    await type('เหตุผล', 'ย้าย');
    const day = screen.getByLabelText('วัน');
    await userEvent.clear(day);
    await userEvent.type(day, '17');
    await press('บันทึกการย้ายออก');
    expect(screen.getByRole('alert')).toHaveTextContent('วันที่ย้ายออก: ต้องไม่เลยวันนี้');
    expect(saves(calls)).toEqual([]);
  });

  it.each([
    ['BEFORE_CURRENT_STATUS', 422, 'วันที่อยู่ก่อนวันที่สถานะปัจจุบันเริ่มมีผล'],
    ['PERSON_NOT_ACTIVE', 409, 'สถานะของคนนี้ไม่ใช่ “อยู่ในทะเบียน” แล้ว'],
  ])('says why it was refused (%s), and keeps what was typed', async (code, status, why) => {
    serve(
      UNIT_STAFF,
      () => ALIVE,
      ({ method }) => (method === 'POST' ? refusal(code, status) : undefined),
    );
    renderAt('/person/registration-status#handle-one');
    await type('เหตุผล', 'ย้าย');
    await press('บันทึกการย้ายออก');
    expect(await screen.findByText(why)).toBeVisible();
    expect(screen.getByLabelText('เหตุผล')).toHaveValue('ย้าย');
  });

  it('never says nothing was saved once a first try without an answer may have been', async () => {
    let tries = 0;
    serve(
      UNIT_STAFF,
      () => ALIVE,
      ({ method }) => {
        if (method !== 'POST') return undefined;
        tries += 1;
        if (tries === 1) throw new TypeError('network');
        return refusal('PERSON_NOT_ACTIVE');
      },
    );
    renderAt('/person/registration-status#handle-one');
    await type('เหตุผล', 'ย้าย');
    await press('บันทึกการย้ายออก');
    expect(await screen.findByText('ยังไม่แน่ใจว่าบันทึกแล้ว')).toBeVisible();
    await press('บันทึกการย้ายออก');
    await waitFor(() => expect(tries).toBe(2));
    expect(await screen.findByText('ยังไม่แน่ใจว่าบันทึกแล้ว')).toBeVisible();
    expect(screen.queryByText('ยังไม่ได้บันทึก')).toBeNull();
  });

  it('opens only for a reader who may change the status', async () => {
    serve(UNIT_STAFF, () => MOVED_OUT);
    renderAt('/person/registration-status#handle-one');
    expect(await heading('เปิดหน้านี้ไม่ได้')).toBeVisible();
  });
});

describe('setting Inactive', () => {
  const OFFICE_VIEW = { ...ALIVE, statusChangesOffered: ['moved_out', 'set_inactive'] };

  it('is one of the answers to what happened, chosen before anything else is asked', async () => {
    const inactive = {
      ...MOVED_OUT,
      registrationStatus: 'inactive',
      registrationStatusRecord: {
        ...MOVED_OUT_RECORD,
        status: 'inactive',
        operation: 'set_inactive',
      },
      movedOut: null,
    };
    const person = changing(OFFICE_VIEW, inactive);
    const calls = serve(OFFICE, person.now, ({ method }) =>
      method === 'POST' ? person.saved({ inactive: true }) : undefined,
    );
    renderAt('/person/registration-status#handle-one');

    await screen.findByRole('radio', { name: /^ย้ายออกนอกพื้นที่/ });
    expect(screen.queryByRole('radio', { name: /^ขึ้นทะเบียนผิดพลาด/ })).toBeNull();
    expect(screen.queryByLabelText('เหตุผล')).toBeNull();

    await choose(/^พักทะเบียน/);
    expect(screen.getByRole('group', { name: 'พักทะเบียนตั้งแต่วันที่' })).toBeVisible();
    await type('เหตุผล', 'หายดีแล้ว');
    await press('บันทึกการพักทะเบียน');
    expect(await screen.findByText('พักทะเบียนแล้ว')).toBeVisible();
    expect(saves(calls)).toEqual([
      {
        method: 'POST',
        path: `${PERSON_PATH}/inactive`,
        body: { inactiveFrom: '2026-12-16', reason: 'หายดีแล้ว' },
      },
    ]);
  });

  it('says what stands in the way instead of asking', async () => {
    let person: unknown = {
      ...OFFICE_VIEW,
      memberships: {
        current: [{ vulnerabilityGroup: 'bed_bound', since: '2026-12-01', recorded: RECORDED }],
        earlier: [],
      },
    };
    serve(OFFICE, () => person);
    const first = renderAt('/person/registration-status#handle-one');
    await choose(/^พักทะเบียน/);
    expect(screen.getByText('ตั้งเป็น “พักทะเบียน” ยังไม่ได้ เพราะคนนี้')).toBeVisible();
    expect(screen.getByText(/ยังอยู่ในกลุ่มติดเตียง/)).toBeVisible();
    expect(await linkTo('บันทึกการประเมิน ADL ใหม่')).toBe('/person/adl-assessment#handle-one');
    expect(await linkTo('ยกเลิก')).toBe('/person#handle-one');
    expect(screen.queryByRole('button', { name: /^บันทึก/ })).toBeNull();
    first.unmount();

    person = { ...OFFICE_VIEW, temporaryReasonStands: true };
    renderAt('/person/registration-status#handle-one');
    await choose(/^พักทะเบียน/);
    expect(screen.getByText(/ยังมีเหตุผลชั่วคราว/)).toBeVisible();
    expect(screen.queryByRole('link', { name: 'บันทึกการประเมิน ADL ใหม่' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^บันทึก/ })).toBeNull();
  });

  it('is never dated while a membership was still in effect', async () => {
    const calls = serve(OFFICE, () => ({
      ...OFFICE_VIEW,
      memberships: {
        current: [],
        earlier: [
          {
            vulnerabilityGroup: 'bed_bound',
            from: '2026-12-01',
            to: '2026-12-16',
            recorded: RECORDED,
          },
        ],
      },
    }));
    renderAt('/person/registration-status#handle-one');
    await choose(/^พักทะเบียน/);
    await type('เหตุผล', 'หายดีแล้ว');
    const day = screen.getByLabelText('วัน');
    await userEvent.clear(day);
    await userEvent.type(day, '15');
    await press('บันทึกการพักทะเบียน');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'ต้องไม่ก่อนวันที่กลุ่มเปราะบางสิ้นสุด (16 ธ.ค. 2569)',
    );
    expect(saves(calls)).toEqual([]);
  });
});

describe('marking a record Registered in Error (#1 story 117)', () => {
  const STEWARD_VIEW = { ...ALIVE, statusChangesOffered: STEWARD_CHOICES };
  const CONSEQUENCES_PATH = `${PERSON_PATH}/registered-in-error/consequences`;

  it('shows what it does before it can be confirmed, then marks what was shown', async () => {
    const marked = {
      ...ALIVE,
      registrationStatus: 'registered_in_error',
      statusChangesOffered: ['error_reversal'],
    };
    const person = changing(STEWARD_VIEW, marked);
    let answer: (response: Response) => void = () => undefined;
    const calls = serve(OFFICE, person.now, ({ method, path }) => {
      if (path === CONSEQUENCES_PATH) {
        return new Promise<Response>((resolve) => (answer = resolve));
      }
      return method === 'POST' ? person.saved({ registrationStatus: 'x' }) : undefined;
    });
    renderAt('/person/registration-status#handle-one');
    await screen.findByRole('radio', { name: /^ขึ้นทะเบียนผิดพลาด/ });
    // Read only once it is asked for: each read is in the Audit Log.
    expect(calls.some(({ path }) => path === CONSEQUENCES_PATH)).toBe(false);

    await choose(/^ขึ้นทะเบียนผิดพลาด/);
    expect(screen.queryByRole('button', { name: 'ยืนยันว่าขึ้นทะเบียนผิดพลาด' })).toBeNull();
    answer(Response.json(ERROR_CONSEQUENCES));

    const told = (await heading('เมื่อยืนยันแล้ว')).closest('section')!;
    expect(told).toHaveTextContent('ชื่อนี้จะไม่อยู่ในรายชื่อและยอดนับคนในความดูแลอีก');
    expect(told).toHaveTextContent('การติดตามในโมดูลอื่นที่ยังเปิดอยู่จะปิด และไม่เปิดคืนแม้ยกเลิกภายหลัง');
    expect(told).toHaveTextContent('21 บ้านทดสอบเหนือ ม.1 ต.สมมติหนึ่ง');
    expect(told).toHaveTextContent('รพ.สต.ทดสอบหนึ่ง');
    // No day is asked: it was never right.
    expect(screen.queryByLabelText('วัน')).toBeNull();

    await type('เหตุผล', 'บันทึกซ้ำคน');
    await press('ยืนยันว่าขึ้นทะเบียนผิดพลาด');
    expect(await screen.findByText('ทำเครื่องหมายว่าขึ้นทะเบียนผิดพลาดแล้ว')).toBeVisible();
    expect(saves(calls)).toEqual([
      {
        method: 'POST',
        path: `${PERSON_PATH}/registered-in-error`,
        body: { reason: 'บันทึกซ้ำคน', seen: 'seen-one' },
      },
    ]);
  });

  it.each([
    ['is told to be cancelled, naming whose it is', [UNIT_ONE], true],
    ['is not spoken of when there is none', [], false],
  ])('a Transfer request that waits %s (Spec #4 story 117)', async (_what, cancels, told) => {
    serve(
      OFFICE,
      () => STEWARD_VIEW,
      ({ path }) =>
        path === CONSEQUENCES_PATH
          ? Response.json({
              ...ERROR_CONSEQUENCES,
              consequences: { ...ERROR_CONSEQUENCES.consequences, cancelsTransfers: cancels },
            })
          : undefined,
    );
    renderAt('/person/registration-status#handle-one');
    await choose(/^ขึ้นทะเบียนผิดพลาด/);

    const section = (await heading('เมื่อยืนยันแล้ว')).closest('section')!;
    const words =
      'คำขอโอนของ รพ.สต.ทดสอบหนึ่ง ที่รอ สสอ. ตัดสินจะถูกยกเลิก และไม่กลับมาแม้ยกเลิกเครื่องหมายภายหลัง';
    if (told) expect(section).toHaveTextContent(words);
    else expect(section).not.toHaveTextContent('คำขอโอน');
  });

  it('shows the consequences again when they changed, before anyone confirms again', async () => {
    let reads = 0;
    serve(
      OFFICE,
      () => STEWARD_VIEW,
      ({ method, path }) => {
        if (path === CONSEQUENCES_PATH) {
          reads += 1;
          return Response.json({ ...ERROR_CONSEQUENCES, seen: `seen-${reads}` });
        }
        return method === 'POST' ? refusal('CONSEQUENCES_CHANGED') : undefined;
      },
    );
    renderAt('/person/registration-status#handle-one');
    await choose(/^ขึ้นทะเบียนผิดพลาด/);
    await type('เหตุผล', 'บันทึกซ้ำคน');
    await press('ยืนยันว่าขึ้นทะเบียนผิดพลาด');
    expect(await screen.findByText(/ตรวจอีกครั้งก่อนยืนยัน/)).toBeVisible();
    expect(reads).toBe(2);
  });

  it('is all that is asked when nothing else can change', async () => {
    serve(
      OFFICE,
      () => ({ ...MOVED_OUT, statusChangesOffered: ['return_to_active', 'registered_in_error'] }),
      ({ path }) =>
        path === CONSEQUENCES_PATH
          ? Response.json({
              ...ERROR_CONSEQUENCES,
              consequences: {
                ...ERROR_CONSEQUENCES.consequences,
                from: 'moved_out',
              },
            })
          : undefined,
    );
    renderAt('/person/registration-status#handle-one');
    expect(await heading('ขึ้นทะเบียนผิดพลาด')).toBeVisible();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(await screen.findByText(/ชื่อนี้จะไม่อยู่ในรายชื่อและยอดนับคนในความดูแลอีก/)).toBeVisible();
  });
});

describe('reversing a mark of Registered in Error', () => {
  const MARKED = {
    ...ALIVE,
    registrationStatus: 'registered_in_error',
    registrationStatusRecord: {
      ...MOVED_OUT_RECORD,
      status: 'registered_in_error',
      operation: 'registered_in_error',
      reason: 'บันทึกซ้ำคน',
    },
    statusChangesOffered: ['error_reversal'],
  };
  const REVERSAL_PATH = `${PERSON_PATH}/registered-in-error/reversal`;

  it('says which status comes back and what does not, then gives it back', async () => {
    const person = changing(MARKED, MOVED_OUT);
    const calls = serve(OFFICE, person.now, ({ method, path }) => {
      if (path === `${REVERSAL_PATH}/consequences`) {
        return Response.json({
          consequences: {
            from: 'registered_in_error',
            to: 'moved_out',
            kept: KEPT,
          },
          seen: 'seen-two',
        });
      }
      return method === 'POST' ? person.saved() : undefined;
    });
    renderAt('/person/error-reversal#handle-one');

    const told = (await heading('เมื่อยกเลิกแล้ว')).closest('section')!;
    expect(told).toHaveTextContent('สถานะกลับเป็น “ย้ายออกนอกพื้นที่”');
    expect(told).not.toHaveTextContent('กลับเข้ารายชื่อ');
    expect(told).toHaveTextContent('การติดตามที่ปิดไปแล้วจะไม่เปิดใหม่');
    expect(screen.getByText('เหตุผลที่ทำเครื่องหมายไว้: บันทึกซ้ำคน')).toBeVisible();
    // The way out is never named like the action beside it.
    expect(screen.queryByRole('link', { name: 'ยกเลิก' })).toBeNull();
    expect(await linkTo('กลับหน้าบุคคล')).toBe('/person#handle-one');

    await type('เหตุผล', 'ตรวจแล้วเป็นคนจริง');
    await press('ยกเลิกการทำเครื่องหมาย');
    expect(await screen.findByText('ยกเลิกการทำเครื่องหมายแล้ว')).toBeVisible();
    expect(saves(calls)).toEqual([
      {
        method: 'POST',
        path: REVERSAL_PATH,
        body: { reason: 'ตรวจแล้วเป็นคนจริง', seen: 'seen-two' },
      },
    ]);
  });

  it('opens only for a Registry Steward, on a record that is marked', async () => {
    serve(OFFICE, () => ({ ...MARKED, statusChangesOffered: [] }));
    renderAt('/person/error-reversal#handle-one');
    expect(await heading('เปิดหน้านี้ไม่ได้')).toBeVisible();
  });
});

describe('what should end after moving out (#1 story 115)', () => {
  const MEMBERSHIP = { kind: 'membership', vulnerabilityGroup: 'bed_bound' };
  const RESIDENCE = { kind: 'residence', address: ADDRESS };
  const SUPPORTING = { kind: 'supporting_unit', unit: UNIT_TWO };
  const RESPONSIBLE = { kind: 'responsible_unit', unit: UNIT_ONE };
  const ALL = [MEMBERSHIP, RESIDENCE, SUPPORTING, RESPONSIBLE];
  const leaving = (checklist: unknown[], endsYourAccess = true) => ({
    ...MOVED_OUT,
    movedOut: { checklist, endsYourAccess },
  });
  const checklist = async () => (await heading('ข้อมูลที่ควรสิ้นสุดเมื่อย้ายออก')).closest('section')!;

  it('ends only the item pressed, and reads the page again', async () => {
    let left: unknown[] = ALL;
    const calls = serve(
      UNIT_STAFF,
      () => leaving(left),
      ({ method, path }) => {
        if (method !== 'POST') return undefined;
        if (path.endsWith('/membership')) left = left.filter((item) => item !== MEMBERSHIP);
        if (path.endsWith('/residence')) left = left.filter((item) => item !== RESIDENCE);
        if (path.endsWith('/supporting-unit')) left = left.filter((item) => item !== SUPPORTING);
        return Response.json({ ended: true }, { status: 201 });
      },
    );
    renderAt('/person#handle-one');

    const list = await checklist();
    expect(
      within(list)
        .getAllByRole('button')
        .map((button) => button.textContent?.replace('กำลังบันทึก…', '')),
    ).toEqual(['สิ้นสุดกลุ่ม', 'สิ้นสุดที่อยู่', 'สิ้นสุดหน่วยร่วมดูแล', 'สิ้นสุดหน่วย']);
    expect(list).toHaveTextContent('ติดเตียง');
    expect(list).toHaveTextContent('21 บ้านทดสอบเหนือ ม.1 ต.สมมติหนึ่ง');
    expect(saves(calls)).toEqual([]);

    await press('สิ้นสุดกลุ่ม');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'สิ้นสุดกลุ่ม' })).toBeNull());
    // The button pressed is gone: the keyboard stays with the list.
    const title = await heading('ข้อมูลที่ควรสิ้นสุดเมื่อย้ายออก');
    await waitFor(() => expect(title).toHaveFocus());
    await press('สิ้นสุดที่อยู่');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'สิ้นสุดที่อยู่' })).toBeNull());
    await press('สิ้นสุดหน่วยร่วมดูแล');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'สิ้นสุดหน่วยร่วมดูแล' })).toBeNull(),
    );
    expect(saves(calls).map(({ path, body }) => [path.replace(PERSON_PATH, ''), body])).toEqual([
      ['/moved-out/membership', { vulnerabilityGroup: 'bed_bound' }],
      ['/moved-out/residence', {}],
      ['/moved-out/supporting-unit', { serviceUnitId: UNIT_TWO.serviceUnitId }],
    ]);
  });

  it('warns a unit that it loses the page with the unit responsible, then takes it to its list', async () => {
    const calls = serve(
      UNIT_STAFF,
      () => leaving([RESIDENCE, RESPONSIBLE]),
      ({ method }) =>
        method === 'POST' ? Response.json({ ended: true }, { status: 201 }) : undefined,
    );
    renderAt('/person#handle-one');

    expect(await checklist()).toHaveTextContent(
      'หลังสิ้นสุดหน่วย คุณจะเปิดหน้าบุคคลนี้ไม่ได้อีก ทำรายการอื่นให้ครบก่อน ถ้ากดผิด ต้องให้ สสอ. แก้',
    );
    const reads = () =>
      calls.filter(({ path, method }) => path === PERSON_PATH && method === 'GET');
    const before = reads().length;
    await press('สิ้นสุดหน่วย');
    expect(await heading('คนในความดูแล')).toBeVisible();
    expect(screen.getByText('สิ้นสุดหน่วยที่รับผิดชอบแล้ว')).toBeVisible();
    // No page they may not open is asked for.
    expect(reads()).toHaveLength(before);
  });

  it('keeps the office on the page, and says once all of it is done', async () => {
    let left: unknown[] = [RESPONSIBLE];
    serve(
      OFFICE,
      () => leaving(left, false),
      ({ method }) => {
        if (method !== 'POST') return undefined;
        left = [];
        return Response.json({ ended: true }, { status: 201 });
      },
    );
    renderAt('/person#handle-one');

    expect(await checklist()).not.toHaveTextContent('เปิดหน้าบุคคลนี้ไม่ได้');
    await press('สิ้นสุดหน่วย');
    expect(await screen.findByText('ตรวจครบทุกรายการแล้ว')).toBeVisible();
  });

  it('is not shown once nothing is left, nor while Active', async () => {
    serve(UNIT_STAFF, () => MOVED_OUT);
    renderAt('/person#handle-one');
    await heading('นางสมมติ ทดสอบ');
    expect(screen.queryByRole('heading', { name: 'ข้อมูลที่ควรสิ้นสุดเมื่อย้ายออก' })).toBeNull();
  });

  it('never says an item was not ended once a try without an answer may have ended it', async () => {
    let tries = 0;
    serve(
      UNIT_STAFF,
      () => leaving([RESPONSIBLE]),
      ({ method }) => {
        if (method !== 'POST') return undefined;
        tries += 1;
        if (tries === 1) throw new TypeError('network');
        return refusal('PERSON_NOT_FOUND', 404);
      },
    );
    renderAt('/person#handle-one');
    await press('สิ้นสุดหน่วย');
    expect(await screen.findByText('ยังไม่แน่ใจว่าบันทึกแล้ว')).toBeVisible();
    await press('สิ้นสุดหน่วย');
    await waitFor(() => expect(tries).toBe(2));
    expect(await screen.findByText(/ถ้าเปิดไม่ได้แล้ว แปลว่าสิ้นสุดแล้ว/)).toBeVisible();
    expect(screen.queryByText('ยังไม่ได้บันทึก')).toBeNull();
  });

  it('says why an item was not ended', async () => {
    serve(
      UNIT_STAFF,
      () => leaving(ALL),
      ({ method }) => (method === 'POST' ? refusal('NOTHING_TO_END') : undefined),
    );
    renderAt('/person#handle-one');
    await press('สิ้นสุดกลุ่ม');
    expect(await screen.findByText('รายการนี้สิ้นสุดไปแล้ว หรือคนนี้กลับเข้าทะเบียนแล้ว')).toBeVisible();
  });
});

describe('Return to Active (#1 story 116)', () => {
  const ASSESSED = {
    state: 'assessed',
    totalScore: 3,
    level: 'bed_bound',
    provisional: true,
    carriedOutOn: '2026-12-01',
  };
  const STILL_HERE = { ...MOVED_OUT, adl: ASSESSED };
  const GONE = {
    ...STILL_HERE,
    dwelling: null,
    responsibleUnit: { kind: 'unassigned' },
    residenceHistory: {
      earlier: [{ address: ADDRESS, from: '2026-12-01', to: '2026-12-12', recorded: RECORDED }],
      corrections: [],
    },
  };
  const BACK = {
    ...ALIVE,
    registrationStatusRecord: {
      status: 'active',
      operation: 'return_to_active',
      effectiveOn: '2026-12-16',
      reason: 'กลับมาอยู่บ้าน',
      recorded: RECORDED,
    },
  };
  const OPTIONS = {
    subdistricts: [
      {
        code: '990101',
        name: 'สมมติหนึ่ง',
        villages: [{ code: '99010101', villageNumber: 1, name: 'บ้านทดสอบเหนือ' }],
      },
    ],
    serviceUnits: [UNIT_ONE, UNIT_TWO],
  };
  const RETURN_PATH = `${PERSON_PATH}/return-to-active`;
  const returning = (me: unknown, before: unknown, answer?: () => Response) => {
    const person = changing(before, BACK);
    return serve(me, person.now, ({ method, path }) => {
      if (path === '/api/modules/registry/registration-options') return Response.json(OPTIONS);
      return method === 'POST' ? (answer?.() ?? person.saved({ returned: true })) : undefined;
    });
  };

  it('asks only when and why while nothing has ended', async () => {
    const calls = returning(UNIT_STAFF, STILL_HERE);
    renderAt('/person/return-to-active#handle-one');

    expect(await heading('สิ่งที่ยังไม่สิ้นสุด')).toBeVisible();
    expect(screen.getByText(/^สถานะตอนนี้:/)).toHaveTextContent(
      'สถานะตอนนี้: ย้ายออกนอกพื้นที่ ตั้งแต่ 12 ธ.ค. 2569 · เหตุผล: ไปอยู่กับลูกที่ต่างจังหวัด',
    );
    expect(screen.getByText('21 บ้านทดสอบเหนือ ม.1 ต.สมมติหนึ่ง')).toBeVisible();
    expect(screen.getByText('รพ.สต.ทดสอบหนึ่ง')).toBeVisible();
    expect(screen.queryByLabelText('ตำบล')).toBeNull();
    expect(screen.queryByLabelText('หน่วยบริการหลักที่รับผิดชอบ')).toBeNull();
    expect(screen.getByText('เมื่อกลับเข้าทะเบียน: เริ่มกลุ่มติดเตียง')).toBeVisible();

    await type('เหตุผล', 'กลับมาอยู่บ้าน');
    await press('บันทึกการกลับเข้าทะเบียน');
    expect(await screen.findByText('กลับเข้าทะเบียนแล้ว')).toBeVisible();
    expect(saves(calls)).toEqual([
      {
        method: 'POST',
        path: RETURN_PATH,
        body: { returnedOn: '2026-12-16', reason: 'กลับมาอยู่บ้าน' },
      },
    ]);
  });

  it('shows every fact that never ended, also a group and a supporting unit', async () => {
    returning(UNIT_STAFF, {
      ...STILL_HERE,
      memberships: {
        current: [{ vulnerabilityGroup: 'bed_bound', since: '2026-12-01', recorded: RECORDED }],
        earlier: [],
      },
      supportingUnits: {
        current: [{ ...UNIT_TWO, from: '2026-12-01', recorded: RECORDED }],
        earlier: [],
      },
    });
    renderAt('/person/return-to-active#handle-one');
    const stands = (await heading('สิ่งที่ยังไม่สิ้นสุด')).closest('section')!;
    expect(stands).toHaveTextContent('ติดเตียง');
    expect(stands).toHaveTextContent('สสช.ทดสอบสอง');
    expect(screen.getByText('เมื่อกลับเข้าทะเบียน: กลุ่มเปราะบางไม่เปลี่ยน')).toBeVisible();
  });

  it('is never dated before a reversal gave the status back', async () => {
    const calls = returning(UNIT_STAFF, {
      ...STILL_HERE,
      registrationStatusRecord: {
        ...MOVED_OUT_RECORD,
        operation: 'error_reversal',
        effectiveOn: '2026-12-16',
      },
    });
    renderAt('/person/return-to-active#handle-one');
    await type('เหตุผล', 'กลับมา');
    const day = screen.getByLabelText('วัน');
    await userEvent.clear(day);
    await userEvent.type(day, '15');
    await press('บันทึกการกลับเข้าทะเบียน');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'ต้องไม่ก่อนวันที่ยกเลิกการทำเครื่องหมายผิดพลาด (16 ธ.ค. 2569)',
    );
    expect(saves(calls)).toEqual([]);
  });

  it('asks the office for what ended: where they live and who is responsible', async () => {
    const calls = returning(OFFICE, GONE);
    renderAt('/person/return-to-active#handle-one');

    await type('เหตุผล', 'กลับมาอยู่บ้าน');
    await press('บันทึกการกลับเข้าทะเบียน');
    const problems = screen.getByRole('alert');
    expect(problems).toHaveTextContent('ที่อยู่ตอนนี้: ยังไม่ได้เลือก');
    expect(problems).toHaveTextContent('หน่วยบริการหลักที่รับผิดชอบ: ยังไม่ได้เลือก');

    await choose(/^บ้านเดิม/);
    await userEvent.selectOptions(
      screen.getByLabelText('หน่วยบริการหลักที่รับผิดชอบ'),
      'ยังไม่มีหน่วยรับผิดชอบ',
    );
    await press('บันทึกการกลับเข้าทะเบียน');
    expect(await screen.findByText('กลับเข้าทะเบียนแล้ว')).toBeVisible();
    expect(saves(calls)[0]?.body).toEqual({
      returnedOn: '2026-12-16',
      reason: 'กลับมาอยู่บ้าน',
      dwelling: { lastLivedAt: true },
      responsibleUnit: { kind: 'unassigned' },
    });
  });

  it('takes another house and a new assessment with it', async () => {
    const calls = returning(OFFICE, GONE);
    renderAt('/person/return-to-active#handle-one');

    await type('เหตุผล', 'กลับมาอยู่บ้านใหม่');
    await choose('ที่อยู่อื่น');
    await userEvent.selectOptions(screen.getByLabelText('ตำบล'), 'สมมติหนึ่ง');
    await userEvent.selectOptions(screen.getByLabelText('หมู่บ้าน'), 'ม.1 บ้านทดสอบเหนือ');
    await type('บ้านเลขที่', '99');
    await userEvent.selectOptions(screen.getByLabelText('หน่วยบริการหลักที่รับผิดชอบ'), 'สสช.ทดสอบสอง');
    await choose('ประเมินใหม่');
    await type('คะแนน ADL รวม', '8');
    await choose('เยี่ยมบ้าน');
    expect(screen.getByText('เมื่อกลับเข้าทะเบียน: เริ่มกลุ่มติดบ้าน')).toBeVisible();
    await press('บันทึกการกลับเข้าทะเบียน');
    expect(await screen.findByText('กลับเข้าทะเบียนแล้ว')).toBeVisible();
    expect(saves(calls)[0]?.body).toMatchObject({
      dwelling: { houseNumber: '99', villageCode: '99010101' },
      responsibleUnit: { kind: 'unit', serviceUnitId: UNIT_TWO.serviceUnitId },
      adl: { totalScore: 8, carriedOutOn: '2026-12-16', assessor: { kind: 'account' } },
    });
  });

  it('needs a new assessment only when the last one explains nothing', async () => {
    const calls = returning(UNIT_STAFF, {
      ...STILL_HERE,
      adl: { ...ASSESSED, totalScore: 15, level: 'socially_active' },
    });
    renderAt('/person/return-to-active#handle-one');

    expect(
      await screen.findByText(/ยังไม่มีผลประเมินที่เป็นเหตุให้อยู่ในทะเบียน จึงต้องประเมินใหม่/),
    ).toBeVisible();
    expect(screen.queryByRole('radio', { name: 'ประเมินใหม่' })).toBeNull();
    await type('เหตุผล', 'กลับมาอยู่บ้าน');
    await press('บันทึกการกลับเข้าทะเบียน');
    expect(screen.getByRole('alert')).toHaveTextContent('คะแนน ADL รวม: ยังไม่ได้กรอก');

    await type('คะแนน ADL รวม', '15');
    expect(screen.getByText('ผลนี้ยังไม่มีเหตุให้กลับเข้าทะเบียน')).toBeVisible();
    expect(saves(calls)).toEqual([]);
  });

  it('lets a temporary reason of a Module explain the return', async () => {
    returning(UNIT_STAFF, {
      ...STILL_HERE,
      adl: { state: 'not_assessed' },
      temporaryReasonStands: true,
    });
    renderAt('/person/return-to-active#handle-one');
    expect(await screen.findByText(/มีเหตุผลชั่วคราวจากโมดูลอื่นอยู่แล้ว/)).toBeVisible();
    expect(screen.queryByLabelText('คะแนน ADL รวม')).toBeNull();
  });

  it.each([
    ['NO_REGISTRY_REASON', 422, 'ผลการประเมินนี้ยังไม่มีเหตุให้อยู่ในทะเบียน'],
    ['ALREADY_ACTIVE', 409, 'สถานะของคนนี้เป็น “อยู่ในทะเบียน” แล้ว'],
  ])('says why it was refused (%s)', async (code, status, why) => {
    returning(UNIT_STAFF, STILL_HERE, () => refusal(code, status));
    renderAt('/person/return-to-active#handle-one');
    await type('เหตุผล', 'กลับมา');
    await press('บันทึกการกลับเข้าทะเบียน');
    expect(await screen.findByText(why)).toBeVisible();
  });

  it('opens only where it is offered, and says for whom', async () => {
    serve(UNIT_STAFF, () => ALIVE);
    renderAt('/person/return-to-active#handle-one');
    expect(await heading('เปิดหน้านี้ไม่ได้')).toBeVisible();
    expect(
      screen.getByText('การกลับเข้าทะเบียนเริ่มได้จากหน้าบุคคลของคนที่ย้ายออกหรือพักทะเบียนเท่านั้น'),
    ).toBeVisible();
  });
});
