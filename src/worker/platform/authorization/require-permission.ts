import { createMiddleware } from 'hono/factory';
import type { AuditedAction } from '../audit/audit-log';
import type { AppEnv } from '../http/app-env';
import { refuse } from '../http/refusal';
import { authorize, type ModulePermissions, type ProtectedField } from './authorization';

/**
 * Lets a request through only when the central service allows its action, and
 * hands the route the Organization Scope to apply inside its query. Checked
 * before the request is read, so every refusal is recorded (BEH-001, BEH-006).
 */
export const requirePermission = (
  permissions: ModulePermissions,
  action: string,
  audited: AuditedAction,
  fields: readonly ProtectedField[] = [],
) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const decision = authorize(c.var.account, { permissions, action, fields });
    if (!decision.allowed) {
      return refuse(c, audited, {
        code: 'FORBIDDEN',
        message: 'This account may not do this',
        status: 403,
      });
    }
    c.set('organizationScope', decision.organizationScope);
    c.set('authorization', decision.context);
    await next();
    return undefined;
  });
