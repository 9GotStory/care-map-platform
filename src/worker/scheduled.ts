import type { AppDependencies } from './app';
import { MODULES } from './modules';
import { d1ModuleStatusSource } from './platform/modules/module-status-repository';
import { dispatchDue } from './platform/outbox/dispatcher';

/**
 * The scheduler port's Cloudflare adapter: the Worker's cron trigger runs the
 * outbox dispatcher (ADR-0012, ADR-0013). Tests build it with the example Module.
 */
export function createScheduledHandler(
  overrides: AppDependencies = {},
): ExportedHandlerScheduledHandler<Cloudflare.Env> {
  const modules = overrides.modules ?? MODULES;
  const statuses = overrides.moduleStatuses ?? d1ModuleStatusSource;
  const now = overrides.now ?? (() => Date.now());
  return async (_controller, env) => {
    await dispatchDue({ db: env.DB, modules, statuses, now });
  };
}
