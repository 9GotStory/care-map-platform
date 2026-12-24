import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { BrowserRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { peoplePage } from '@/test/people-page';

/**
 * Leaving the registration form with what was typed not saved (#108), with the API faked at
 * the fetch boundary, on the browser's own address and history. Synthetic Data only.
 */

const PEOPLE = '/api/modules/registry/people';

const FOUND = {
  handle: 'handle-found',
  fullName: 'นางบัวเรียน สมมุติ',
  age: { years: 78, basis: 'year' },
  houseNumber: '12/1',
  village: { code: '99010101', villageNumber: 1, name: 'บ้านทดสอบเหนือ' },
  responsibleUnit: { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง' },
  registrationStatus: 'active',
  vitalStatus: 'alive',
};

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

/** Fakes the API; a search finds these people, and a registration gets this answer. */
function serve(people: object[] = [], registered?: () => Promise<Response>) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : String(input),
      'https://caremap.test',
    );
    const method = input instanceof Request ? input.method : (init?.method ?? 'GET');
    switch (`${method} ${url.pathname}`) {
      case 'GET /api/me':
        return Response.json({
          permissionSets: [],
          syntheticDataLabel: true,
          activatedModules: ['registry'],
          user: { userId: 'u-leave', displayName: 'สมศรี ทดสอบ' },
          roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
        });
      case 'GET /api/modules/registry/registration-options':
        return Response.json(OPTIONS);
      case `POST ${PEOPLE}/search`:
        return Response.json({ people, hasMore: false });
      case `GET ${PEOPLE}`:
        return Response.json(peoplePage([]));
      default:
        if (registered && method === 'POST' && url.pathname === PEOPLE) return registered();
        return Response.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 });
    }
  });
}

function renderApp() {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>,
  );
}

/** Opens the form as someone does: a search, then registering whoever was not found. */
async function openForm(user: UserEvent) {
  await user.type(await screen.findByLabelText('ชื่อ-สกุล'), 'นางสมมติ ทดสอบ');
  await user.click(screen.getByRole('button', { name: 'ค้นหา' }));
  await user.click(await screen.findByRole('button', { name: /ลงทะเบียนคนใหม่$/ }));
}

/** Opens the form, fills the rest of the minimum and presses save. */
async function fillAndSave(user: UserEvent) {
  await openForm(user);
  await user.click(screen.getByRole('radio', { name: 'หญิง' }));
  const birth = within(screen.getByRole('group', { name: 'ข้อมูลวันเกิด' }));
  await user.click(birth.getByRole('radio', { name: 'ไม่ทราบ' }));
  await user.selectOptions(screen.getByLabelText('เหตุที่ยังไม่มีเลข'), 'ไม่มีบัตรประชาชน');
  await user.selectOptions(screen.getByLabelText('ตำบล'), 'ตำบลสมมติหนึ่ง');
  await user.selectOptions(screen.getByLabelText('หมู่บ้าน'), 'ม.1 บ้านทดสอบเหนือ');
  await user.type(screen.getByLabelText('บ้านเลขที่'), '12/1');
  await user.type(screen.getByLabelText('คะแนน ADL รวม'), '3');
  const assessed = within(screen.getByRole('group', { name: 'วันที่ประเมิน' }));
  await user.type(assessed.getByLabelText('วัน'), '12');
  await user.selectOptions(assessed.getByLabelText('เดือน'), 'ธันวาคม');
  await user.type(assessed.getByLabelText('ปี (พ.ศ.)'), '2569');
  await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));
}

const ASKED = { name: 'ออกจากหน้านี้?' };
const STAY = { name: 'อยู่ต่อ' };
const LEAVE = { name: 'ออกโดยไม่บันทึก' };
const CANCEL = { name: 'ยกเลิก' };
const onPeopleList = () => screen.findByRole('heading', { name: 'คนในความดูแล', level: 1 });

beforeEach(() => {
  window.history.pushState(null, '', '/people/new');
});
afterEach(() => {
  notifyManager.setScheduler((told) => setTimeout(told, 0));
  vi.restoreAllMocks();
});

