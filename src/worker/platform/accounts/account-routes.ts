import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';
import { errorBody, type AppEnv } from '../http/app-env';
import { commitChange } from '../transactions';
import { accessSchema, reasonSchema, type Access } from '@shared/schemas/access';
import { accessProblem } from './access-model';
import { findAccount, listAccounts, type SignedInAccount } from './account-repository';
import { findPendingSignIn, type PendingSignIn } from './pending-sign-in';
import { signInReference } from './sign-in-reference';

const MODULE_ID = 'platform';

const referenceSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z2-9]{4}-?[A-Z2-9]{4}$/)
  .transform((value) => (value.includes('-') ? value : `${value.slice(0, 4)}-${value.slice(4)}`));

const bindingSchema = { signInReference: referenceSchema, email: z.email().max(254) };

const createSchema = accessSchema
  .extend({
    displayName: z.string().trim().min(1).max(100),
    reason: reasonSchema,
    ...bindingSchema,
  })
  .strict();
const changeAccessSchema = accessSchema.extend({ reason: reasonSchema }).strict();
const changeStatusSchema = z
  .object({ status: z.enum(['approved', 'suspended']), reason: reasonSchema })
  .strict();
const linkIdentitySchema = z.object({ reason: reasonSchema, ...bindingSchema }).strict();

const BINDING_MESSAGES = {
  REFERENCE_NOT_FOUND: 'No recent sign-in has this reference; ask the person to sign in again',
  REFERENCE_AMBIGUOUS:
    'This reference matches more than one sign-in; ask the person to sign in again',
  IDENTITY_ALREADY_BOUND: 'This sign-in already belongs to a User Account',
  EMAIL_MISMATCH: 'The email does not match this sign-in',
  EMAIL_NOT_AVAILABLE: 'This sign-in came with no email to cross-check, so it cannot be bound',
} as const;

/** The actions account management records in the Audit Log. */
const ACTION = {
  list: 'account.list',
  read: 'account.read',
  create: 'account.create',
  changeAccess: 'account.access.change',
  changeStatus: 'account.status.change',
  linkIdentity: 'account.identity.link',
} as const;

const isAdministrator = (c: Context<AppEnv>) =>
  c.var.account.roles.some((assignment) => assignment.role === 'system_administrator');

const userIdSchema = z.uuid();

type RefusalStatus = 400 | 403 | 404 | 409 | 422;

/** Every refused request is recorded with its code as the reason (BEH-006), then answered. */
async function refuse(
  c: Context<AppEnv>,
  action: string,
  refusal: { code: string; message: string; status: RefusalStatus; target?: string },
) {
  await c.var.audit.record({
    action,
    moduleId: MODULE_ID,
    outcome: 'refused',
    targetReference: refusal.target,
    reason: refusal.code,
  });
  return c.json(errorBody(refusal.code, refusal.message), refusal.status);
}

/** A User ID from the address, only when it is well formed; nothing else reaches the Audit Log. */
function targetOf(c: Context<AppEnv>): string | undefined {
  const param = c.req.param('userId');
  return param !== undefined && userIdSchema.safeParse(param).success ? param : undefined;
}

/**
 * Only a System Administrator manages accounts, and nobody changes their own
 * roles, permission sets, unit, status or identities. Both are checked before
 * the request is read, so every refusal is recorded, malformed or not.
 */
const allowed = (action: string, { ownAccount }: { ownAccount: 'refused' | 'n/a' }) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const target = targetOf(c);
    if (!isAdministrator(c)) {
      return refuse(c, action, {
        code: 'FORBIDDEN',
        message: 'Only a System Administrator manages accounts',
        status: 403,
        target,
      });
    }
    if (c.req.param('userId') !== undefined && target === undefined) {
      return refuse(c, action, {
        code: 'VALIDATION_ERROR',
        message: 'Invalid User ID',
        status: 400,
      });
    }
    if (ownAccount === 'refused' && target === c.var.account.userId) {
      return refuse(c, action, {
        code: 'SELF_CHANGE_REFUSED',
        message: 'Nobody may change their own account',
        status: 403,
        target,
      });
    }
    await next();
    return undefined;
  });

const JSON_CONTENT_TYPE = /^application\/([a-z-.]+\+)?json(;|$)/i;

