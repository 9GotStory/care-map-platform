import { onlineManager } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DHO, EVENT, LIST, listing, NOBODY, renderAt, UNIT } from '@/test/flood-list';

/**
 * Adding a Person found during a Flood Event (#34; Spec #2 stories 67–73), with the API faked
 * at the fetch boundary, for presentation rules only. Synthetic Data only (ADR-0018).
 */

const EVENT_API = '/api/modules/flood/events/e-1';
const FORM = `${EVENT_API}/enrollment-form`;
const ENROL = `${EVENT_API}/emergency-enrollments`;
const REGISTER = `${EVENT_API}/found-people`;
const SEARCH = '/api/modules/registry/people/search';
const ADD_PAGE = '/flood/events/e-1/add-person';

const OPTIONS = {
  subdistricts: [
    {
      code: '990101',
      name: 'สมมติหนึ่ง',
      villages: [
        { code: '99010101', villageNumber: 1, name: 'บ้านสมมติเหนือ' },
        { code: '99010102', villageNumber: 2, name: 'บ้านสมมติดอน' },
      ],
    },
    {
      code: '990102',
      name: 'สมมติสอง',
      villages: [{ code: '99010201', villageNumber: 1, name: 'บ้านสมมติไกล' }],
    },
  ],
  serviceUnits: [{ serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.สมมติ', kind: 'other' }],
};

const FOUND = {
  handle: 'h-found',
  fullName: 'นางพบแล้ว สมมุติ',
  age: { years: 71, basis: 'year' },
  houseNumber: '9/2',
  village: { code: '99010101', villageNumber: 1, name: 'บ้านสมมติเหนือ' },
  responsibleUnit: { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.สมมติ' },
  registrationStatus: 'active',
  vitalStatus: 'alive',
};

interface Call {
  method: string;
  path: string;
  body: unknown;
}
type Answers = Record<string, (call: Call) => Response | Promise<Response>>;

const refuse = (status: number, code: string, details?: unknown) =>
  Response.json({ error: { code, message: 'x', ...(details ? { details } : {}) } }, { status });

/** Fakes the API, with these answers in place of the usual, and keeps every request. */
function serve(session: unknown, answers: Answers = {}) {
  const calls: Call[] = [];
  const usual: Answers = {
    '/api/me': () => Response.json(session),
    '/api/open-events': () => Response.json({ entries: [], incomplete: false }),
    '/api/modules/registry/registration-options': () => Response.json(OPTIONS),
    [LIST]: () => Response.json(listing({ mayEnrolInEmergency: true })),
    [FORM]: () =>
      Response.json({
        event: { eventId: 'e-1', name: EVENT.name },
        villageCodes: ['99010101'],
        choosesUnit: false,
      }),
    [SEARCH]: () => Response.json({ people: [FOUND], hasMore: false }),
    ...answers,
  };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : String(input),
      'https://caremap.test',
    );
    const body: unknown = init?.body ? JSON.parse(String(init.body)) : undefined;
    const call = { method: init?.method ?? 'GET', path: url.pathname, body };
    calls.push(call);
    return usual[url.pathname]?.(call) ?? refuse(404, 'NOT_FOUND');
  });
  return calls;
}

/** The form as an Event Coordinator gets it. */
const COORDINATORS_FORM = {
  [FORM]: () =>
    Response.json({
      event: { eventId: 'e-1', name: EVENT.name },
      villageCodes: ['99010101'],
      choosesUnit: true,
    }),
};

/** An answer that comes only when the test lets it. */
function held(answer: () => Response) {
  let release = () => {};
  const waiting = new Promise<void>((resolve) => (release = resolve));
  return { answer: () => waiting.then(answer), release: () => release() };
}

const sentTo = (calls: Call[], path: string) => calls.filter((call) => call.path === path);

async function lookFor(user: UserEvent, name = 'นางพบแล้ว') {
  await user.type(await screen.findByLabelText('ชื่อ-สกุล'), name);
  await user.click(screen.getByRole('button', { name: 'ค้นหา' }));
}