describe('leaving the registration form with something typed (#108)', () => {
  it('asks first, and leaves without saving once told to', async () => {
    serve();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.type(screen.getByLabelText('ชื่อ'), 'ก');

    await user.click(screen.getByRole('link', CANCEL));

    const asked = await screen.findByRole('dialog', ASKED);
    expect(asked).toHaveAccessibleDescription('ข้อมูลที่กรอกไว้ยังไม่ได้บันทึกและจะหายไป');
    expect(window.location.pathname).toBe('/people/new');
    expect(screen.getByLabelText('ชื่อ')).toHaveValue('สมมติก');

    await user.click(within(asked).getByRole('button', LEAVE));

    expect(await onPeopleList()).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('leaves at once while nobody is being registered yet', async () => {
    serve();
    const user = userEvent.setup();
    renderApp();
    await user.type(await screen.findByLabelText('ชื่อ-สกุล'), 'นางสมมติ');

    await user.click(screen.getByRole('link', { name: '‹ คนในความดูแล' }));

    expect(await onPeopleList()).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('leaves at once when what was filled in has been emptied again', async () => {
    serve();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.selectOptions(screen.getByLabelText('คำนำหน้า'), 'ไม่ระบุ');
    await user.clear(screen.getByLabelText('ชื่อ'));
    await user.clear(screen.getByLabelText('นามสกุล'));

    await user.click(screen.getByRole('link', CANCEL));

    expect(await onPeopleList()).toBeVisible();
  });

  it.each([
    ['“อยู่ต่อ”', (user: UserEvent) => user.click(screen.getByRole('button', STAY))],
    ['Escape', (user: UserEvent) => user.keyboard('{Escape}')],
  ])('stays on %s, with everything kept and the keyboard back where it was', async (_by, stay) => {
    serve();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.click(screen.getByRole('link', CANCEL));
    await screen.findByRole('dialog', ASKED);
    expect(screen.getByRole('button', STAY)).toHaveFocus();

    await stay(user);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('link', CANCEL)).toHaveFocus();
    expect(screen.getByLabelText('ชื่อ')).toHaveValue('สมมติ');
    // The next way out is asked about like the first.
    await user.click(screen.getByRole('link', CANCEL));
    expect(await screen.findByRole('dialog', ASKED)).toBeVisible();
  });

  it('does not ask about a link that leaves this page open', async () => {
    serve([FOUND]);
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.click(screen.getByRole('button', { name: '‹ กลับไปค้นหา' }));
    // Where a click opens a new tab, the test DOM has none to open: only the asking is told.
    await user.click(await screen.findByRole('link', { name: /ในแท็บใหม่$/ }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.keyboard('{Control>}');
    await user.click(screen.getByRole('link', { name: '‹ คนในความดูแล' }));
    await user.keyboard('{/Control}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(window.location.pathname).toBe('/people/new');
  });

  it('does not ask about a link to a field of the form itself', async () => {
    serve();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));

    await user.click(screen.getByRole('link', { name: /^เหตุที่ยังไม่มีเลข/ }));

    expect(screen.getByLabelText('เหตุที่ยังไม่มีเลข')).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  /** Whether the browser would ask before it reloads or closes the tab. */
  const browserAsks = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

  it('has the browser ask before a reload or a closed tab, only while something is typed', async () => {
    serve();
    const user = userEvent.setup();
    renderApp();
    await screen.findByLabelText('ชื่อ-สกุล');
    expect(browserAsks()).toBe(false);

    await openForm(user);
    expect(browserAsks()).toBe(true);

    await user.click(screen.getByRole('link', CANCEL));
    await user.click(await screen.findByRole('button', LEAVE));
    await onPeopleList();
    expect(browserAsks()).toBe(false);
  });

  it("asks on the browser's own Back out of the page, not on the one to the search", async () => {
    serve();
    window.history.pushState(null, '', '/people');
    const user = userEvent.setup();
    renderApp();
    await user.click(await screen.findByRole('link', { name: 'ลงทะเบียนคนใหม่' }));
    await openForm(user);
    await user.type(screen.getByLabelText('บ้านเลขที่'), '99/1');

    window.history.back();
    const returning = { name: 'กลับไปที่แบบฟอร์มที่กรอกไว้' };
    expect(await screen.findByRole('button', returning)).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    window.history.back();
    await user.click(await screen.findByRole('button', STAY));
    await waitFor(() => expect(window.location.pathname).toBe('/people/new'));
    await user.click(screen.getByRole('button', returning));
    expect(screen.getByLabelText('บ้านเลขที่')).toHaveValue('99/1');

    window.history.back();
    await screen.findByRole('button', returning);
    window.history.back();
    await user.click(await screen.findByRole('button', LEAVE));
    expect(await onPeopleList()).toBeVisible();
    expect(window.location.pathname).toBe('/people');
  });

  it('keeps whoever stays, on a Back that comes before the form is drawn', async () => {
    serve();
    window.history.pushState(null, '', '/people');
    const user = userEvent.setup();
    renderApp();
    await user.click(await screen.findByRole('link', { name: 'ลงทะเบียนคนใหม่' }));
    await openForm(user);
    window.history.back();
    const returning = await screen.findByRole('button', { name: 'กลับไปที่แบบฟอร์มที่กรอกไว้' });
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    // Outside what the test library waits for, and with the page kept busy, the browser has
    // gone back before React draws the form.
    returning.click();
    window.history.go(-2);
    // A browser takes a moment to go where it is sent, and React draws the form meanwhile.
    const go = window.history.go.bind(window.history);
    vi.spyOn(window.history, 'go').mockImplementation((delta) => void setTimeout(go, 50, delta));
    const start = performance.now();
    while (performance.now() - start < 20);

    await user.click(await screen.findByRole('button', STAY));
    await act(() => wait(300));
    expect(window.location.pathname).toBe('/people/new');
    expect(screen.getByRole('heading', { name: 'ลงทะเบียนคนใหม่', level: 1 })).toBeVisible();
  });

  it('says nothing more once the registration is saved', async () => {
    serve([], () => Promise.resolve(Response.json({ handle: 'handle-new' }, { status: 201 })));
    const user = userEvent.setup();
    renderApp();
    await fillAndSave(user);

    await waitFor(() => expect(window.location.pathname).toBe('/person'));
    // The address changes a moment before the page is drawn.
    await waitFor(() => expect(browserAsks()).toBe(false));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(
      within(screen.getByRole('navigation')).getByRole('link', { name: 'คนในความดูแล' }),
    );
    expect(await onPeopleList()).toBeVisible();
  });

  it('never says that nothing was saved when the save is answered while it asks', async () => {
    let answer: (response: Response) => void = () => undefined;
    serve([], () => new Promise((resolve) => (answer = resolve)));
    const user = userEvent.setup();
    renderApp();
    await fillAndSave(user);
    await user.click(screen.getByRole('link', CANCEL));
    const asked = await screen.findByRole('dialog', ASKED);

    // The form hears of the answer before the next page is drawn, as on a slow phone.
    notifyManager.setScheduler(queueMicrotask);
    answer(Response.json({ handle: 'handle-new' }, { status: 201 }));

    await waitFor(() => expect(asked).not.toBeInTheDocument());
    // Taken off the page, it still holds the last it said.
    expect(asked).toHaveTextContent('กำลังบันทึกอยู่');
    await waitFor(() => expect(window.location.pathname).toBe('/person'));
  });

  const refused = () =>
    Response.json({ error: { code: 'AUDIT_UNAVAILABLE', message: 'x' } }, { status: 503 });
  const UNSURE = 'ยังไม่แน่ใจว่าบันทึกแล้ว ถ้าออกตอนนี้ ให้ตรวจในรายการก่อนลงทะเบียนอีกครั้ง';

  it.each([
    [
      'says to wait for a save under way',
      () => new Promise<Response>(() => undefined),
      () => screen.findByRole('button', { name: 'กำลังบันทึก…' }),
      'กำลังบันทึกอยู่ รอสักครู่เพื่อดูว่าบันทึกสำเร็จหรือไม่',
      'ออกจากหน้านี้',
    ],
    [
      'says to look first after a save that got no answer',
      () => Promise.reject(new TypeError('offline')),
      () => screen.findByRole('group', { name: 'ยังไม่แน่ใจว่าบันทึกแล้ว' }),
      UNSURE,
      'ออกจากหน้านี้',
    ],
    [
      'says nothing was saved after a refused save',
      () => Promise.resolve(refused()),
      () => screen.findByRole('group', { name: 'ยังไม่ได้บันทึก' }),
      'ข้อมูลที่กรอกไว้ยังไม่ได้บันทึกและจะหายไป',
      'ออกโดยไม่บันทึก',
    ],
  ])('%s', async (_says, answer, told, lost, leave) => {
    serve([], answer);
    const user = userEvent.setup();
    renderApp();
    await fillAndSave(user);
    await told();

    await user.click(screen.getByRole('link', CANCEL));

    const asked = await screen.findByRole('dialog', ASKED);
    expect(asked).toHaveAccessibleDescription(lost);
    await user.click(within(asked).getByRole('button', { name: leave }));
    expect(await onPeopleList()).toBeVisible();
  });

  it('stays unsure of a save that got no answer, whatever is pressed after it', async () => {
    const answers = [
      () => Promise.reject(new TypeError('offline')),
      () => Promise.resolve(refused()),
    ];
    serve([], () => answers.shift()!());
    const user = userEvent.setup();
    renderApp();
    await fillAndSave(user);
    await screen.findByRole('group', { name: 'ยังไม่แน่ใจว่าบันทึกแล้ว' });
    await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));
    await screen.findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    await user.clear(screen.getByLabelText('ชื่อ'));
    await user.click(screen.getByRole('button', { name: 'บันทึกการลงทะเบียน' }));

    await user.click(screen.getByRole('link', CANCEL));

    expect(await screen.findByRole('dialog', ASKED)).toHaveAccessibleDescription(UNSURE);
  });

  it('asks on a link of the shell too, and carries the Synthetic Data label', async () => {
    serve();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);

    await user.click(
      within(screen.getByRole('navigation')).getByRole('link', { name: 'คนในความดูแล' }),
    );

    const asked = await screen.findByRole('dialog', ASKED);
    expect(within(asked).getByText('ข้อมูลสมมติ')).toBeVisible();
  });

  it('asks in the way a Chromium before 119 knows as well', async () => {
    serve();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    // There, only a value given to the event asks.
    const unload = Object.defineProperty(new Event('beforeunload'), 'returnValue', {
      value: '',
      writable: true,
    });

    window.dispatchEvent(unload);

    expect(unload.returnValue).toBeTruthy();
  });
});
