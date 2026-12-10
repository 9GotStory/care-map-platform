import { createMiddleware } from 'hono/factory';
import type { HeldPermissionSet } from '@shared/schemas/access';
import type { AuditedAction } from '../audit/audit-log';
import type { AppEnv } from './app-env';
import { refuse } from './refusal';

/**
 * Lets a request through only for holders of the permission set. Checked before
 * the request is read, so every refusal is recorded, malformed or not.
 */
export const requirePermissionSet = (
  set: HeldPermissionSet,
  action: AuditedAction,
  message: string,
) =>
  createMiddleware<AppEnv>(async (c, next) => {
    if (!c.var.account.permissionSets.includes(set)) {
      return refuse(c, action, { code: 'FORBIDDEN', message, status: 403 });
    }
    await next();
    return undefined;
  });