beforeEach(() => {
  // The test DOM has no layout to scroll.
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
});

describe('where adding someone begins', () => {
  it('leads from the list to its own page, which names the event', async () => {
    serve(UNIT);
    const user = userEvent.setup();
    renderAt();

    await user.click(await screen.findByRole('link', { name: 'เพิ่มคนที่พบ' }));

    expect(await screen.findByRole('heading', { name: 'เพิ่มคนที่พบ', level: 1 })).toBeVisible();
    expect(await screen.findByRole('link', { name: `‹ ${EVENT.name}` })).toHaveAttribute(
      'href',
      '/flood/events/e-1',
    );
    expect(screen.getByTestId('address')).toHaveTextContent(ADD_PAGE);
  });

  it('is offered on an empty list too, where someone found is missing the most', async () => {
    serve(UNIT, {
      [LIST]: () =>
        Response.json(
          listing({ people: [], total: 0, statusCounts: NOBODY, mayEnrolInEmergency: true }),
        ),
    });
    renderAt();

    expect(await screen.findByText('ยังไม่มีคนในรายชื่อนี้')).toBeVisible();
    expect(screen.getByRole('link', { name: 'เพิ่มคนที่พบ' })).toBeVisible();
  });

  it('is not offered to whoever the server says may not', async () => {
    serve(DHO, { [LIST]: () => Response.json(listing({ mayEnrolInEmergency: false })) });
    renderAt();

    expect(await screen.findByRole('heading', { name: 'รายชื่อ' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'เพิ่มคนที่พบ' })).toBeNull();
  });

  it.each([
    [403, 'FORBIDDEN', 'เฉพาะเจ้าหน้าที่หน่วยบริการและผู้ประสานเหตุการณ์ภัยเพิ่มคนเข้ารายชื่อได้'],
    [409, 'EVENT_CLOSED', 'เหตุการณ์นี้ปิดแล้ว จึงเพิ่มคนเข้ารายชื่อไม่ได้'],
    [404, 'EVENT_NOT_FOUND', 'ไม่พบเหตุการณ์น้ำท่วมนี้'],
  ])('says why the page cannot be used (%i %s)', async (status, code, said) => {
    serve(UNIT, { [FORM]: () => refuse(status, code) });
    renderAt(ADD_PAGE);

    expect(await screen.findByText(said)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'ค้นหา' })).toBeNull();
  });
});

