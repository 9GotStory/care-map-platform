import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../http/app-env';
import { refuse, type Refusal } from '../http/refusal';
import type { BackendModuleManifest } from './manifest';
import { currentStandings, type ModuleStanding, type ModuleStatusSource } from './module-status';

type NotServed = Pick<Refusal, 'code' | 'message'>;

const NOT_ACTIVATED: NotServed = {
  code: 'MODULE_NOT_ACTIVATED',
  message: 'This Module is not Activated',
};

/** Why a Module in each standing but Activated is not served. */
const REFUSAL: Record<Exclude<ModuleStanding, 'activated'>, NotServed> = {
  not_activated: NOT_ACTIVATED,
  suspended: NOT_ACTIVATED,
  retired: NOT_ACTIVATED,
  awaiting_reapproval: {
    code: 'MODULE_AWAITING_REAPPROVAL',
    message: 'This Module is Awaiting Re-approval of the Processing Declaration it declares',
  },
  unknown: {
    code: 'MODULE_STATUS_UNKNOWN',
    message: 'The Module Activation Status cannot be determined, so access is denied',
  },
};

/**
 * Every path of a Module passes here first: only a Module Activated under the Processing
 * Declaration version it declares is served (BEH-008, ADR-0040).
 */
export const requireActivated = (manifest: BackendModuleManifest, source: ModuleStatusSource) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const { moduleId } = manifest;
    const standing =
      (await currentStandings(source, c.env.DB, [manifest])).get(moduleId) ?? 'unknown';
    if (standing === 'activated') {
      await next();
      return undefined;
    }
    return refuse(c, { moduleId, action: 'module.request' }, { ...REFUSAL[standing], status: 403 });
  });
