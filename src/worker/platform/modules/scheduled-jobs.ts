import { AuditLog, type AuditSink } from '../audit/audit-log';
import type { PlatformConfiguration } from '../configuration';
import { PersonHoldings } from '../lifecycle/person-holdings';
import { writeOperationalLog } from '../operational-log';
import { DeclaredEvents, EventRefusedError } from '../outbox/event-declaration';
import { Outbox } from '../outbox/outbox';
import type { BackendModuleManifest } from './manifest';
import { currentStandings, meetsObligations, type ModuleStatusSource } from './module-status';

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
  /** What the registered Modules hold about a Person, for disposing of it (#25). */
  personHoldings: PersonHoldings;
}

/**
 * A job a Module declares in its manifest (ADR-0015). The scheduler port starts it
 * at every tick; the job itself decides whether it has anything due.
 */
export interface ScheduledJob {
  jobId: string;
  /**
   * Whether it is part of a Lifecycle Obligation, and so runs in any status but Retired, and
   * while the Module is Awaiting Re-approval, as its lifecycle handlers do (BEH-009, ADR-0040).
   */
  obligation?: true;
  run(context: ScheduledJobContext): Promise<void>;
}

/**
 * Runs the Modules' scheduled jobs for one tick of the scheduler: only those of a Module
 * Activated under the version it declares, but for those that are part of a Lifecycle
 * Obligation. No job runs on an unknown status (BEH-008, BEH-009, ADR-0040).
 */
export async function runScheduledJobs(
  modules: readonly BackendModuleManifest[],
  statuses: ModuleStatusSource,
  { auditSink, ...tick }: SchedulerTick,
): Promise<void> {
  const { db, now, newId } = tick;
  const declaredEvents = new DeclaredEvents(modules);
  const withJobs = modules.filter((manifest) => manifest.scheduledJobs.length > 0);
  const current = await currentStandings(statuses, db, withJobs);
  for (const { moduleId, scheduledJobs } of withJobs) {
    const standing = current.get(moduleId);
    // Awaiting Re-approval stops normal work as Suspended does, and no more (ADR-0040).
    const obliged = meetsObligations(standing);
    for (const job of scheduledJobs) {
      if (standing !== 'activated' && !(obliged && job.obligation)) continue;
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
          outbox: new Outbox({ db, now, newId, declaredEvents, raisedBy: moduleId }),
          personHoldings: new PersonHoldings(modules),
        });
      } catch (error) {
        // One failed job must not stop the others. The error's message may carry data and is never
        // kept, but for a refused event's, which names its rule, its Module and its type alone.
        const refused = error instanceof EventRefusedError;
        writeOperationalLog({
          level: 'error',
          code: 'SCHEDULED_JOB_FAILED',
          message: refused ? `${process}: ${error.code}, ${error.message}` : process,
          correlationId,
        });
      }
    }
  }
}