describe('adding a Person already in the registry (Spec #2 stories 67, 72)', () => {
  it('looks for them first, adds the one found, and says whom on the list', async () => {
    const calls = serve(UNIT, {
      [ENROL]: () => Response.json({ enrolled: true }, { status: 201 }),
    });
    const user = userEvent.setup();
    renderAt(ADD_PAGE);
    await lookFor(user);

    const found = await screen.findByRole('region', { name: 'พบ 1 คนที่ใกล้เคียง' });
    const add = within(found).getByRole('button', { name: 'เพิ่มเข้ารายชื่อ' });
    expect(add).toHaveAccessibleDescription(FOUND.fullName);
    await user.click(add);

    const said = await screen.findByText(`เพิ่ม ${FOUND.fullName} เข้ารายชื่อแล้ว`);
    await waitFor(() => expect(said.closest('[role="status"]')).toHaveFocus());
    expect(screen.getByTestId('address')).toHaveTextContent('/flood/events/e-1');
    expect(screen.getByRole('link', { name: 'เปิดหน้าบุคคล' })).toHaveAttribute(
      'href',
      '/person#h-found',
    );
    expect(sentTo(calls, ENROL)).toEqual([
      { method: 'POST', path: ENROL, body: { person: 'h-found' } },
    ]);
  });

  it('says whom only once: not when the list is opened again', async () => {
    serve(UNIT, { [ENROL]: () => Response.json({ enrolled: true }, { status: 201 }) });
    const user = userEvent.setup();
    renderAt(ADD_PAGE);
    await lookFor(user);
    await user.click(await screen.findByRole('button', { name: 'เพิ่มเข้ารายชื่อ' }));
    await screen.findByText(/เข้ารายชื่อแล้ว/);

    await user.click(await screen.findByRole('link', { name: 'เพิ่มคนที่พบ' }));
    await user.click(await screen.findByRole('link', { name: `‹ ${EVENT.name}` }));

    expect(await screen.findByRole('heading', { name: 'รายชื่อ' })).toBeVisible();
    expect(screen.queryByText(/เข้ารายชื่อแล้ว/)).toBeNull();
  });

  const ANOTHER = { ...FOUND, handle: 'h-another', fullName: 'นายคนอื่น สมมุติ' };
  const itemOf = async (name: string) => {
    const items = await screen.findAllByRole('listitem');
    return within(items.find((item) => item.textContent.includes(name))!);
  };

  it.each([
    [409, 'OUTSIDE_AREA', /นอกพื้นที่ของเหตุการณ์/],
    [409, 'NO_PRIMARY_RESIDENCE', /ยังไม่มีที่อยู่ในทะเบียน/],
    [409, 'EVENT_CLOSED', /เหตุการณ์นี้ปิดแล้ว/],
    [404, 'PERSON_NOT_FOUND', /ไม่พบคนนี้ในความดูแลของคุณแล้ว/],
  ])('says why beside whoever cannot be added (%i %s)', async (status, code, said) => {
    serve(UNIT, {
      [SEARCH]: () => Response.json({ people: [FOUND, ANOTHER], hasMore: false }),
      [ENROL]: () => refuse(status, code),
    });
    const user = userEvent.setup();
    renderAt(ADD_PAGE);
    await lookFor(user);

    await user.click((await itemOf(FOUND.fullName)).getByRole('button', { name: 'เพิ่มเข้ารายชื่อ' }));

    const told = await (await itemOf(FOUND.fullName)).findByRole('group', { name: 'ยังไม่ได้เพิ่ม' });
    expect(told).toHaveTextContent(said);
    await waitFor(() => expect(told).toHaveFocus());
    expect((await itemOf(ANOTHER.fullName)).queryByRole('group')).toBeNull();
    expect(screen.getByTestId('address')).toHaveTextContent(ADD_PAGE);
  });

  it('says plainly, and not as a failure, that someone is on the list already', async () => {
    serve(UNIT, { [ENROL]: () => refuse(409, 'ALREADY_ON_LIST') });
    const user = userEvent.setup();
    renderAt(ADD_PAGE);
    await lookFor(user);

    await user.click(await screen.findByRole('button', { name: 'เพิ่มเข้ารายชื่อ' }));

    const told = await screen.findByRole('group', { name: 'อยู่ในรายชื่อนี้แล้ว' });
    expect(told).toHaveTextContent('ไม่ต้องเพิ่มอีก');
    await waitFor(() => expect(told).toHaveFocus());
    expect(screen.queryByText('ยังไม่ได้เพิ่ม')).toBeNull();
  });

  it('says that it may have been done when no answer came, and where to look', async () => {
    serve(UNIT, { [ENROL]: () => Promise.reject(new TypeError('offline')) });
    const user = userEvent.setup();
    renderAt(ADD_PAGE);
    await lookFor(user);

    await user.click(await screen.findByRole('button', { name: 'เพิ่มเข้ารายชื่อ' }));

    expect(await screen.findByRole('group', { name: 'ยังไม่แน่ใจว่าเพิ่มแล้ว' })).toHaveTextContent(
      'ดูในรายชื่อของเหตุการณ์ก่อนเพิ่มอีกครั้ง',
    );
  });

  it('does not keep the save to send later when there is no signal', async () => {
    const calls = serve(UNIT, { [ENROL]: () => Promise.reject(new TypeError('offline')) });
    const user = userEvent.setup();
    renderAt(ADD_PAGE);
    await lookFor(user);
    const add = await screen.findByRole('button', { name: 'เพิ่มเข้ารายชื่อ' });
    onlineManager.setOnline(false);

    await user.click(add);

    expect(await screen.findByRole('group', { name: 'ยังไม่แน่ใจว่าเพิ่มแล้ว' })).toBeVisible();
    expect(sentTo(calls, ENROL)).toHaveLength(1);
  });

  it.each([
    ['no answer came', () => Promise.reject(new TypeError('offline')), 'ยังไม่แน่ใจว่าเพิ่มแล้ว'],
    ['they are on it already', () => refuse(409, 'ALREADY_ON_LIST'), 'อยู่ในรายชื่อนี้แล้ว'],
  ])('reads the list afresh for whoever goes to look when %s', async (_label, answer, told) => {
    const calls = serve(UNIT, { [ENROL]: answer });
    const user = userEvent.setup();
    // As in the app, a list read a moment ago is not read again by itself.
    renderAt().setDefaultOptions({ queries: { retry: false, staleTime: Infinity } });
    await user.click(await screen.findByRole('link', { name: 'เพิ่มคนที่พบ' }));
    await lookFor(user);
    await user.click(await screen.findByRole('button', { name: 'เพิ่มเข้ารายชื่อ' }));
    await screen.findByRole('group', { name: told });
    const before = sentTo(calls, LIST).length;

    await user.click(screen.getByRole('link', { name: `‹ ${EVENT.name}` }));

    await screen.findByRole('heading', { name: 'รายชื่อ' });
    await waitFor(() => expect(sentTo(calls, LIST).length).toBeGreaterThan(before));
  });

  it('leaves whoever went to another page meanwhile where they are', async () => {
    const enrolling = held(() => Response.json({ enrolled: true }, { status: 201 }));
    serve(UNIT, { [ENROL]: enrolling.answer });
    const user = userEvent.setup();
    const queryClient = renderAt(ADD_PAGE);
    await lookFor(user);
    await user.click(await screen.findByRole('button', { name: 'เพิ่มเข้ารายชื่อ' }));
    await user.click(screen.getByRole('link', { name: 'คนในความดูแล' }));
    const address = screen.getByTestId('address').textContent;
    expect(address).not.toContain('/flood');

    enrolling.release();

    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(screen.getByTestId('address')).toHaveTextContent(address);
  });

  it.each([
    [{ vitalStatus: 'deceased' }, /เสียชีวิตแล้ว จึงเพิ่มเข้ารายชื่อไม่ได้/],
    [{ registrationStatus: 'registered_in_error' }, /ขึ้นทะเบียนผิดพลาด จึงเพิ่มเข้ารายชื่อไม่ได้/],
  ])('offers no button for whom there is nobody to evacuate (%o)', async (change, said) => {
    serve(UNIT, {
      [SEARCH]: () => Response.json({ people: [{ ...FOUND, ...change }], hasMore: false }),
    });
    const user = userEvent.setup();
    renderAt(ADD_PAGE);
    await lookFor(user);

    expect(await screen.findByText(said)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'เพิ่มเข้ารายชื่อ' })).toBeNull();
  });
});