/**
 * Reads and checks the body before the typed validator does, so that a body that
 * is not JSON, or does not fit the schema, is refused and recorded like any other
 * refusal. The validator that follows only gives the handler its typed input.
 */
const checkedBody = (schema: z.ZodType, action: string) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const isJson = JSON_CONTENT_TYPE.test(c.req.header('content-type') ?? '');
    const body: unknown = isJson ? await c.req.json().catch(() => undefined) : undefined;
    if (!schema.safeParse(body).success) {
      return refuse(c, action, {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request',
        status: 400,
        target: targetOf(c),
      });
    }
    await next();
    return undefined;
  });

async function invalidAccess(c: Context<AppEnv>, action: string, access: Access, target?: string) {
  const problem = accessProblem(access);
  return problem
    ? refuse(c, action, { code: 'INVALID_ACCESS', message: problem, status: 422, target })
    : undefined;
}

async function pendingFor(
  c: Context<AppEnv>,
  action: string,
  binding: { signInReference: string; email: string },
  target?: string,
) {
  const lookup = await findPendingSignIn(
    c.env.DB,
    binding.signInReference,
    binding.email,
    c.var.now(),
  );
  if ('problem' in lookup) {
    return {
      refused: await refuse(c, action, {
        code: lookup.problem,
        message: BINDING_MESSAGES[lookup.problem],
        status: 409,
        target,
      }),
    };
  }
  return { pending: lookup.pending };
}

function accessStatements(db: D1Database, userId: string, access: Access) {
  return [
    db.prepare('DELETE FROM platform_role_assignment WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM platform_permission_set_grant WHERE user_id = ?').bind(userId),
    ...access.roles.map((assignment) =>
      db
        .prepare(
          'INSERT INTO platform_role_assignment (user_id, role, service_unit_id) VALUES (?, ?, ?)',
        )
        .bind(
          userId,
          assignment.role,
          'serviceUnitId' in assignment ? assignment.serviceUnitId : null,
        ),
    ),
    ...access.permissionSets.map((set) =>
      db
        .prepare(
          'INSERT INTO platform_permission_set_grant (user_id, permission_set) VALUES (?, ?)',
        )
        .bind(userId, set),
    ),
  ];
}

function bindStatements(db: D1Database, userId: string, pending: PendingSignIn) {
  return [
    db
      .prepare('INSERT INTO platform_external_identity (issuer, subject, user_id) VALUES (?, ?, ?)')
      .bind(pending.issuer, pending.subject, userId),
    db
      .prepare('DELETE FROM platform_pending_sign_in WHERE issuer = ? AND subject = ?')
      .bind(pending.issuer, pending.subject),
  ];
}

/** What account management shows: staff accounts only, never a Person or health data. */
function summary(account: SignedInAccount) {
  return {
    userId: account.userId,
    displayName: account.displayName,
    status: account.status,
    roles: account.roles,
    permissionSets: account.permissionSets,
    lastSignInAt: account.lastSignInAt,
  };
}

async function loadTarget(c: Context<AppEnv>, action: string, userId: string) {
  const account = await findAccount(c.env.DB, userId);
  return account
    ? { account }
    : {
        missing: await refuse(c, action, {
          code: 'NOT_FOUND',
          message: 'No such User Account',
          status: 404,
          target: userId,
        }),
      };
}

