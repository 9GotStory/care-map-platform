import {
  newUserAccountSchema,
  userAccountDetailsSchema,
  userAccountStatusChangeSchema,
} from '@shared/schemas/user-account';
import { Hono, type Context } from 'hono';
import {
  addUserAccount,
  changeUserAccount,
  findUserAccountByEmail,
  findUserAccountById,
  listUserAccounts,
  setUserAccountStatus,
} from './repositories/user-account-repository';
import { requireSystemAdministrator, type AppEnv } from './sign-in';
import { validJson } from './validation';

function accountNotFound(c: Context<AppEnv>) {
  return c.json({ error: { code: 'NOT_FOUND', message: 'ไม่พบบัญชีนี้' } }, 404);
}

function lastAdministrator(c: Context<AppEnv>) {
  return c.json(
    {
      error: {
        code: 'LAST_SYSTEM_ADMINISTRATOR',
        message: 'บัญชีนี้เป็นผู้ดูแลระบบคนสุดท้าย ต้องมีผู้ดูแลระบบคนอื่นที่ใช้งานได้ก่อน',
      },
    },
    409,
  );
}

/** Where a System Administrator manages the User Accounts. */
export const userAccountRoutes = new Hono<AppEnv>()
  .use(requireSystemAdministrator)
  .get('/', async (c) => c.json(await listUserAccounts(c.env.DB)))
  .post('/', validJson(newUserAccountSchema), async (c) => {
    const newAccount = c.req.valid('json');
    if (await findUserAccountByEmail(c.env.DB, newAccount.email)) {
      return c.json({ error: { code: 'EMAIL_TAKEN', message: 'อีเมลนี้มีบัญชีอยู่แล้ว' } }, 409);
    }
    return c.json(await addUserAccount(c.env.DB, c.get('userAccount').id, newAccount), 201);
  })
  .put('/:id', validJson(userAccountDetailsSchema), async (c) => {
    const account = await findUserAccountById(c.env.DB, Number(c.req.param('id')));
    if (!account) {
      return accountNotFound(c);
    }
    const isChanged = await changeUserAccount(
      c.env.DB,
      c.get('userAccount').id,
      account.id,
      c.req.valid('json'),
    );
    return isChanged ? c.body(null, 204) : lastAdministrator(c);
  })
  .put('/:id/status', validJson(userAccountStatusChangeSchema), async (c) => {
    const account = await findUserAccountById(c.env.DB, Number(c.req.param('id')));
    if (!account) {
      return accountNotFound(c);
    }
    const { status } = c.req.valid('json');
    if (status === account.status) {
      return c.body(null, 204);
    }
    const isChanged = await setUserAccountStatus(
      c.env.DB,
      c.get('userAccount').id,
      account.id,
      status,
    );
    return isChanged ? c.body(null, 204) : lastAdministrator(c);
  });