/** Goes on to the form, with nobody found to be the one. */
async function openForm(user: UserEvent) {
  await lookFor(user, 'นางพบใหม่ สมมุติ');
  await user.click(await screen.findByRole('button', { name: /ลงทะเบียนคนใหม่$/ }));
  await screen.findByRole('heading', { name: 'ข้อมูลของคนใหม่' });
}
/** Fills what the form still asks for. */
async function fillIn(user: UserEvent) {
  await user.click(screen.getByRole('radio', { name: 'หญิง' }));
  const birth = within(screen.getByRole('group', { name: 'ข้อมูลวันเกิด' }));
  await user.click(birth.getByRole('radio', { name: 'ไม่ทราบ' }));
  await user.selectOptions(screen.getByLabelText('ตำบล'), 'สมมติหนึ่ง');
  await user.selectOptions(screen.getByLabelText('หมู่บ้าน'), 'ม.1 บ้านสมมติเหนือ');
  await user.type(screen.getByLabelText('บ้านเลขที่'), '34');
}
/** Stands beside the app in these tests for the browser's own button. */
const BROWSER_BACK = { name: 'back' };
const SAVE_NEW = { name: 'ลงทะเบียนและเพิ่มเข้ารายชื่อ' };
const REGISTERED = {
  nameTitle: 'nang',
  givenName: 'พบใหม่',
  familyName: 'สมมุติ',
  sex: 'female',
  dateOfBirth: { precision: 'unknown' },
  dwelling: { houseNumber: '34', villageCode: '99010101' },
  nationalId: { answer: 'reason', reason: 'not_yet_known' },
};
const optionsOf = (label: string) =>
  within(screen.getByLabelText(label))
    .getAllByRole('option')
    .map((option) => option.textContent);