export const accountRoutes = new Hono<AppEnv>()
  .get('/', allowed(ACTION.list, { ownAccount: 'n/a' }), async (c) => {
    const accounts = await listAccounts(c.env.DB);
    await c.var.audit.record({
      action: ACTION.list,
      moduleId: MODULE_ID,
      outcome: 'granted',
      details: { list: 'accounts', filters: {}, resultCount: accounts.length },
    });
    return c.json({ accounts: accounts.map(summary) });
  })
  .get('/:userId', allowed(ACTION.read, { ownAccount: 'n/a' }), async (c) => {
    const userId = c.req.param('userId');
    const target = await loadTarget(c, ACTION.read, userId);
    if ('missing' in target) return target.missing;
    const { results } = await c.env.DB.prepare(
      'SELECT issuer, subject FROM platform_external_identity WHERE user_id = ? ORDER BY issuer, subject',
    )
      .bind(userId)
      .all<{ issuer: string; subject: string }>();
    const identities = await Promise.all(
      results.map(async (identity) => ({
        issuer: identity.issuer,
        signInReference: await signInReference(identity),
      })),
    );
    await c.var.audit.record({
      action: ACTION.read,
      moduleId: MODULE_ID,
      outcome: 'granted',
      targetReference: userId,
    });
    return c.json({ account: { ...summary(target.account), identities } });
  })
  .post(
    '/',
    allowed(ACTION.create, { ownAccount: 'n/a' }),
    checkedBody(createSchema, ACTION.create),
    zValidator('json', createSchema),
    async (c) => {
      const input = c.req.valid('json');
      const invalid = await invalidAccess(c, ACTION.create, input);
      if (invalid) return invalid;
      const found = await pendingFor(c, ACTION.create, input);
      if ('refused' in found) return found.refused;

      const userId = c.var.newId();
      const db = c.env.DB;
      await commitChange(db, {
        changes: [
          db
            .prepare(
              "INSERT INTO platform_user_account (user_id, display_name, status) VALUES (?, ?, 'approved')",
            )
            .bind(userId, input.displayName),
          ...bindStatements(db, userId, found.pending),
          ...accessStatements(db, userId, input),
        ],
        audit: c.var.audit,
        entry: {
          action: ACTION.create,
          moduleId: MODULE_ID,
          outcome: 'granted',
          targetReference: userId,
          reason: input.reason,
        },
      });
      return c.json({ userId }, 201);
    },
  )
  .put(
    '/:userId/access',
    allowed(ACTION.changeAccess, { ownAccount: 'refused' }),
    checkedBody(changeAccessSchema, ACTION.changeAccess),
    zValidator('json', changeAccessSchema),
    async (c) => {
      const userId = c.req.param('userId');
      const input = c.req.valid('json');
      const invalid = await invalidAccess(c, ACTION.changeAccess, input, userId);
      if (invalid) return invalid;
      const target = await loadTarget(c, ACTION.changeAccess, userId);
      if ('missing' in target) return target.missing;
      await commitChange(c.env.DB, {
        changes: accessStatements(c.env.DB, userId, input),
        audit: c.var.audit,
        entry: {
          action: ACTION.changeAccess,
          moduleId: MODULE_ID,
          outcome: 'granted',
          targetReference: userId,
          reason: input.reason,
        },
      });
      return c.json({ ok: true as const });
    },
  )
  .put(
    '/:userId/status',
    allowed(ACTION.changeStatus, { ownAccount: 'refused' }),
    checkedBody(changeStatusSchema, ACTION.changeStatus),
    zValidator('json', changeStatusSchema),
    async (c) => {
      const userId = c.req.param('userId');
      const { status, reason } = c.req.valid('json');
      const target = await loadTarget(c, ACTION.changeStatus, userId);
      if ('missing' in target) return target.missing;
      await commitChange(c.env.DB, {
        changes: [
          c.env.DB.prepare('UPDATE platform_user_account SET status = ? WHERE user_id = ?').bind(
            status,
            userId,
          ),
        ],
        audit: c.var.audit,
        entry: {
          action: status === 'suspended' ? 'account.suspend' : 'account.reactivate',
          moduleId: MODULE_ID,
          outcome: 'granted',
          targetReference: userId,
          reason,
        },
      });
      return c.json({ ok: true as const });
    },
  )
  .post(
    '/:userId/identities',
    allowed(ACTION.linkIdentity, { ownAccount: 'refused' }),
    checkedBody(linkIdentitySchema, ACTION.linkIdentity),
    zValidator('json', linkIdentitySchema),
    async (c) => {
      const userId = c.req.param('userId');
      const input = c.req.valid('json');
      const target = await loadTarget(c, ACTION.linkIdentity, userId);
      if ('missing' in target) return target.missing;
      const found = await pendingFor(c, ACTION.linkIdentity, input, userId);
      if ('refused' in found) return found.refused;
      await commitChange(c.env.DB, {
        changes: bindStatements(c.env.DB, userId, found.pending),
        audit: c.var.audit,
        entry: {
          action: ACTION.linkIdentity,
          moduleId: MODULE_ID,
          outcome: 'granted',
          targetReference: userId,
          reason: input.reason,
        },
      });
      return c.json({ ok: true as const }, 201);
    },
  );
