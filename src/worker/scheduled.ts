import type { AppDependencies } from './app';
import { geographicScopeProblem } from './geographic-scope-check';
import { MODULES } from './modules';
import { d1AuditSink } from './platform/audit/audit-log';
import { readConfiguration } from './platform/configuration';
import { d1ModuleStatusSource } from './platform/modules/module-status-repository';
import { runScheduledJobs } from './platform/modules/scheduled-jobs';
import { writeOperationalLog } from './platform/operational-log';
import { dispatchDue } from './platform/outbox/dispatcher';

/**
 * The scheduler port's Cloudflare adapter: the Worker's cron trigger runs the
 * outbox dispatcher, then the Modules' scheduled jobs (ADR-0012, ADR-0013). Tests
 * build it with the example Module.
 */
export function createScheduledHandler(
  overrides: AppDependencies = {},
): ExportedHandlerScheduledHandler<Cloudflare.Env> {
  const modules = overrides.modules ?? MODULES;
  const statuses = overrides.moduleStatuses ?? d1ModuleStatusSource;
  const now = overrides.now ?? (() => Date.now());
  const newId = overrides.newId ?? (() => crypto.randomUUID());
  const auditSink = overrides.auditSink ?? d1AuditSink;
  return async (_controller, env) => {
    await dispatchDue({ db: env.DB, modules, statuses, now, newId });
    const misconfigured = (problem: string) =>
      // No job runs on a configuration that is wrong, and the mistake is seen (ADR-0039).
      writeOperationalLog({
        level: 'error',
        code: 'CONFIGURATION_ERROR',
        message: problem,
        correlationId: newId(),
      });
    const read = readConfiguration(env as unknown as Record<string, unknown>);
    if ('problem' in read) return misconfigured(read.problem);
    const { configuration } = read;
    const scopeProblem = await geographicScopeProblem(env.DB, configuration.geographicScope);
    if (scopeProblem !== undefined) return misconfigured(scopeProblem);
    await runScheduledJobs(modules, statuses, {
      db: env.DB,
      configuration,
      now,
      newId,
      auditSink,
    });
  };
}
