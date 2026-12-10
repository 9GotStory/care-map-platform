import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../http/app-env';
import { PLATFORM_MODULE_ID, type AuditedAction } from '../audit/audit-log';
import { checkedBody, refuse } from '../http/refusal';
import { commitChange } from '../transactions';
import type { Access } from '@shared/schemas/access';
import {
  changeAccessSchema,
  changeStatusSchema,
  createAccountSchema,
  grantDecisionSchema,
  linkIdentitySchema,
  userIdSchema,
} from '@shared/schemas/accounts';
import { accessProblem, addsGuardedGrant, holdsGuardedGrant } from './access-model';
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
import {
  accountsWithPendingGrantRequest,
  decideGrantStatement,
  findGrantRequest,
  requestGrantStatement,
  type NewGrantRequest,
  type GrantRequest,
} from './grant-request';
import { findPendingSignIn, type PendingSignIn } from './pending-sign-in';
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
  list: { moduleId: PLATFORM_MODULE_ID, action: 'account.list' },
  read: { moduleId: PLATFORM_MODULE_ID, action: 'account.read' },
  create: { moduleId: PLATFORM_MODULE_ID, action: 'account.create' },
  changeAccess: { moduleId: PLATFORM_MODULE_ID, action: 'account.access.change' },
  changeStatus: { moduleId: PLATFORM_MODULE_ID, action: 'account.status.change' },
  linkIdentity: { moduleId: PLATFORM_MODULE_ID, action: 'account.identity.link' },
  requestGrant: { moduleId: PLATFORM_MODULE_ID, action: 'account.grant.request' },
  approveGrant: { moduleId: PLATFORM_MODULE_ID, action: 'account.grant.approve' },
  rejectGrant: { moduleId: PLATFORM_MODULE_ID, action: 'account.grant.reject' },
  suspend: { moduleId: PLATFORM_MODULE_ID, action: 'account.suspend' },
  reactivate: { moduleId: PLATFORM_MODULE_ID, action: 'account.reactivate' },
} satisfies Record<string, AuditedAction>;

const isAdministrator = (c: Context<AppEnv>) =>
  c.var.account.roles.some((assignment) => assignment.role === 'system_administrator');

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
const requireAccountManager = (
  action: AuditedAction,
  { ownAccount }: { ownAccount: 'refused' | 'n/a' },
) =>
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
 * Saves a Grant Request in place of a change that gives or restores a guarded
 * grant, and answers that it waits for another System Administrator (ADR-0038).
 */
async function requestGrant(
  c: Context<AppEnv>,
  action: AuditedAction,
  account: SignedInAccount,
  request: Pick<NewGrantRequest, 'kind' | 'proposedAccess' | 'identity' | 'reason'>,
) {
  if (await findGrantRequest(c.env.DB, account.userId, 'pending')) {
    return refuse(c, action, {
      code: 'REQUEST_PENDING',
      message: 'A grant request for this account is waiting for a decision',
      status: 409,
      target: account.userId,
    });
  }
  await commitChange(c.env.DB, {
    changes: [
      requestGrantStatement(c.env.DB, {
        ...request,
        requestId: c.var.newId(),
        userId: account.userId,
        baseVersion: account.accessVersion,
        requestedBy: c.var.account.userId,
        requestedAt: nowIso(c),
      }),
    ],
    audit: c.var.audit,
    entry: {
      ...ACTION.requestGrant,
      outcome: 'granted',
      targetReference: account.userId,
      reason: request.reason,
    },
  });
  return c.json({ pending: true as const }, 202);
}

/**
 * The request the decider saw, if it still waits. One decided meanwhile, or put
 * in its place, is refused as stale; an unknown one as not found.
 */
async function requestToDecide(
  c: Context<AppEnv>,
  action: AuditedAction,
  userId: string,
  requestId: string,
): Promise<{ request: GrantRequest } | { refused: Refused }> {
  const request = await findGrantRequest(c.env.DB, userId, { requestId });
  if (request?.status === 'pending') return { request };
  return {
    refused: await refuse(c, action, {
      ...(request
        ? { code: 'REQUEST_STALE', message: 'This request has already been decided', status: 409 }
        : { code: 'NOT_FOUND', message: 'No such grant request for this account', status: 404 }),
      target: userId,
    }),
  };
}

const STALE_MESSAGE =
  'The account or the requester has changed since the request was made; reject it and ask again';

