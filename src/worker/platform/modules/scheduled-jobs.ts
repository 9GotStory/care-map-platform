import type { PlatformConfiguration } from '../configuration';
import { writeOperationalLog } from '../operational-log';
import type { BackendModuleManifest } from './manifest';
import { currentStatuses, type ModuleStatusSource } from './module-status';

/** What a scheduled job runs with: no request, and so no user and no AuthorizationContext. */
export interface ScheduledJobContext {
  db: D1Database;
  configuration: PlatformConfiguration;
  now: () => number;
}

/**
 * A job a Module declares in its manifest (ADR-0015). The scheduler port starts it
 * at every tick; the job itself decides whether it has anything due.
 */
export interface ScheduledJob {
  jobId: string;
  run(context: ScheduledJobContext): Promise<void>;
}

/**
 * Runs the Modules' scheduled jobs for one tick of the scheduler: only an Activated
 * Module's, and an unknown status counts as not (BEH-008, BEH-009).
 */
export async function runScheduledJobs(
  modules: readonly BackendModuleManifest[],
  statuses: ModuleStatusSource,
  context: ScheduledJobContext,
  newId: () => string,
): Promise<void> {
  const withJobs = modules.filter((manifest) => manifest.scheduledJobs.length > 0);
  const current = await currentStatuses(
    statuses,
    context.db,
    withJobs.map((manifest) => manifest.moduleId),
  );
  for (const { moduleId, scheduledJobs } of withJobs) {
    if (current.get(moduleId) !== 'activated') continue;
    for (const job of scheduledJobs) {
      try {
        await job.run(context);
      } catch {
        // One failed job must not stop the others. The error's message may carry data and is never kept.
        writeOperationalLog({
          level: 'error',
          code: 'SCHEDULED_JOB_FAILED',
          message: `${moduleId}/${job.jobId}`,
          correlationId: newId(),
        });
      }
    }
  }
}
