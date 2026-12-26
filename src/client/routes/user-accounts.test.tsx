import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  done,
  noUsableAccount,
  notSignedIn,
  officeStaff,
  renderApp,
  signedInAs,
  stubApi,
  unitStaff,
} from '@/test/render-app';

const administrator = {
  name: 'สมมติ ผู้ดูแล',
  role: null,
  isSystemAdministrator: true,
  serviceUnit: null,
};

const administratorAccount = {
  ...administrator,
  id: 1,
  email: 'admin@example.com',
  status: 'open',
};
const closedAccount = {
  ...officeStaff,
  id: 2,
  name: 'สมมติ ก่อนใคร',
  email: 'closed@example.com',
  status: 'closed',
};
const staffAccount = { ...officeStaff, id: 3, email: 'office@example.com', status: 'open' };

const unitAccount = { ...unitStaff, id: 4, email: 'unit@example.com', status: 'open' };

const units = () =>
  Response.json([
    { code: 'U1', name: 'รพ.สต.สมมติหนึ่ง' },
    { code: 'U2', name: 'รพ.สมมติ' },
  ]);

const accounts =
  (...list: object[]) =>
  () =>
    Response.json(list);

const allAccounts = accounts(administratorAccount, closedAccount, staffAccount);

function refusedBecause(message: string) {
  return () => Response.json({ error: { code: 'REFUSED', message } }, { status: 409 });
}

