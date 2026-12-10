import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../http/app-env';
import { refuse } from '../http/refusal';
import { currentStatuses, type ModuleStatusSource } from './module-status';

/** Every path of a Module passes here first: only an Activated Module is served (BEH-008). */
export const requireActivated = (moduleId: string, source: ModuleStatusSource) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const status = (await currentStatuses(source, c.env.DB, [moduleId])).get(moduleId);
    if (status === 'activated') {
      await next();
      return undefined;
    }
    if (status === 'unknown') {
      return refuse(
        c,
        { moduleId, action: 'module.request' },
        {
          code: 'MODULE_STATUS_UNKNOWN',
          message: 'The Module Activation Status cannot be determined, so access is denied',
          status: 403,
        },
      );
    }
    return refuse(
      c,
      { moduleId, action: 'module.request' },
      { code: 'MODULE_NOT_ACTIVATED', message: 'This Module is not Activated', status: 403 },
    );
  });
