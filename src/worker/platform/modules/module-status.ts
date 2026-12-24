import {
  MODULE_ACTIVATION_STATUSES,
  type ModuleActivationStatus,
  type ModuleId,
} from '@shared/schemas/modules';
import type { BackendModuleManifest } from './manifest';

/**
 * What a Module may do now. Awaiting Re-approval stands in for Activated while the Module
 * declares another Processing Declaration version than the one approved: a condition the
 * platform works out, never a status it records (ADR-0040). A status that could not be read,
 * or is none of the four, is unknown, and always denies (BEH-008).
 */
export type ModuleStanding = ModuleActivationStatus | 'awaiting_reapproval' | 'unknown';

/** The latest change of a Module's status history, as far as it could be read. */
export interface RecordedStatus {
  status: unknown;
  /** The version declared when that change was made: the one it approved, if it Activated. */
  processingDeclarationVersion: unknown;
}

/**
 * Where the current status of every Module is read from. Tests replace it to
 * make a status unknown; the platform never trusts what it cannot recognise.
 */
export interface ModuleStatusSource {
  /** The latest recorded status of each Module that has one. */
  read(db: D1Database): Promise<ReadonlyMap<ModuleId, RecordedStatus>>;
}

/** What the platform compares a Module's recorded status with: the version it declares now. */
type DeclaringModule = Pick<BackendModuleManifest, 'moduleId' | 'processingDeclaration'>;

const isKnown = (value: unknown): value is ModuleActivationStatus =>
  (MODULE_ACTIVATION_STATUSES as readonly unknown[]).includes(value);

/**
 * The standing the latest recorded status gives a Module that declares this version: Not
 * Activated when none is recorded, unknown when it cannot be told, and Awaiting Re-approval
 * when it is Activated under another version than the one declared (ADR-0040).
 */
export function standingOf(
  latest: RecordedStatus | undefined,
  declaredVersion: string,
): ModuleStanding {
  if (!latest) return 'not_activated';
  if (!isKnown(latest.status)) return 'unknown';
  if (latest.status !== 'activated') return latest.status;
  // An approval is of one version: where that cannot be told, neither can the standing.
  const approved = latest.processingDeclarationVersion;
  if (typeof approved !== 'string' || approved === '') return 'unknown';
  return approved === declaredVersion ? 'activated' : 'awaiting_reapproval';
}

/**
 * Whether a Module's Lifecycle Obligations are met in a standing: in every one but Retired,
 * Awaiting Re-approval included (BEH-009, ADR-0040), and in none that cannot be told (BEH-008).
 */
export const meetsObligations = (standing: ModuleStanding | undefined): boolean =>
  standing !== undefined && standing !== 'retired' && standing !== 'unknown';

/** The standing of each Module; every one is unknown when the statuses cannot be read. */
export async function currentStandings(
  source: ModuleStatusSource,
  db: D1Database,
  modules: readonly DeclaringModule[],
): Promise<Map<ModuleId, ModuleStanding>> {
  const recorded = await source.read(db).catch(() => undefined);
  return new Map(
    modules.map(({ moduleId, processingDeclaration }): [ModuleId, ModuleStanding] => [
      moduleId,
      recorded ? standingOf(recorded.get(moduleId), processingDeclaration.version) : 'unknown',
    ]),
  );
}