/** What was sent to the API by the one request of this method. */
function sent(fetch: ReturnType<typeof stubApi>, method: string) {
  const calls = fetch.mock.calls.filter(([, init]) => init?.method === method);
  expect(calls).toHaveLength(1);
  const [url, init] = calls[0] ?? [];
  return { url, body: JSON.parse(String(init?.body)) as unknown };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('The way to the User Accounts', () => {
  it('is on the home page of a System Administrator, and lists the closed accounts last', async () => {
    stubApi({
      'GET /api/session': signedInAs(administrator),
      'GET /api/user-accounts': allAccounts,
    });
    const user = userEvent.setup();
    renderApp();

    await user.click(await screen.findByRole('link', { name: 'จัดการบัญชีผู้ใช้' }));

    expect(await screen.findByRole('heading', { name: 'บัญชีผู้ใช้' })).toBeInTheDocument();
    const rows = within(await screen.findByRole('list', { name: 'บัญชีผู้ใช้' })).getAllByRole(
      'listitem',
    );
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('สมมติ เจ้าหน้าที่');
    expect(rows[0]).toHaveTextContent('office@example.com');
    expect(rows[0]).toHaveTextContent('เจ้าหน้าที่ สสอ.');
    expect(rows[1]).toHaveTextContent('ผู้ดูแลระบบ');
    expect(rows[2]).toHaveTextContent('สมมติ ก่อนใคร');
    expect(rows[2]).toHaveTextContent('บัญชีปิดแล้ว');
  });

  it('is not shown to the staff of the office', async () => {
    stubApi({ 'GET /api/session': signedInAs() });
    renderApp();

    await screen.findByRole('heading', { name: /^สวัสดี/ });
    expect(screen.queryByRole('link', { name: 'จัดการบัญชีผู้ใช้' })).not.toBeInTheDocument();
  });

  it.each(['/accounts', '/accounts/new', '/accounts/3'])(
    'tells the staff of the office who open %s that it is not for them, and asks for nothing',
    async (path) => {
      const fetch = stubApi({ 'GET /api/session': signedInAs() });
      renderApp(path);

      expect(
        await screen.findByRole('heading', { name: 'หน้านี้สำหรับผู้ดูแลระบบเท่านั้น' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'กลับหน้าหลัก' })).toBeInTheDocument();
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );
});

describe('Someone who may not manage accounts any more', () => {
  const refused = (status: number, code: string) => () =>
    Response.json({ error: { code, message: 'ถูกปฏิเสธ' } }, { status });

  it.each([
    [
      'has lost the mark',
      refused(403, 'NOT_SYSTEM_ADMINISTRATOR'),
      signedInAs(),
      'หน้านี้สำหรับผู้ดูแลระบบเท่านั้น',
    ],
    // The refusal ends the sign-in, so asking who is signed in would no longer say why.
    ['was closed', refused(403, 'NO_USABLE_ACCOUNT'), notSignedIn, 'เข้าใช้งานไม่ได้'],
    ['is not signed in', refused(401, 'NOT_SIGNED_IN'), notSignedIn, 'เลือกบัญชีทดสอบ'],
  ])('sees so as soon as the server says it: %s', async (_, refusal, session, heading) => {
    const answers = {
      'GET /api/session': signedInAs(administrator),
      'GET /api/user-accounts': allAccounts,
      'GET /api/test-identity/accounts': accounts(),
      'PUT /api/user-accounts/3': () => {
        answers['GET /api/session'] = session;
        return refusal();
      },
    };
    stubApi(answers);
    const user = userEvent.setup();
    renderApp('/accounts/3');

    await user.click(await screen.findByRole('button', { name: 'บันทึก' }));

    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
  });

  it('sees so when the list is refused as well', async () => {
    const answers = {
      'GET /api/session': signedInAs(administrator),
      'GET /api/user-accounts': () => {
        answers['GET /api/session'] = signedInAs();
        return refused(403, 'NOT_SYSTEM_ADMINISTRATOR')();
      },
    };
    stubApi(answers);
    renderApp('/accounts');

    expect(
      await screen.findByRole('heading', { name: 'หน้านี้สำหรับผู้ดูแลระบบเท่านั้น' }),
    ).toBeInTheDocument();
  });
});

describe('A list of accounts that cannot be loaded', () => {
  it.each(['/accounts', '/accounts/3'])('says so on %s and offers to try again', async (path) => {
    const answers = {
      'GET /api/session': signedInAs(administrator),
      'GET /api/user-accounts': (() => new Response('', { status: 502 })) as () => Response,
    };
    stubApi(answers);
    const user = userEvent.setup();
    renderApp(path);

    expect(await screen.findByRole('alert')).toHaveTextContent('โหลดบัญชีไม่สำเร็จ');

    answers['GET /api/user-accounts'] = allAccounts;
    await user.click(screen.getByRole('button', { name: 'ลองอีกครั้ง' }));

    expect(await screen.findByText('office@example.com')).toBeInTheDocument();
  });
});

describe('Adding an account', () => {
  it('sends what was typed, and comes back to the list with the new account', async () => {
    const answers = {
      'GET /api/session': signedInAs(administrator),
      'GET /api/user-accounts': accounts(administratorAccount),
      'POST /api/user-accounts': () => {
        answers['GET /api/user-accounts'] = accounts(administratorAccount, staffAccount);
        return done() as Response;
      },
    };
    const fetch = stubApi(answers);
    const user = userEvent.setup();
    renderApp('/accounts');

    await user.click(await screen.findByRole('link', { name: 'เพิ่มบัญชี' }));
    await user.type(await screen.findByLabelText('อีเมลที่ใช้เข้าสู่ระบบ'), 'office@example.com');
    await user.type(screen.getByLabelText('ชื่อ'), 'สมมติ เจ้าหน้าที่');
    await user.click(screen.getByRole('radio', { name: 'เจ้าหน้าที่ สสอ.' }));
    await user.click(screen.getByRole('checkbox', { name: 'ผู้ดูแลระบบ' }));
    await user.click(screen.getByRole('button', { name: 'เพิ่มบัญชี' }));

    expect(await screen.findByText('office@example.com')).toBeInTheDocument();
    expect(sent(fetch, 'POST')).toEqual({
      url: '/api/user-accounts',
      body: {
        email: 'office@example.com',
        name: 'สมมติ เจ้าหน้าที่',
        role: 'district_health_office_staff',
        isSystemAdministrator: true,
        serviceUnitCode: null,
      },
    });
  });

  it('asks which unit when the account is for Service Unit Staff, and sends it', async () => {
    const answers = {
      'GET /api/session': signedInAs(administrator),
      'GET /api/user-accounts': accounts(administratorAccount),
      'GET /api/service-units': units,
      'POST /api/user-accounts': () => {
        answers['GET /api/user-accounts'] = accounts(administratorAccount, unitAccount);
        return done() as Response;
      },
    };
    const fetch = stubApi(answers);
    const user = userEvent.setup();
    renderApp('/accounts/new');

    await user.type(await screen.findByLabelText('อีเมลที่ใช้เข้าสู่ระบบ'), 'unit@example.com');
    await user.type(screen.getByLabelText('ชื่อ'), 'สมมติ รพ.สต.');
    expect(screen.queryByRole('combobox', { name: 'หน่วยบริการ' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'เจ้าหน้าที่หน่วยบริการ' }));

    const unit = await screen.findByRole('combobox', { name: 'หน่วยบริการ' });
    await user.click(screen.getByRole('button', { name: 'เพิ่มบัญชี' }));
    expect(unit).toHaveAccessibleDescription('ต้องระบุหน่วยบริการหนึ่งแห่ง');
    expect(unit).toHaveFocus();

    await user.selectOptions(unit, 'รพ.สต.สมมติหนึ่ง');
    await user.click(screen.getByRole('button', { name: 'เพิ่มบัญชี' }));

    const row = await screen.findByRole('link', { name: /unit@example.com/ });
    expect(row).toHaveTextContent('รพ.สต.สมมติหนึ่ง');
    expect(row).toHaveTextContent('เจ้าหน้าที่หน่วยบริการ');
    expect(sent(fetch, 'POST').body).toEqual({
      email: 'unit@example.com',
      name: 'สมมติ รพ.สต.',
      role: 'service_unit_staff',
      isSystemAdministrator: false,
      serviceUnitCode: 'U1',
    });
  });

  it('asks for the unit again when the one chosen is gone from a newer list', async () => {
    const answers = {
      'GET /api/session': signedInAs(administrator),
      'GET /api/service-units': units,
    };
    const fetch = stubApi(answers);
    const user = userEvent.setup();
    renderApp('/accounts/new');

    await user.type(await screen.findByLabelText('อีเมลที่ใช้เข้าสู่ระบบ'), 'unit@example.com');
    await user.type(screen.getByLabelText('ชื่อ'), 'สมมติ รพ.สต.');
    await user.click(screen.getByRole('radio', { name: 'เจ้าหน้าที่หน่วยบริการ' }));
    const unit = await screen.findByRole('combobox', { name: 'หน่วยบริการ' });
    await user.selectOptions(unit, 'รพ.สต.สมมติหนึ่ง');

    answers['GET /api/service-units'] = () => Response.json([{ code: 'U2', name: 'รพ.สมมติ' }]);
    window.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => {
      expect(within(unit).queryByText('รพ.สต.สมมติหนึ่ง')).not.toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'เพิ่มบัญชี' }));

    expect(unit).toHaveAccessibleDescription('ต้องระบุหน่วยบริการหนึ่งแห่ง');
    expect(fetch.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0);
  });

  it('says so when the units cannot be loaded, and offers to try again', async () => {
    const answers = {
      'GET /api/session': signedInAs(administrator),
      'GET /api/service-units': (() => new Response('', { status: 502 })) as () => Response,
    };
    stubApi(answers);
    const user = userEvent.setup();
    renderApp('/accounts/new');

    await user.click(await screen.findByRole('radio', { name: 'เจ้าหน้าที่หน่วยบริการ' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('โหลดหน่วยบริการไม่สำเร็จ');

    // Trying again does not send the form, which would say what is missing.
    answers['GET /api/service-units'] = units;
    await user.click(screen.getByRole('button', { name: 'ลองอีกครั้ง' }));

    expect(await screen.findByRole('combobox', { name: 'หน่วยบริการ' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('chooses no role for the one who adds the account, and asks for it', async () => {
    const fetch = stubApi({ 'GET /api/session': signedInAs(administrator) });
    const user = userEvent.setup();
    renderApp('/accounts/new');

    await user.type(await screen.findByLabelText('อีเมลที่ใช้เข้าสู่ระบบ'), 'office@example.com');
    await user.type(screen.getByLabelText('ชื่อ'), 'สมมติ ไม่เลือก');
    for (const role of screen.getAllByRole('radio')) {
      expect(role).not.toBeChecked();
    }
    await user.click(screen.getByRole('button', { name: 'เพิ่มบัญชี' }));

    expect(screen.getByRole('group', { name: 'บทบาท' })).toHaveAccessibleDescription('เลือกบทบาท');
    expect(screen.getAllByRole('radio')[0]).toHaveFocus();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('takes away what it said was wrong once that is changed', async () => {
    stubApi({ 'GET /api/session': signedInAs(administrator) });
    const user = userEvent.setup();
    renderApp('/accounts/new');

    await user.click(await screen.findByRole('radio', { name: 'ไม่มี' }));
    await user.click(screen.getByRole('button', { name: 'เพิ่มบัญชี' }));
    expect(screen.getAllByRole('alert')).toHaveLength(3);

    await user.type(screen.getByLabelText('ชื่อ'), 'ส');
    expect(screen.queryByText('กรอกชื่อ')).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'เจ้าหน้าที่ สสอ.' }));
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent('กรอกอีเมลให้ครบ');
  });

  it('says so when there is no unit to choose yet', async () => {
    stubApi({
      'GET /api/session': signedInAs(administrator),
      'GET /api/service-units': () => Response.json([]),
    });
    const user = userEvent.setup();
    renderApp('/accounts/new');

    await user.click(await screen.findByRole('radio', { name: 'เจ้าหน้าที่หน่วยบริการ' }));

    expect(await screen.findByText(/ยังไม่มีหน่วยบริการให้เลือก/)).toBeInTheDocument();
  });

  it('names each thing that is missing beside it, and sends nothing', async () => {
    const fetch = stubApi({ 'GET /api/session': signedInAs(administrator) });
    const user = userEvent.setup();
    renderApp('/accounts/new');

    await user.type(await screen.findByLabelText('อีเมลที่ใช้เข้าสู่ระบบ'), 'not-an-address');
    await user.click(screen.getByRole('radio', { name: 'ไม่มี' }));
    await user.click(screen.getByRole('button', { name: 'เพิ่มบัญชี' }));

    const email = screen.getByLabelText('อีเมลที่ใช้เข้าสู่ระบบ');
    expect(email).toHaveAccessibleDescription(/กรอกอีเมลให้ครบ/);
    expect(email).toHaveFocus();
    expect(screen.getByLabelText('ชื่อ')).toHaveAccessibleDescription('กรอกชื่อ');
    expect(screen.getByRole('checkbox', { name: 'ผู้ดูแลระบบ' })).toHaveAccessibleDescription(
      /บัญชีที่ไม่มีบทบาทต้องเป็นผู้ดูแลระบบ/,
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('says why the server refused, and keeps what was typed', async () => {
    stubApi({
      'GET /api/session': signedInAs(administrator),
      'POST /api/user-accounts': refusedBecause('อีเมลนี้มีบัญชีอยู่แล้ว'),
    });
    const user = userEvent.setup();
    renderApp('/accounts/new');

    await user.type(await screen.findByLabelText('อีเมลที่ใช้เข้าสู่ระบบ'), 'office@example.com');
    await user.type(screen.getByLabelText('ชื่อ'), 'สมมติ ซ้ำ');
    await user.click(screen.getByRole('radio', { name: 'เจ้าหน้าที่ สสอ.' }));
    await user.click(screen.getByRole('button', { name: 'เพิ่มบัญชี' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('อีเมลนี้มีบัญชีอยู่แล้ว');
    expect(screen.getByLabelText('ชื่อ')).toHaveValue('สมมติ ซ้ำ');
  });
});

describe('Changing an account', () => {
  it('opens from the list with what the account holds, and sends the change', async () => {
    const fetch = stubApi({
      'GET /api/session': signedInAs(administrator),
      'GET /api/user-accounts': allAccounts,
      'PUT /api/user-accounts/3': done,
    });
    const user = userEvent.setup();
    renderApp('/accounts');

    await user.click(await screen.findByRole('link', { name: /office@example.com/ }));

    expect(await screen.findByRole('heading', { name: 'แก้ไขบัญชี' })).toBeInTheDocument();
    expect(screen.getByText('office@example.com')).toBeInTheDocument();
    expect(screen.queryByLabelText('อีเมลที่ใช้เข้าสู่ระบบ')).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'เจ้าหน้าที่ สสอ.' })).toBeChecked();

    const name = screen.getByLabelText('ชื่อ');
    expect(name).toHaveValue('สมมติ เจ้าหน้าที่');
    await user.clear(name);
    await user.type(name, 'สมมติ ชื่อใหม่');
    await user.click(screen.getByRole('radio', { name: 'ไม่มี' }));
    await user.click(screen.getByRole('checkbox', { name: 'ผู้ดูแลระบบ' }));
    await user.click(screen.getByRole('button', { name: 'บันทึก' }));

    expect(await screen.findByRole('heading', { name: 'บัญชีผู้ใช้' })).toBeInTheDocument();
    expect(sent(fetch, 'PUT')).toEqual({
      url: '/api/user-accounts/3',
      body: {
        name: 'สมมติ ชื่อใหม่',
        role: null,
        isSystemAdministrator: true,
        serviceUnitCode: null,
      },
    });
  });

  it('shows the unit an account names, and sends another', async () => {
    const fetch = stubApi({
      'GET /api/session': signedInAs(administrator),
      'GET /api/user-accounts': accounts(administratorAccount, unitAccount),
      'GET /api/service-units': units,
      'PUT /api/user-accounts/4': done,
    });
    const user = userEvent.setup();
    renderApp('/accounts/4');

    const unit = await screen.findByRole('combobox', { name: 'หน่วยบริการ' });
    expect(unit).toHaveDisplayValue('รพ.สต.สมมติหนึ่ง');

    await user.selectOptions(unit, 'รพ.สมมติ');
    await user.click(screen.getByRole('button', { name: 'บันทึก' }));

    await screen.findByRole('heading', { name: 'บัญชีผู้ใช้' });
    expect(sent(fetch, 'PUT').body).toMatchObject({
      role: 'service_unit_staff',
      serviceUnitCode: 'U2',
    });
  });

  it('keeps the unit an account names when the list of units does not hold it', async () => {
    const fetch = stubApi({
      'GET /api/session': signedInAs(administrator),
      'GET /api/user-accounts': accounts(administratorAccount, unitAccount),
      'GET /api/service-units': () => Response.json([{ code: 'U2', name: 'รพ.สมมติ' }]),
      'PUT /api/user-accounts/4': done,
    });
    const user = userEvent.setup();
    renderApp('/accounts/4');

    const unit = await screen.findByRole('combobox', { name: 'หน่วยบริการ' });
    expect(unit).toHaveDisplayValue('รพ.สต.สมมติหนึ่ง');
    await user.click(screen.getByRole('button', { name: 'บันทึก' }));

    await screen.findByRole('heading', { name: 'บัญชีผู้ใช้' });
    expect(sent(fetch, 'PUT').body).toMatchObject({ serviceUnitCode: 'U1' });
  });

  it('leaves the unit out when Service Unit Staff move to the office', async () => {
    const fetch = stubApi({
      'GET /api/session': signedInAs(administrator),
      'GET /api/user-accounts': accounts(administratorAccount, unitAccount),
      'GET /api/service-units': units,
      'PUT /api/user-accounts/4': done,
    });
    const user = userEvent.setup();
    renderApp('/accounts/4');

    await screen.findByRole('combobox', { name: 'หน่วยบริการ' });
    await user.click(screen.getByRole('radio', { name: 'เจ้าหน้าที่ สสอ.' }));
    await user.click(screen.getByRole('button', { name: 'บันทึก' }));

    await screen.findByRole('heading', { name: 'บัญชีผู้ใช้' });
    expect(sent(fetch, 'PUT').body).toMatchObject({
      role: 'district_health_office_staff',
      serviceUnitCode: null,
    });
  });

  it('says so when there is no such account', async () => {
    stubApi({
      'GET /api/session': signedInAs(administrator),
      'GET /api/user-accounts': allAccounts,
    });
    renderApp('/accounts/99');

    expect(await screen.findByRole('heading', { name: 'ไม่พบหน้านี้' })).toBeInTheDocument();
  });
});

describe('Closing an account', () => {
  it('asks first, then closes it and offers to open it again', async () => {
    const answers = {
      'GET /api/session': signedInAs(administrator),
      'GET /api/user-accounts': allAccounts,
      'PUT /api/user-accounts/3/status': () => {
        answers['GET /api/user-accounts'] = accounts(administratorAccount, {
          ...staffAccount,
          status: 'closed',
        });
        return done() as Response;
      },
    };
    const fetch = stubApi(answers);
    const user = userEvent.setup();
    renderApp('/accounts/3');

    await user.click(await screen.findByRole('button', { name: 'ปิดบัญชี' }));
    expect(screen.getByText(/ปิดบัญชีของ สมมติ เจ้าหน้าที่/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ยกเลิก' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'ยกเลิก' }));
    expect(screen.getByRole('button', { name: 'ปิดบัญชี' })).toHaveFocus();
    expect(fetch.mock.calls.every(([, init]) => init?.method !== 'PUT')).toBe(true);

    await user.click(screen.getByRole('button', { name: 'ปิดบัญชี' }));
    await user.click(screen.getByRole('button', { name: 'ยืนยันปิดบัญชี' }));

    expect(await screen.findByRole('button', { name: 'เปิดบัญชีอีกครั้ง' })).toHaveFocus();
    expect(screen.getByText('บัญชีปิดแล้ว')).toBeInTheDocument();
    expect(sent(fetch, 'PUT').body).toEqual({ status: 'closed' });
  });

  it('opens a closed account again with one action', async () => {
    const answers = {
      'GET /api/session': signedInAs(administrator),
      'GET /api/user-accounts': allAccounts,
      'PUT /api/user-accounts/2/status': () => {
        answers['GET /api/user-accounts'] = accounts({ ...closedAccount, status: 'open' });
        return done() as Response;
      },
    };
    const fetch = stubApi(answers);
    const user = userEvent.setup();
    renderApp('/accounts/2');

    await user.click(await screen.findByRole('button', { name: 'เปิดบัญชีอีกครั้ง' }));

    expect(await screen.findByRole('button', { name: 'ปิดบัญชี' })).toBeInTheDocument();
    expect(sent(fetch, 'PUT').body).toEqual({ status: 'open' });
  });

  it('says why when it is the last System Administrator', async () => {
    stubApi({
      'GET /api/session': signedInAs(administrator),
      'GET /api/user-accounts': allAccounts,
      'PUT /api/user-accounts/1/status': refusedBecause('บัญชีนี้เป็นผู้ดูแลระบบคนสุดท้าย'),
    });
    const user = userEvent.setup();
    renderApp('/accounts/1');

    await user.click(await screen.findByRole('button', { name: 'ปิดบัญชี' }));
    await user.click(screen.getByRole('button', { name: 'ยืนยันปิดบัญชี' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('ผู้ดูแลระบบคนสุดท้าย');
  });

  it('shows the refusal to someone who closed their own, and asks for nothing more', async () => {
    const answers = {
      'GET /api/session': signedInAs(administrator),
      'GET /api/user-accounts': allAccounts,
      'PUT /api/user-accounts/1/status': () => {
        answers['GET /api/session'] = noUsableAccount as () => Response;
        return done() as Response;
      },
    };
    const fetch = stubApi(answers);
    const user = userEvent.setup();
    renderApp('/accounts/1');

    await user.click(await screen.findByRole('button', { name: 'ปิดบัญชี' }));
    await user.click(screen.getByRole('button', { name: 'ยืนยันปิดบัญชี' }));

    expect(await screen.findByRole('heading', { name: 'เข้าใช้งานไม่ได้' })).toBeInTheDocument();
    const lists = fetch.mock.calls.filter(([url]) => url === '/api/user-accounts');
    expect(lists).toHaveLength(1);
  });
});