describe('registering a Person who is not in the registry (Spec #2 stories 69, 70, 73)', () => {
  it('asks for the minimum only, sends it to the event, and says whom on the list', async () => {
    const calls = serve(UNIT, {
      [REGISTER]: () => Response.json({ handle: 'h-new' }, { status: 201 }),
    });
    const user = userEvent.setup();
    renderAt(ADD_PAGE);
    await openForm(user);

    expect(screen.getByLabelText('เหตุที่ยังไม่มีเลข')).toHaveValue('not_yet_known');
    expect(screen.queryByText(/ADL/)).toBeNull();
    await fillIn(user);
    await user.click(screen.getByRole('button', SAVE_NEW));

    expect(await screen.findByText('เพิ่ม นาง พบใหม่ สมมุติ เข้ารายชื่อแล้ว')).toBeVisible();
    expect(screen.getByRole('link', { name: 'เปิดหน้าบุคคล' })).toHaveAttribute(
      'href',
      '/person#h-new',
    );
    expect(sentTo(calls, REGISTER)).toEqual([{ method: 'POST', path: REGISTER, body: REGISTERED }]);
  });

  it('asks before what was typed is lost, but not for what the form begins with (#108)', async () => {
    serve(UNIT);
    const user = userEvent.setup();
    renderAt(ADD_PAGE);
    await openForm(user);
    const back = { name: `‹ ${EVENT.name}` };

    await user.click(screen.getByRole('link', back));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'ออกจากหน้านี้?' })).getByRole('button', {
        name: 'อยู่ต่อ',
      }),
    );
    expect(screen.getByTestId('address')).toHaveTextContent(ADD_PAGE);

    await user.selectOptions(screen.getByLabelText('คำนำหน้า'), 'ไม่ระบุ');
    await user.clear(screen.getByLabelText('ชื่อ'));
    await user.clear(screen.getByLabelText('นามสกุล'));
    expect(screen.getByLabelText('เหตุที่ยังไม่มีเลข')).toHaveValue('not_yet_known');
    await user.click(screen.getByRole('link', back));

    expect(await screen.findByRole('heading', { name: 'รายชื่อ' })).toBeVisible();
  });

  it("offers only the villages of the event's area", async () => {
    serve(UNIT);
    const user = userEvent.setup();
    renderAt(ADD_PAGE);
    await openForm(user);

    expect(optionsOf('ตำบล')).toEqual(['เลือกตำบล', 'สมมติหนึ่ง']);
    await user.selectOptions(screen.getByLabelText('ตำบล'), 'สมมติหนึ่ง');
    expect(optionsOf('หมู่บ้าน')).toEqual(['เลือกหมู่บ้าน', 'ม.1 บ้านสมมติเหนือ']);
  });

  it('looks for someone in any village, but registers nobody outside the area', async () => {
    serve(UNIT);
    const user = userEvent.setup();
    renderAt(ADD_PAGE);
    await screen.findByLabelText('ชื่อ-สกุล');
    expect(optionsOf('ตำบล')).toEqual(['เลือกตำบล', 'สมมติหนึ่ง', 'สมมติสอง']);
    await user.selectOptions(screen.getByLabelText('ตำบล'), 'สมมติสอง');
    await user.selectOptions(screen.getByLabelText('หมู่บ้าน'), 'ม.1 บ้านสมมติไกล');

    await openForm(user);

    expect(optionsOf('ตำบล')).toEqual(['เลือกตำบล', 'สมมติหนึ่ง']);
    expect(screen.getByLabelText('ตำบล')).toHaveValue('');
    await fillIn(user);
    expect(screen.getByLabelText('หมู่บ้าน')).toHaveValue('99010101');
  });

  it('does not keep the registration to send later when there is no signal', async () => {
    const calls = serve(UNIT, { [REGISTER]: () => Promise.reject(new TypeError('offline')) });
    const user = userEvent.setup();
    renderAt(ADD_PAGE);
    await openForm(user);
    await fillIn(user);
    onlineManager.setOnline(false);

    await user.click(screen.getByRole('button', SAVE_NEW));

    expect(await screen.findByRole('group', { name: 'ยังไม่แน่ใจว่าบันทึกแล้ว' })).toBeVisible();
    expect(sentTo(calls, REGISTER)).toHaveLength(1);
  });

  it('adds nobody else while the registration is being saved', async () => {
    const registering = held(() => Response.json({ handle: 'h-new' }, { status: 201 }));
    const calls = serve(UNIT, { [REGISTER]: registering.answer });
    const user = userEvent.setup();
    renderAt(ADD_PAGE);
    await openForm(user);
    await fillIn(user);
    await user.click(screen.getByRole('button', SAVE_NEW));
    // The browser's Back leads to the search, whose answer still stands there.
    await user.click(screen.getByRole('button', BROWSER_BACK));

    const add = screen.getByRole('button', { name: 'เพิ่มเข้ารายชื่อ' });
    expect(add).toHaveAttribute('aria-disabled', 'true');
    expect(sentTo(calls, ENROL)).toEqual([]);
    registering.release();
    expect(await screen.findByText(/เข้ารายชื่อแล้ว/)).toBeVisible();
  });

  it('registers for their own unit whoever is in both roles and no coordinator', async () => {
    const both = { ...UNIT, roles: [...UNIT.roles, ...DHO.roles] };
    const calls = serve(both, {
      [REGISTER]: () => Response.json({ handle: 'h-new' }, { status: 201 }),
    });
    const user = userEvent.setup();
    renderAt(ADD_PAGE);
    await openForm(user);
    await fillIn(user);

    expect(screen.queryByLabelText(/หน่วยบริการ/)).toBeNull();
    await user.click(screen.getByRole('button', SAVE_NEW));

    expect(await screen.findByText(/เข้ารายชื่อแล้ว/)).toBeVisible();
    expect(sentTo(calls, REGISTER)).toMatchObject([{ body: REGISTERED }]);
  });

  it('asks an Event Coordinator whose the new Person is, for nobody is given a default unit', async () => {
    const calls = serve(DHO, COORDINATORS_FORM);
    const user = userEvent.setup();
    renderAt(ADD_PAGE);
    await openForm(user);
    await fillIn(user);

    await user.click(screen.getByRole('button', SAVE_NEW));

    expect(await screen.findByRole('link', { name: /หน่วยบริการหลักที่รับผิดชอบ/ })).toBeVisible();
    expect(sentTo(calls, REGISTER)).toEqual([]);
  });

  it.each([
    [409, 'EVENT_CLOSED', /เหตุการณ์นี้ปิดแล้ว/],
    [404, 'DWELLING_NOT_FOUND', /ไม่พบบ้านที่เลือกแล้ว/],
  ])(
    'says why nobody was registered, and keeps what was typed (%i %s)',
    async (status, code, said) => {
      serve(UNIT, { [REGISTER]: () => refuse(status, code) });
      const user = userEvent.setup();
      renderAt(ADD_PAGE);
      await openForm(user);
      await fillIn(user);

      await user.click(screen.getByRole('button', SAVE_NEW));

      expect(await screen.findByRole('group', { name: 'ยังไม่ได้บันทึก' })).toHaveTextContent(said);
      expect(screen.getByLabelText('บ้านเลขที่')).toHaveValue('34');
    },
  );
});

