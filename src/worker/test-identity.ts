import { zValidator } from '@hono/zod-validator';
import { testAccountsSchema, testSignInSchema } from '@shared/schemas/test-identity';
import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import { enterMissingTestAccounts } from './repositories/test-identity-repository';
import { listUserAccounts } from './repositories/user-account-repository';
import { admit, refuse, type AppEnv, type SignInMethod } from './sign-in';

const COOKIE = 'care-map-test-identity';

const routes = new Hono<AppEnv>()
  .get('/test-identity/accounts', async (c) => {
    await enterMissingTestAccounts(c.env.DB);
    return c.json(testAccountsSchema.parse(await listUserAccounts(c.env.DB)));
  })
  .post(
    '/test-identity/sign-in',
    zValidator('json', testSignInSchema, (result) => {
      if (!result.success) {
        throw new HTTPException(400);
      }
    }),
    async (c) => {
      const account = await admit(c.env.DB, c.req.valid('json').email);
      if (!account) {
        testIdentity.signOut(c);
        return refuse(c);
      }
      setCookie(c, COOKIE, String(account.id), { httpOnly: true, sameSite: 'Strict' });
      return c.body(null, 204);
    },
  );

export type TestIdentityRoutes = typeof routes;

/**
 * Stands in for the real sign-in on a developer's machine and in tests: whoever asks is believed.
 * Only `index.local.ts` imports it. `scripts/check-no-test-identity.mjs` finds it in a build by the
 * path of its routes.
 */
export const testIdentity: SignInMethod = {
  routes,
  signedInUserId: (c) => {
    const userId = Number(getCookie(c, COOKIE));
    return Number.isInteger(userId) ? userId : undefined;
  },
  signOut: (c) => {
    deleteCookie(c, COOKIE);
  },
};
