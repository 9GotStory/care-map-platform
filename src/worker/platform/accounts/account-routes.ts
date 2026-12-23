import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../http/app-env';
import { PLATFORM_MODULE_ID, type AuditedAction } from '../audit/audit-log';
import { checkedBody, refuse } from '../http/refusal';
import { commitChange, type ExpectedRefusal } from '../transactions';
import type { Access } from '@shared/schemas/access';
import {
  changeAccessSchema,
  changeStatusSchema,
  createAccountSchema,
  linkIdentitySchema,
  userIdSchema,
} from '@shared/schemas/accounts';
import { authorizeAboutNoPerson } from '../authorization/authorization';
import { accessProblem } from './access-model';
import {
  bindIdentityStatements,
  createAccountStatement,
  findAccount,
  listAccounts,
  listIdentities,
  replaceAccessStatements,
  setStatusStatement,
  type SignedInAccount,
} from './account-repository';
import { findPendingSignIn, type PendingSignIn } from './pending-sign-in';
import { ACCOUNT_ACTIONS, ACCOUNT_PERMISSIONS } from './permissions';
import { shownRoles, type ServiceUnitName, type ServiceUnitSource } from './service-unit-directory';
import { signInReference } from './sign-in-reference';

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
  list: { moduleId: PLATFORM_MODULE_ID, action: ACCOUNT_ACTIONS.list },
  read: { moduleId: PLATFORM_MODULE_ID, action: ACCOUNT_ACTIONS.read },
  readServiceUnits: { moduleId: PLATFORM_MODULE_ID, action: ACCOUNT_ACTIONS.readServiceUnits },
  create: { moduleId: PLATFORM_MODULE_ID, action: ACCOUNT_ACTIONS.create },
  changeAccess: { moduleId: PLATFORM_MODULE_ID, action: ACCOUNT_ACTIONS.changeAccess },
  changeStatus: { moduleId: PLATFORM_MODULE_ID, action: ACCOUNT_ACTIONS.changeStatus },
  linkIdentity: { moduleId: PLATFORM_MODULE_ID, action: ACCOUNT_ACTIONS.linkIdentity },
  suspend: { moduleId: PLATFORM_MODULE_ID, action: 'account.suspend' },
  reactivate: { moduleId: PLATFORM_MODULE_ID, action: 'account.reactivate' },
} satisfies Record<string, AuditedAction>;

/** A User ID from the address, only when it is well formed; nothing else reaches the Audit Log. */
function targetOf(c: Context<AppEnv>): string | undefined {
  const param = c.req.param('userId');
  return param !== undefined && userIdSchema.safeParse(param).success ? param : undefined;
}

/**
 * Only a System Administrator manages accounts, their own included (ADR-0041).
 * Checked before the request is read, so every refusal is recorded, malformed or not.
 */
const requireAccountManager = (action: AuditedAction) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const target = targetOf(c);
    const decision = authorizeAboutNoPerson(c.var.account, {
      permissions: ACCOUNT_PERMISSIONS,
      action: action.action,
    });
    if (!decision.allowed) {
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
    c.set('authorization', decision.context);
    await next();
    return undefined;
  });

/** A refusal's response; spelled out so each result below stays a union TypeScript can narrow. */
type Refused = Awaited<ReturnType<typeof refuse>>;

async function invalidAccess(
  c: Context<AppEnv>,
  action: AuditedAction,
  access: Access,
  target?: string,
) {
  const problem = accessProblem(access);
  return problem
    ? refuse(c, action, { code: 'INVALID_ACCESS', message: problem, status: 422, target })
    : undefined;
}

/**
 * Refuses a Service Unit Staff role whose Service Unit is not in registry master data, and any
 * such role while the registry is not Activated (#97), one the account already holds included.
 */
async function serviceUnitRefusal(
  c: Context<AppEnv>,
  serviceUnitsFor: ServiceUnitSource,
  action: AuditedAction,
  access: Access,
  target?: string,
): Promise<Refused | undefined> {
  const staff = access.roles.find((assignment) => assignment.role === 'service_unit_staff');
  if (staff === undefined) return undefined;
  const units = await serviceUnitsFor(c);
  if (units === undefined) {
    return refuse(c, action, {
      code: 'REGISTRY_NOT_ACTIVATED',
      message: 'The registry is not Activated, so the Service Unit cannot be checked',
      status: 409,
      target,
    });
  }
  if (await units.exists(staff.serviceUnitId)) return undefined;
  return refuse(c, action, {
    code: 'UNKNOWN_SERVICE_UNIT',
    message: 'The Service Unit is not in registry master data',
    status: 400,
    target,
  });
}

