import { MODULE_ACTIVATION_STATUSES, type ModuleActivationStatus } from '@shared/schemas/modules';

/** A status that could not be read, or is none of the four: it always denies (BEH-008). */
export type KnownOrUnknownStatus = ModuleActivationStatus | 'unknown';

/**
 * Where the current status of every Module is read from. Tests replace it to
 * make a status unknown; the platform never trusts what it cannot recognise.
 */
export interface ModuleStatusSource {
  /** The latest recorded status of each Module that has one. */
  read(db: D1Database): Promise<ReadonlyMap<string, unknown>>;
}

const isKnown = (value: unknown): value is ModuleActivationStatus =>
  (MODULE_ACTIVATION_STATUSES as readonly unknown[]).includes(value);

/** The status of each named Module: Not Activated when none is recorded, unknown when it cannot be told. */
export async function currentStatuses(
  source: ModuleStatusSource,
  db: D1Database,
  moduleIds: readonly string[],
): Promise<Map<string, KnownOrUnknownStatus>> {
  const recorded = await source.read(db).catch(() => undefined);
  return new Map(
    moduleIds.map((moduleId): [string, KnownOrUnknownStatus] => {
      if (!recorded) return [moduleId, 'unknown'];
      if (!recorded.has(moduleId)) return [moduleId, 'not_activated'];
      const status = recorded.get(moduleId);
      return [moduleId, isKnown(status) ? status : 'unknown'];
    }),
  );
}
