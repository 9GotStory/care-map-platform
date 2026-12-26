import { act, screen, within } from '@testing-library/react';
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

const health = () => Response.json({ status: 'ok', environment: 'local', database: 'connected' });

const accounts = () =>
  Response.json([
    { ...officeStaff, email: 'office@example.com', status: 'open' },
    {
      name: 'สมมติ ลาออก',
      email: 'closed@example.com',
      role: null,
      isSystemAdministrator: true,
      serviceUnit: null,
      status: 'closed',
    },
    { ...unitStaff, email: 'unit@example.com', status: 'open' },
  ]);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Signing in', () => {
  it('offers the test accounts to someone not signed in, and one address without an account', async () => {
    stubApi({ 'GET /api/session': notSignedIn, 'GET /api/test-identity/accounts': accounts });
    renderApp();

    expect(await screen.findByRole('heading', { name: 'เลือกบัญชีทดสอบ' })).toBeInTheDocument();
    expect(screen.getByText(/เฉพาะบนเครื่องของนักพัฒนา/)).toBeInTheDocument();

    const choices = await screen.findAllByRole('button');
    expect(choices).toHaveLength(4);
    expect(choices[0]).toHaveTextContent('สมมติ เจ้าหน้าที่');
    expect(choices[0]).toHaveTextContent('เจ้าหน้าที่ สสอ.');
    expect(choices[1]).toHaveTextContent('ผู้ดูแลระบบ');
    expect(choices[1]).toHaveTextContent('บัญชีปิดแล้ว');
    expect(choices[2]).toHaveTextContent('รพ.สต.สมมติหนึ่ง');
    expect(choices[3]).toHaveTextContent('ไม่มีบัญชี');
    expect(screen.queryByRole('button', { name: 'ออกจากระบบ' })).not.toBeInTheDocument();
  });

  it('greets the person once they have chosen, and lets them sign out', async () => {
    const answers = {
      'GET /api/session': notSignedIn,
      'GET /api/test-identity/accounts': accounts,
      'POST /api/test-identity/sign-in': () => {
        answers['GET /api/session'] = signedInAs();
        return done();
      },
      'DELETE /api/session': () => {
        answers['GET /api/session'] = notSignedIn;
        return done();
      },
    };
    const fetch = stubApi(answers);
    const user = userEvent.setup();
    renderApp();

    await user.click(await screen.findByRole('button', { name: /สมมติ เจ้าหน้าที่/ }));

    expect(await screen.findByRole('heading', { name: 'สวัสดี สมมติ เจ้าหน้าที่' })).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      '/api/test-identity/sign-in',
      expect.objectContaining({ body: JSON.stringify({ email: 'office@example.com' }) }),
    );

    await user.click(screen.getByRole('button', { name: 'ออกจากระบบ' }));

    expect(await screen.findByRole('heading', { name: 'เลือกบัญชีทดสอบ' })).toBeInTheDocument();
  });

  it.each([
    [{ role: 'district_health_office_staff', isSystemAdministrator: false }, ['เจ้าหน้าที่ สสอ.']],
    [{ role: null, isSystemAdministrator: true }, ['ผู้ดูแลระบบ']],
    [
      { role: 'district_health_office_staff', isSystemAdministrator: true },
      ['เจ้าหน้าที่ สสอ.', 'ผู้ดูแลระบบ'],
    ],
  ])('shows each role of %o', async (roles, labels) => {
    stubApi({ 'GET /api/session': signedInAs({ ...officeStaff, ...roles }) });
    renderApp();

    const list = await screen.findByRole('list', { name: 'บทบาท' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(labels);
  });

  it('greets Service Unit Staff with the name of their unit', async () => {
    stubApi({ 'GET /api/session': signedInAs(unitStaff) });
    renderApp();

    expect(await screen.findByRole('heading', { name: 'สวัสดี สมมติ รพ.สต.' })).toBeInTheDocument();
    expect(screen.getByText('รพ.สต.สมมติหนึ่ง')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'บทบาท' })).toHaveTextContent('เจ้าหน้าที่หน่วยบริการ');
  });

  it('tells someone without a usable account whom to ask, with a way back', async () => {
    stubApi({
      'GET /api/session': notSignedIn,
      'GET /api/test-identity/accounts': accounts,
      'POST /api/test-identity/sign-in': noUsableAccount,
    });
    const user = userEvent.setup();
    renderApp();

    await user.click(await screen.findByRole('button', { name: /ไม่มีบัญชี/ }));

    expect(await screen.findByRole('heading', { name: 'เข้าใช้งานไม่ได้' })).toBeInTheDocument();
    expect(screen.getByText(/ติดต่อผู้ดูแลระบบของสำนักงาน/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'กลับไปหน้าเข้าสู่ระบบ' }));

    expect(await screen.findByRole('heading', { name: 'เลือกบัญชีทดสอบ' })).toBeInTheDocument();
  });

  it('keeps the refusal on the screen when the person comes back to the tab', async () => {
    const fetch = stubApi({
      'GET /api/session': notSignedIn,
      'GET /api/test-identity/accounts': accounts,
      'POST /api/test-identity/sign-in': noUsableAccount,
    });
    const user = userEvent.setup();
    renderApp();
    await user.click(await screen.findByRole('button', { name: /ไม่มีบัญชี/ }));
    await screen.findByRole('heading', { name: 'เข้าใช้งานไม่ได้' });
    fetch.mockClear();

    await act(async () => {
      window.dispatchEvent(new Event('visibilitychange'));
    });

    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'เข้าใช้งานไม่ได้' })).toBeInTheDocument();
  });

  it('shows the same page to someone whose account was closed while they were signed in', async () => {
    stubApi({ 'GET /api/session': noUsableAccount });
    renderApp();

    expect(await screen.findByRole('heading', { name: 'เข้าใช้งานไม่ได้' })).toBeInTheDocument();
  });

  it('says so when a sign-in fails for another reason, and stays on the page', async () => {
    stubApi({
      'GET /api/session': notSignedIn,
      'GET /api/test-identity/accounts': accounts,
      'POST /api/test-identity/sign-in': () =>
        Response.json(
          { error: { code: 'INTERNAL_SERVER_ERROR', message: 'เกิดข้อผิดพลาดที่ไม่คาดคิด' } },
          { status: 500 },
        ),
    });
    const user = userEvent.setup();
    renderApp();

    await user.click(await screen.findByRole('button', { name: /สมมติ เจ้าหน้าที่/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('เกิดข้อผิดพลาดที่ไม่คาดคิด');
    expect(screen.getByRole('heading', { name: 'เลือกบัญชีทดสอบ' })).toBeInTheDocument();
  });

  it('offers to try again when it cannot tell who is signed in', async () => {
    const answers = { 'GET /api/session': () => new Response('', { status: 502 }) };
    stubApi(answers);
    const user = userEvent.setup();
    renderApp();

    expect(await screen.findByRole('alert')).toHaveTextContent('คำขอไม่สำเร็จ (รหัส 502)');

    answers['GET /api/session'] = signedInAs() as () => Response;
    await user.click(screen.getByRole('button', { name: 'ลองอีกครั้ง' }));

    expect(await screen.findByRole('heading', { name: /^สวัสดี/ })).toBeInTheDocument();
  });
});

describe('The health page', () => {
  it('shows the state of the system without signing in', async () => {
    stubApi({ 'GET /api/session': notSignedIn, 'GET /api/health': health });

    renderApp('/health');

    expect(await screen.findByText('เชื่อมต่อแล้ว')).toBeInTheDocument();
    expect(screen.getByText('ปกติ')).toBeInTheDocument();
    expect(screen.getByText('local')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'สถานะระบบ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ตรวจอีกครั้ง' })).toBeInTheDocument();
  });

  it('reports a malformed health response on the page', async () => {
    stubApi({
      'GET /api/session': notSignedIn,
      'GET /api/health': () => Response.json({ status: 'ok' }),
    });

    renderApp('/health');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'ตรวจสถานะไม่สำเร็จ: เซิร์ฟเวอร์ส่งข้อมูลที่อ่านไม่ได้',
    );
  });

  it('reports a failure that carries no message of its own by its status', async () => {
    stubApi({
      'GET /api/session': notSignedIn,
      'GET /api/health': () => new Response('<html></html>', { status: 502 }),
    });

    renderApp('/health');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'ตรวจสถานะไม่สำเร็จ: คำขอไม่สำเร็จ (รหัส 502)',
    );
  });
});

describe('An address with no page', () => {
  it('says so to someone signed in, with a way back to the home page', async () => {
    stubApi({ 'GET /api/session': signedInAs() });
    const user = userEvent.setup();
    renderApp('/does-not-exist');

    expect(await screen.findByRole('heading', { name: 'ไม่พบหน้านี้' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'กลับหน้าหลัก' }));

    expect(await screen.findByRole('heading', { name: /^สวัสดี/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'ไม่พบหน้านี้' })).not.toBeInTheDocument();
  });
});