async function pendingFor(
  c: Context<AppEnv>,
  action: AuditedAction,
  binding: { signInReference: string; email: string },
  target?: string,
): Promise<{ pending: PendingSignIn } | { refused: Refused }> {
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

/** What account management shows: staff accounts only, never a Person or health data. */
function summary(account: SignedInAccount, units: readonly ServiceUnitName[] | undefined) {
  return {
    userId: account.userId,
    displayName: account.displayName,
    status: account.status,
    roles: shownRoles(account.roles, units),
    permissionSets: account.permissionSets,
    lastSignInAt: account.lastSignInAt,
  };
}

async function loadTarget(
  c: Context<AppEnv>,
  action: AuditedAction,
  userId: string,
): Promise<{ account: SignedInAccount } | { missing: Refused }> {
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

/**
 * What the database raises when a change would leave no approved account holding
 * the System Administrator role (migration 0036; ADR-0041).
 */
const LAST_SYSTEM_ADMINISTRATOR: ExpectedRefusal = {
  matches: /last system administrator/,
  code: 'LAST_SYSTEM_ADMINISTRATOR',
  message: 'This change would leave no approved System Administrator',
};

export const accountRoutes = (serviceUnitsFor: ServiceUnitSource) =>
  new Hono<AppEnv>()
    .get('/', requireAccountManager(ACTION.list), async (c) => {
      const accounts = await listAccounts(c.env.DB);
      const units = await (await serviceUnitsFor(c))?.names();
      await c.var.audit.record({
        ...ACTION.list,
        outcome: 'granted',
        details: { list: 'accounts', filters: {}, resultCount: accounts.length },
      });
      return c.json({ accounts: accounts.map((account) => summary(account, units)) });
    })
    // What the role editor chooses from: null while the registry is not Activated, never an empty
    // list. It is master data, which holds no personal data, so only a refusal is recorded.
    .get('/service-units', requireAccountManager(ACTION.readServiceUnits), async (c) => {
      const units = await serviceUnitsFor(c);
      return c.json({ serviceUnits: units === undefined ? null : await units.names() });
    })
    .get('/:userId', requireAccountManager(ACTION.read), async (c) => {
      const userId = c.req.param('userId');
      const target = await loadTarget(c, ACTION.read, userId);
      if ('missing' in target) return target.missing;
      const identities = await Promise.all(
        (await listIdentities(c.env.DB, userId)).map(async (identity) => ({
          issuer: identity.issuer,
          signInReference: await signInReference(identity),
        })),
      );
      await c.var.audit.record({
        ...ACTION.read,
        outcome: 'granted',
        targetReference: userId,
      });
      const units = await (await serviceUnitsFor(c))?.names();
      return c.json({ account: { ...summary(target.account, units), identities } });
    })
    .post(
      '/',
      requireAccountManager(ACTION.create),
      checkedBody(createAccountSchema, ACTION.create, targetOf),
      zValidator('json', createAccountSchema),
      async (c) => {
        const input = c.req.valid('json');
        const invalid = await invalidAccess(c, ACTION.create, input);
        if (invalid) return invalid;
        const unitRefused = await serviceUnitRefusal(c, serviceUnitsFor, ACTION.create, input);
        if (unitRefused) return unitRefused;
        const found = await pendingFor(c, ACTION.create, input);
        if ('refused' in found) return found.refused;

        const userId = c.var.newId();
        const db = c.env.DB;
        await commitChange(db, {
          changes: [
            createAccountStatement(db, userId, input.displayName),
            ...bindIdentityStatements(db, userId, found.pending),
            ...replaceAccessStatements(db, userId, input),
          ],
          audit: c.var.audit,
          entry: {
            ...ACTION.create,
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
      requireAccountManager(ACTION.changeAccess),
      checkedBody(changeAccessSchema, ACTION.changeAccess, targetOf),
      zValidator('json', changeAccessSchema),
      async (c) => {
        const userId = c.req.param('userId');
        const input = c.req.valid('json');
        const invalid = await invalidAccess(c, ACTION.changeAccess, input, userId);
        if (invalid) return invalid;
        const target = await loadTarget(c, ACTION.changeAccess, userId);
        if ('missing' in target) return target.missing;
        const unitRefused = await serviceUnitRefusal(
          c,
          serviceUnitsFor,
          ACTION.changeAccess,
          input,
          userId,
        );
        if (unitRefused) return unitRefused;
        await commitChange(c.env.DB, {
          changes: replaceAccessStatements(c.env.DB, userId, input),
          audit: c.var.audit,
          entry: {
            ...ACTION.changeAccess,
            outcome: 'granted',
            targetReference: userId,
            reason: input.reason,
          },
          refusals: [LAST_SYSTEM_ADMINISTRATOR],
        });
        return c.json({ ok: true as const });
      },
    )
    .put(
      '/:userId/status',
      requireAccountManager(ACTION.changeStatus),
      checkedBody(changeStatusSchema, ACTION.changeStatus, targetOf),
      zValidator('json', changeStatusSchema),
      async (c) => {
        const userId = c.req.param('userId');
        const { status, reason } = c.req.valid('json');
        const target = await loadTarget(c, ACTION.changeStatus, userId);
        if ('missing' in target) return target.missing;
        await commitChange(c.env.DB, {
          changes: [setStatusStatement(c.env.DB, userId, status)],
          audit: c.var.audit,
          entry: {
            ...(status === 'suspended' ? ACTION.suspend : ACTION.reactivate),
            outcome: 'granted',
            targetReference: userId,
            reason,
          },
          refusals: [LAST_SYSTEM_ADMINISTRATOR],
        });
        return c.json({ ok: true as const });
      },
    )
    .post(
      '/:userId/identities',
      requireAccountManager(ACTION.linkIdentity),
      checkedBody(linkIdentitySchema, ACTION.linkIdentity, targetOf),
      zValidator('json', linkIdentitySchema),
      async (c) => {
        const userId = c.req.param('userId');
        const input = c.req.valid('json');
        const target = await loadTarget(c, ACTION.linkIdentity, userId);
        if ('missing' in target) return target.missing;
        const found = await pendingFor(c, ACTION.linkIdentity, input, userId);
        if ('refused' in found) return found.refused;
        await commitChange(c.env.DB, {
          changes: bindIdentityStatements(c.env.DB, userId, found.pending),
          audit: c.var.audit,
          entry: {
            ...ACTION.linkIdentity,
            outcome: 'granted',
            targetReference: userId,
            reason: input.reason,
          },
        });
        return c.json({ ok: true as const }, 201);
      },
    );
