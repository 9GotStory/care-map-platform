import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { AuditedAction } from '../audit/audit-log';
import type { AppEnv } from '../http/app-env';
import { refuse } from '../http/refusal';
import type { SignedInAccount } from '../accounts/account-repository';
import {
  authorize,
  type AuthorizationDecision,
  type ModulePermissions,
  type ProtectedField,
} from './authorization';

/**
 * Lets a request through only when the central service allows its action, and
 * hands the route the Organization Scope to apply inside its query. Checked
 * before the request is read, so every refusal is recorded (BEH-001, BEH-006).
 * `eventOf` names the Module's event the request is within, for its bounded grants
 * to count (#115).
 */
export const requirePermission = (
  permissions: ModulePermissions,
  action: string,
  audited: AuditedAction,
  fields: readonly ProtectedField[] = [],
  eventOf: (c: Context<AppEnv>) => string | undefined = () => undefined,
) =>
  requireDecision(
    (account, c) => authorize(account, { permissions, action, fields, event: eventOf(c) }),
    audited,
  );

/** The same, for an action that takes more than a role: the Module asks the central service itself. */
export const requireDecision = (
  decide: (account: SignedInAccount, c: Context<AppEnv>) => AuthorizationDecision,
  audited: AuditedAction,
) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const decision = decide(c.var.account, c);
    if (!decision.allowed) {
      return refuse(c, audited, {
        code: 'FORBIDDEN',
        message: 'This account may not do this',
        status: 403,
      });
    }
    // Before anything is read or changed: a use that cannot be recorded does not happen (BEH-047).
    for (const grantId of decision.grantsUsed) {
      await c.var.audit.record({
        ...audited,
        outcome: 'granted',
        targetReference: grantId,
        reason: 'BOUNDED_GRANT',
      });
    }
    c.set('organizationScope', decision.organizationScope);
    c.set('authorization', decision.context);
    await next();
    return undefined;
  });
