import type { Context, Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { recordAuditEntry } from './repositories/audit-log-repository';
import { findUserAccountByEmail, type UserAccount } from './repositories/user-account-repository';

export interface AppEnv {
  Bindings: Cloudflare.Env;
  Variables: { userAccount: UserAccount };
}

/** A way of proving who the caller is. What they may do comes from their User Account alone. */
export interface SignInMethod {
  /** Its own routes under `/api`, reached without a User Account. */
  routes: Hono<AppEnv>;
  /** The e-mail address the caller of this request has proven to be theirs. */
  verifiedEmail(c: Context<AppEnv>): string | undefined;
  signOut(c: Context<AppEnv>): void;
}

/** The same answer for no account and for a closed one: what to do next is the same (ADR-0050). */
export function refuse(c: Context<AppEnv>) {
  return c.json(
    {
      error: {
        code: 'NO_USABLE_ACCOUNT',
        message: 'ที่อยู่อีเมลนี้ไม่มีบัญชีที่ใช้งาน Care Map ได้',
      },
    },
    403,
  );
}

/**
 * Signs in whoever has just proven this address: returns their open User Account, or nothing when they
 * are to be refused. The Audit Log keeps both for a known account; an unknown address leaves nothing.
 */
export async function admit(db: D1Database, email: string): Promise<UserAccount | undefined> {
  const account = await findUserAccountByEmail(db, email);
  if (!account) {
    return undefined;
  }

  const isOpen = account.status === 'open';
  await recordAuditEntry(db, {
    userAccountId: account.id,
    action: 'sign_in',
    outcome: isOpen ? 'allowed' : 'refused',
  });
  return isOpen ? account : undefined;
}

/** Lets a request through only for someone signed in whose User Account is open at this moment. */
export function requireOpenAccount(signInMethod: SignInMethod | undefined) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const email = signInMethod?.verifiedEmail(c);
    if (!email) {
      return c.json({ error: { code: 'NOT_SIGNED_IN', message: 'กรุณาเข้าสู่ระบบ' } }, 401);
    }

    const account = await findUserAccountByEmail(c.env.DB, email);
    if (account?.status !== 'open') {
      if (account) {
        await recordAuditEntry(c.env.DB, {
          userAccountId: account.id,
          action: 'use',
          outcome: 'refused',
        });
      }
      signInMethod?.signOut(c);
      return refuse(c);
    }

    c.set('userAccount', account);
    return next();
  });
}
