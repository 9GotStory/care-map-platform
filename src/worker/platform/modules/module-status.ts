import {
  MODULE_ACTIVATION_STATUSES,
  type ModuleActivationStatus,
  type ModuleStatusChange,
} from '@shared/schemas/modules';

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

export const d1ModuleStatusSource: ModuleStatusSource = {
  async read(db) {
    const { results } = await db
      .prepare(
        `SELECT module_id, to_status FROM platform_module_status_change c
          WHERE sequence = (SELECT MAX(sequence) FROM platform_module_status_change
                             WHERE module_id = c.module_id)`,
      )
      .all<{ module_id: string; to_status: string }>();
    return new Map(results.map((row) => [row.module_id, row.to_status]));
  },
};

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

/** One entry of a Module's status history. */
export interface StatusHistoryEntry {
  sequence: number;
  fromStatus: ModuleActivationStatus;
  toStatus: ModuleActivationStatus;
  processingDeclarationVersion: string;
  reviewReferences: string[];
  reason: string;
  approvedBy: { userId: string; displayName: string };
  changedAt: string;
}

interface HistoryRow {
  sequence: number;
  from_status: ModuleActivationStatus;
  to_status: ModuleActivationStatus;
  processing_declaration_version: string;
  review_references: string;
  reason: string;
  approved_by: string;
  approver_name: string;
  changed_at: string;
}

/** A Module's status history, oldest first. */
export async function statusHistory(
  db: D1Database,
  moduleId: string,
): Promise<StatusHistoryEntry[]> {
  const { results } = await db
    .prepare(
      `SELECT c.sequence, c.from_status, c.to_status, c.processing_declaration_version,
              c.review_references, c.reason, c.approved_by, a.display_name AS approver_name,
              c.changed_at
         FROM platform_module_status_change c
         JOIN platform_user_account a ON a.user_id = c.approved_by
        WHERE c.module_id = ? ORDER BY c.sequence`,
    )
    .bind(moduleId)
    .all<HistoryRow>();
  return results.map((row) => ({
    sequence: row.sequence,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    processingDeclarationVersion: row.processing_declaration_version,
    reviewReferences: JSON.parse(row.review_references) as string[],
    reason: row.reason,
    approvedBy: { userId: row.approved_by, displayName: row.approver_name },
    changedAt: row.changed_at,
  }));
}

/** The change as the next entry of the history; a second change from the same status collides. */
export function recordStatusChangeStatement(
  db: D1Database,
  entry: {
    moduleId: string;
    sequence: number;
    fromStatus: ModuleActivationStatus;
    change: ModuleStatusChange;
    approvedBy: string;
    changedAt: string;
  },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO platform_module_status_change (module_id, sequence, from_status, to_status,
         processing_declaration_version, review_references, reason, approved_by, changed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      entry.moduleId,
      entry.sequence,
      entry.fromStatus,
      entry.change.status,
      entry.change.processingDeclarationVersion,
      JSON.stringify(entry.change.reviewReferences),
      entry.change.reason,
      entry.approvedBy,
      entry.changedAt,
    );
}
