import {
  newUserAccountSchema,
  userAccountDetailsSchema,
  userAccountStatusChangeSchema,
} from '@shared/schemas/user-account';
import { Hono, type Context } from 'hono';
import {
  addUserAccount,
  changeUserAccount,
  findUserAccountById,
  listUserAccounts,
  setUserAccountStatus,
} from './repositories/user-account-repository';
import { requireSystemAdministrator, type AppEnv } from './sign-in';
import { validJson } from './validation';

function accountNotFound(c: Context<AppEnv>) {
  return c.json({ error: { code: 'NOT_FOUND', message: 'ไม่พบบัญชีนี้' } }, 404);
}

function emailTaken(c: Context<AppEnv>) {
  return c.json(
    {
      error: {
        code: 'EMAIL_TAKEN',
        message: 'อีเมลนี้มีบัญชีอยู่แล้ว ถ้าบัญชีนั้นปิดไปแล้ว ให้เปิดอีกครั้งจากหน้ารายการ',
      },
    },
    409,
  );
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
    const isAdded = await addUserAccount(c.env.DB, c.get('userAccount').id, c.req.valid('json'));
    return isAdded ? c.body(null, 204) : emailTaken(c);
  })
  .put('/:id', validJson(userAccountDetailsSchema), async (c) => {
    const account = await findUserAccountById(c.env.DB, Number(c.req.param('id')));
    if (!account) {
      return accountNotFound(c);
    }
    const details = c.req.valid('json');
    if (
      details.name === account.name &&
      details.role === account.role &&
      details.isSystemAdministrator === account.isSystemAdministrator
    ) {
      return c.body(null, 204);
    }
    const isChanged = await changeUserAccount(
      c.env.DB,
      c.get('userAccount').id,
      account.id,
      details,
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
