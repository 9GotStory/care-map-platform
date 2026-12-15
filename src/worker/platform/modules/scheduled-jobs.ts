import { AuditLog, type AuditSink } from '../audit/audit-log';
import type { PlatformConfiguration } from '../configuration';
import { writeOperationalLog } from '../operational-log';
import { Outbox } from '../outbox/outbox';
import type { BackendModuleManifest } from './manifest';
import { currentStatuses, type ModuleStatusSource } from './module-status';

/** What every tick of the scheduler runs on. */
interface SchedulerEnvironment {
  db: D1Database;
  configuration: PlatformConfiguration;
  now: () => number;
  newId: () => string;
}

/** What one tick of the scheduler brings to every job. */
export interface SchedulerTick extends SchedulerEnvironment {
  auditSink: AuditSink;
}

/** What a scheduled job runs with: no request, and so no user and no AuthorizationContext. */
export interface ScheduledJobContext extends SchedulerEnvironment {
  /** Records what the job changes as the system's own doing, under no one's authority. */
  audit: AuditLog;
  outbox: Outbox;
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
  { auditSink, ...tick }: SchedulerTick,
): Promise<void> {
  const { db, now, newId } = tick;
  const withJobs = modules.filter((manifest) => manifest.scheduledJobs.length > 0);
  const current = await currentStatuses(
    statuses,
    db,
    withJobs.map((manifest) => manifest.moduleId),
  );
  for (const { moduleId, scheduledJobs } of withJobs) {
    if (current.get(moduleId) !== 'activated') continue;
    for (const job of scheduledJobs) {
      const process = `${moduleId}/${job.jobId}`;
      const correlationId = newId();
      try {
        await job.run({
          ...tick,
          audit: new AuditLog({
            db,
            sink: auditSink,
            actor: { type: 'system', process },
            authorizationContext: { roles: [], permissionSets: [] },
            correlationId,
            now,
            newId,
          }),
          outbox: new Outbox({ db, now, newId }),
        });
      } catch {
        // One failed job must not stop the others. The error's message may carry data and is never kept.
        writeOperationalLog({
          level: 'error',
          code: 'SCHEDULED_JOB_FAILED',
          message: process,
          correlationId,
        });
      }
    }
  }
}
