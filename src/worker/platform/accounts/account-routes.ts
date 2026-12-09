import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';
import { errorBody, type AppEnv } from '../http/app-env';
import { commitChange } from '../transactions';
import { accessProblem, accessSchema, reasonSchema, type Access } from './access-model';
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
} as const;

const isAdministrator = (c: Context<AppEnv>) =>
  c.var.account.roles.some((assignment) => assignment.role === 'system_administrator');

/**
 * Only a System Administrator manages accounts, and nobody changes their own
 * roles, permission sets, unit, status or identities. Both are checked before
 * the request is read, so every refusal is recorded, malformed or not.
 */
const allowed = (action: string, { ownAccount }: { ownAccount: 'refused' | 'n/a' }) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const target = c.req.param('userId');
    if (!isAdministrator(c)) {
      await c.var.audit.record({
        action,
        moduleId: MODULE_ID,
        outcome: 'refused',
        targetReference: target,
      });
      return c.json(errorBody('FORBIDDEN', 'Only a System Administrator manages accounts'), 403);
    }
    if (ownAccount === 'refused' && target === c.var.account.userId) {
      await c.var.audit.record({
        action,
        moduleId: MODULE_ID,
        outcome: 'refused',
        targetReference: target,
        reason: 'Own account',
      });
      return c.json(errorBody('SELF_CHANGE_REFUSED', 'Nobody may change their own account'), 403);
    }
    await next();
    return undefined;
  });

const body = <T extends z.ZodType>(schema: T) =>
  zValidator('json', schema, (result, c) =>
    result.success ? undefined : c.json(errorBody('VALIDATION_ERROR', 'Invalid request'), 400),
  );

function invalidAccess(c: Context<AppEnv>, access: Access) {
  const problem = accessProblem(access);
  return problem ? c.json(errorBody('INVALID_ACCESS', problem), 422) : undefined;
}

async function pendingFor(c: Context<AppEnv>, reference: string, email: string) {
  const lookup = await findPendingSignIn(c.env.DB, reference, email, c.var.now());
  if ('problem' in lookup) {
    return { refused: c.json(errorBody(lookup.problem, BINDING_MESSAGES[lookup.problem]), 409) };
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

async function loadTarget(c: Context<AppEnv>, userId: string) {
  const account = await findAccount(c.env.DB, userId);
  return account
    ? { account }
    : { missing: c.json(errorBody('NOT_FOUND', 'No such User Account'), 404) };
}

export const accountRoutes = new Hono<AppEnv>()
  .get('/', allowed('account.list', { ownAccount: 'n/a' }), async (c) => {
    const accounts = await listAccounts(c.env.DB);
    await c.var.audit.record({
      action: 'account.list',
      moduleId: MODULE_ID,
      outcome: 'granted',
      details: { list: 'accounts', filters: {}, resultCount: accounts.length },
    });
    return c.json({ accounts: accounts.map(summary) });
  })
  .get('/:userId', allowed('account.read', { ownAccount: 'n/a' }), async (c) => {
    const userId = c.req.param('userId');
    const target = await loadTarget(c, userId);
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
      action: 'account.read',
      moduleId: MODULE_ID,
      outcome: 'granted',
      targetReference: userId,
    });
    return c.json({ account: { ...summary(target.account), identities } });
  })
  .post('/', allowed('account.create', { ownAccount: 'n/a' }), body(createSchema), async (c) => {
    const input = c.req.valid('json');
    const invalid = invalidAccess(c, input);
    if (invalid) return invalid;
    const found = await pendingFor(c, input.signInReference, input.email);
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
        action: 'account.create',
        moduleId: MODULE_ID,
        outcome: 'granted',
        targetReference: userId,
        reason: input.reason,
      },
    });
    return c.json({ userId }, 201);
  })
  .put(
    '/:userId/access',
    allowed('account.access.change', { ownAccount: 'refused' }),
    body(changeAccessSchema),
    async (c) => {
      const userId = c.req.param('userId');
      const input = c.req.valid('json');
      const invalid = invalidAccess(c, input);
      if (invalid) return invalid;
      const target = await loadTarget(c, userId);
      if ('missing' in target) return target.missing;
      await commitChange(c.env.DB, {
        changes: accessStatements(c.env.DB, userId, input),
        audit: c.var.audit,
        entry: {
          action: 'account.access.change',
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
    allowed('account.status.change', { ownAccount: 'refused' }),
    body(changeStatusSchema),
    async (c) => {
      const userId = c.req.param('userId');
      const { status, reason } = c.req.valid('json');
      const target = await loadTarget(c, userId);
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
    allowed('account.identity.link', { ownAccount: 'refused' }),
    body(linkIdentitySchema),
    async (c) => {
      const userId = c.req.param('userId');
      const input = c.req.valid('json');
      const target = await loadTarget(c, userId);
      if ('missing' in target) return target.missing;
      const found = await pendingFor(c, input.signInReference, input.email);
      if ('refused' in found) return found.refused;
      await commitChange(c.env.DB, {
        changes: bindStatements(c.env.DB, userId, found.pending),
        audit: c.var.audit,
        entry: {
          action: 'account.identity.link',
          moduleId: MODULE_ID,
          outcome: 'granted',
          targetReference: userId,
          reason: input.reason,
        },
      });
      return c.json({ ok: true as const }, 201);
    },
  );