/** What the database raises when an approval no longer fits the account (migration 0004). */
const STALE_IN_DATABASE =
  /grant request (stale|already decided)|UNIQUE constraint failed: platform_external_identity/;

const nowIso = (c: Context<AppEnv>) => new Date(c.var.now()).toISOString();

/** The change an approved request makes. */
function grantedChange(db: D1Database, userId: string, request: GrantRequest) {
  switch (request.kind) {
    case 'access':
      return replaceAccessStatements(db, userId, request.proposedAccess);
    case 'reactivation':
      return [setStatusStatement(db, userId, 'approved')];
    case 'identity':
      return bindIdentityStatements(db, userId, request.identity);
  }
}

export const accountRoutes = new Hono<AppEnv>()
  .get('/', requireAccountManager(ACTION.list, { ownAccount: 'n/a' }), async (c) => {
    const accounts = await listAccounts(c.env.DB);
    const waiting = await accountsWithPendingGrantRequest(c.env.DB);
    await c.var.audit.record({
      ...ACTION.list,
      outcome: 'granted',
      details: { list: 'accounts', filters: {}, resultCount: accounts.length },
    });
    return c.json({
      accounts: accounts.map((account) => ({
        ...summary(account),
        grantRequestPending: waiting.has(account.userId),
      })),
    });
  })
  .get('/:userId', requireAccountManager(ACTION.read, { ownAccount: 'n/a' }), async (c) => {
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
    const request = await findGrantRequest(c.env.DB, userId, 'pending');
    const grantRequest = request
      ? {
          requestId: request.requestId,
          kind: request.kind,
          proposedAccess: request.proposedAccess,
          reason: request.reason,
          requestedBy: request.requestedBy,
          requestedAt: request.requestedAt,
          ...(request.kind === 'identity' && {
            identity: {
              issuer: request.identity.issuer,
              signInReference: await signInReference(request.identity),
              email: request.identity.email,
            },
          }),
        }
      : null;
    return c.json({ account: { ...summary(target.account), identities, grantRequest } });
  })
  .post(
    '/',
    requireAccountManager(ACTION.create, { ownAccount: 'n/a' }),
    checkedBody(createAccountSchema, ACTION.create, targetOf),
    zValidator('json', createAccountSchema),
    async (c) => {
      const input = c.req.valid('json');
      const invalid = await invalidAccess(c, ACTION.create, input);
      if (invalid) return invalid;
      if (holdsGuardedGrant(input)) {
        return refuse(c, ACTION.create, {
          code: 'GRANT_NEEDS_APPROVAL',
          message: 'Create the account first; this grant then needs another System Administrator',
          status: 422,
        });
      }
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
    requireAccountManager(ACTION.changeAccess, { ownAccount: 'refused' }),
    checkedBody(changeAccessSchema, ACTION.changeAccess, targetOf),
    zValidator('json', changeAccessSchema),
    async (c) => {
      const userId = c.req.param('userId');
      const input = c.req.valid('json');
      const invalid = await invalidAccess(c, ACTION.changeAccess, input, userId);
      if (invalid) return invalid;
      const target = await loadTarget(c, ACTION.changeAccess, userId);
      if ('missing' in target) return target.missing;
      if (addsGuardedGrant(target.account, input)) {
        return requestGrant(c, ACTION.changeAccess, target.account, {
          kind: 'access',
          proposedAccess: { roles: input.roles, permissionSets: input.permissionSets },
          reason: input.reason,
        });
      }
      await commitChange(c.env.DB, {
        changes: replaceAccessStatements(c.env.DB, userId, input),
        audit: c.var.audit,
        entry: {
          ...ACTION.changeAccess,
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
    requireAccountManager(ACTION.changeStatus, { ownAccount: 'refused' }),
    checkedBody(changeStatusSchema, ACTION.changeStatus, targetOf),
    zValidator('json', changeStatusSchema),
    async (c) => {
      const userId = c.req.param('userId');
      const { status, reason } = c.req.valid('json');
      const target = await loadTarget(c, ACTION.changeStatus, userId);
      if ('missing' in target) return target.missing;
      const account = target.account;
      if (status === 'approved' && account.status === 'suspended' && holdsGuardedGrant(account)) {
        return requestGrant(c, ACTION.changeStatus, account, {
          kind: 'reactivation',
          proposedAccess: { roles: account.roles, permissionSets: account.permissionSets },
          reason,
        });
      }
      await commitChange(c.env.DB, {
        changes: [setStatusStatement(c.env.DB, userId, status)],
        audit: c.var.audit,
        entry: {
          ...(status === 'suspended' ? ACTION.suspend : ACTION.reactivate),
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
    requireAccountManager(ACTION.linkIdentity, { ownAccount: 'refused' }),
    checkedBody(linkIdentitySchema, ACTION.linkIdentity, targetOf),
    zValidator('json', linkIdentitySchema),
    async (c) => {
      const userId = c.req.param('userId');
      const input = c.req.valid('json');
      const target = await loadTarget(c, ACTION.linkIdentity, userId);
      if ('missing' in target) return target.missing;
      const found = await pendingFor(c, ACTION.linkIdentity, input, userId);
      if ('refused' in found) return found.refused;
      if (holdsGuardedGrant(target.account)) {
        const { roles, permissionSets } = target.account;
        return requestGrant(c, ACTION.linkIdentity, target.account, {
          kind: 'identity',
          proposedAccess: { roles, permissionSets },
          identity: found.pending,
          reason: input.reason,
        });
      }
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
  )
  .post(
    '/:userId/grant-request/approve',
    requireAccountManager(ACTION.approveGrant, { ownAccount: 'refused' }),
    checkedBody(grantDecisionSchema, ACTION.approveGrant, targetOf),
    zValidator('json', grantDecisionSchema),
    async (c) => {
      const userId = c.req.param('userId');
      const { requestId, reason } = c.req.valid('json');
      const found = await requestToDecide(c, ACTION.approveGrant, userId, requestId);
      if ('refused' in found) return found.refused;
      const { request } = found;
      if (request.requestedBy.userId === c.var.account.userId) {
        return refuse(c, ACTION.approveGrant, {
          code: 'SECOND_APPROVER_REQUIRED',
          message: 'Another System Administrator must approve this request',
          status: 403,
          target: userId,
        });
      }
      const target = await loadTarget(c, ACTION.approveGrant, userId);
      if ('missing' in target) return target.missing;
      const requester = await findAccount(c.env.DB, request.requestedBy.userId);
      const requesterStands =
        requester?.status === 'approved' &&
        requester.roles.some((assignment) => assignment.role === 'system_administrator');
      if (!requesterStands || target.account.accessVersion !== request.baseVersion) {
        return refuse(c, ACTION.approveGrant, {
          code: 'REQUEST_STALE',
          message: STALE_MESSAGE,
          status: 409,
          target: userId,
        });
      }
      await commitChange(c.env.DB, {
        changes: [
          decideGrantStatement(c.env.DB, 'approved', {
            requestId: request.requestId,
            decidedBy: c.var.account.userId,
            decidedAt: nowIso(c),
            reason,
          }),
          ...grantedChange(c.env.DB, userId, request),
        ],
        audit: c.var.audit,
        entry: { ...ACTION.approveGrant, outcome: 'granted', targetReference: userId, reason },
        // Checked again inside the batch (migration 0004): a change, a decision or a
        // link that landed after the checks above leaves the request stale.
        refusals: [{ matches: STALE_IN_DATABASE, code: 'REQUEST_STALE', message: STALE_MESSAGE }],
      });
      return c.json({ ok: true as const });
    },
  )
  .post(
    '/:userId/grant-request/reject',
    requireAccountManager(ACTION.rejectGrant, { ownAccount: 'refused' }),
    checkedBody(grantDecisionSchema, ACTION.rejectGrant, targetOf),
    zValidator('json', grantDecisionSchema),
    async (c) => {
      const userId = c.req.param('userId');
      const { requestId, reason } = c.req.valid('json');
      const found = await requestToDecide(c, ACTION.rejectGrant, userId, requestId);
      if ('refused' in found) return found.refused;
      const { request } = found;
      await commitChange(c.env.DB, {
        changes: [
          decideGrantStatement(c.env.DB, 'rejected', {
            requestId: request.requestId,
            decidedBy: c.var.account.userId,
            decidedAt: nowIso(c),
            reason,
          }),
        ],
        audit: c.var.audit,
        entry: { ...ACTION.rejectGrant, outcome: 'granted', targetReference: userId, reason },
        // An approval that won the race leaves nothing to reject.
        refusals: [{ matches: STALE_IN_DATABASE, code: 'REQUEST_STALE', message: STALE_MESSAGE }],
      });
      return c.json({ ok: true as const });
    },
  );