describe('someone new who may be in the registry already (Spec #2 story 68)', () => {
  const SEEN = {
    people: [{ ...FOUND, handle: 'h-twin', fullName: 'นางพบใหม่ สมมุติ' }],
    elsewhere: [{ kind: 'unit', serviceUnitId: 'SU-SYN-02', name: 'รพ.สต.อื่นสมมติ' }],
    seen: 'seen-1',
  };
  async function stopped(user: UserEvent) {
    renderAt(ADD_PAGE);
    await openForm(user);
    await fillIn(user);
    await user.click(screen.getByRole('button', SAVE_NEW));
    return within(await screen.findByRole('group', { name: 'อาจมีคนนี้ในทะเบียนแล้ว' }));
  }

  it('is added from the warning when they are the one, with nobody registered twice', async () => {
    const calls = serve(UNIT, {
      [REGISTER]: () => refuse(409, 'POSSIBLE_DUPLICATE', SEEN),
      [ENROL]: () => Response.json({ enrolled: true }, { status: 201 }),
    });
    const user = userEvent.setup();

    const warning = await stopped(user);
    // Of a match at another unit, only the unit.
    expect(warning.getByText(/อาจมีคนนี้อยู่ที่ รพ.สต.อื่นสมมติ/)).toBeVisible();
    await user.click(warning.getByRole('button', { name: 'เพิ่มเข้ารายชื่อ' }));

    expect(await screen.findByText(/เข้ารายชื่อแล้ว/)).toBeVisible();
    expect(sentTo(calls, ENROL)).toMatchObject([{ body: { person: 'h-twin' } }]);
    expect(sentTo(calls, REGISTER)).toHaveLength(1);
  });

  it('is registered anyway when they are not, with what was shown said to be seen', async () => {
    const calls = serve(UNIT, {
      [REGISTER]: ({ body }) =>
        (body as { registerAnyway?: object }).registerAnyway
          ? Response.json({ handle: 'h-new' }, { status: 201 })
          : refuse(409, 'POSSIBLE_DUPLICATE', SEEN),
    });
    const user = userEvent.setup();

    const warning = await stopped(user);
    await user.click(warning.getByRole('button', { name: 'ลงทะเบียนต่อ และส่งให้ สสอ. ตรวจ' }));

    expect(await screen.findByText(/เข้ารายชื่อแล้ว/)).toBeVisible();
    expect(sentTo(calls, REGISTER).at(-1)?.body).toEqual({
      ...REGISTERED,
      registerAnyway: { seen: 'seen-1' },
    });
  });

  const ANYWAY = { name: 'ลงทะเบียนต่อ และส่งให้ สสอ. ตรวจ' };
  const ADD = { name: 'เพิ่มเข้ารายชื่อ' };
  it.each([
    ['added, they are not registered too', ADD, ANYWAY],
    ['registered anyway, the one shown is not added too', ANYWAY, ADD],
  ])('while being %s', async (_label, pressed, other) => {
    const saving = held(() => Response.json({ handle: 'h-new', enrolled: true }, { status: 201 }));
    const calls = serve(UNIT, {
      [REGISTER]: ({ body }) =>
        (body as { registerAnyway?: object }).registerAnyway
          ? saving.answer()
          : refuse(409, 'POSSIBLE_DUPLICATE', SEEN),
      [ENROL]: saving.answer,
    });
    const user = userEvent.setup();
    const warning = await stopped(user);

    await user.click(warning.getByRole('button', pressed));
    const refusing = warning.getByRole('button', other);
    expect(refusing).toHaveAttribute('aria-disabled', 'true');
    await user.click(refusing);

    saving.release();
    expect(await screen.findByText(/เข้ารายชื่อแล้ว/)).toBeVisible();
    // The first registration was refused; after it, only what was pressed first.
    expect(sentTo(calls, ENROL).length + sentTo(calls, REGISTER).length).toBe(2);
  });
});
