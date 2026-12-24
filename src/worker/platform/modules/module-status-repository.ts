import {
  REVIEW_KINDS,
  type ModuleActivationStatus,
  type ModuleId,
  type ModuleStatusChange,
  type ReviewReferences,
} from '@shared/schemas/modules';
import type { Condition } from '../condition';
import type { ModuleStatusSource } from './module-status';

/** The Module status history in D1: Platform Layer tables only (ADR-0014). */

/** Its rows are written only for a registered Module, so their IDs are taken as Module IDs. */
export const d1ModuleStatusSource: ModuleStatusSource = {
  async read(db) {
    const { results } = await db
      .prepare(
        `SELECT module_id, to_status, processing_declaration_version
           FROM platform_module_status_change c
          WHERE sequence = (SELECT MAX(sequence) FROM platform_module_status_change
                             WHERE module_id = c.module_id)`,
      )
      .all<{ module_id: ModuleId; to_status: string; processing_declaration_version: string }>();
    return new Map(
      results.map((row) => [
        row.module_id,
        { status: row.to_status, processingDeclarationVersion: row.processing_declaration_version },
      ]),
    );
  },
};

/** One entry of a Module's status history. */
export interface StatusHistoryEntry {
  sequence: number;
  fromStatus: ModuleActivationStatus;
  toStatus: ModuleActivationStatus;
  processingDeclarationVersion: string;
  /** The reviews a change to Activated cited, by kind; a change that cited none has none. */
  reviewReferences: ReviewReferences | null;
  reason: string;
  approvedBy: { userId: string; displayName: string };
  changedAt: string;
}

interface HistoryRow {
  sequence: number;
  from_status: ModuleActivationStatus;
  to_status: ModuleActivationStatus;
  processing_declaration_version: string;
  purpose_and_legal_basis_review_reference: string | null;
  security_review_reference: string | null;
  migration_verification_reference: string | null;
  reason: string;
  approved_by: string;
  approver_name: string;
  changed_at: string;
}

/** A Module's status history, oldest first. */
export async function statusHistory(
  db: D1Database,
  moduleId: ModuleId,
): Promise<StatusHistoryEntry[]> {
  const { results } = await db
    .prepare(
      `SELECT c.sequence, c.from_status, c.to_status, c.processing_declaration_version,
              c.purpose_and_legal_basis_review_reference, c.security_review_reference,
              c.migration_verification_reference, c.reason, c.approved_by,
              a.display_name AS approver_name, c.changed_at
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
    reviewReferences: referencesByKind(row),
    reason: row.reason,
    approvedBy: { userId: row.approved_by, displayName: row.approver_name },
    changedAt: row.changed_at,
  }));
}

/**
 * The references a row holds by kind. A row written before they were kept by kind holds
 * none of the three, and its plain list names no kind, so it is not read as one (#75).
 */
function referencesByKind(row: HistoryRow): ReviewReferences | null {
  const {
    purpose_and_legal_basis_review_reference: purposeAndLegalBasisReview,
    security_review_reference: securityReview,
    migration_verification_reference: migrationVerification,
  } = row;
  return purposeAndLegalBasisReview !== null &&
    securityReview !== null &&
    migrationVerification !== null
    ? { purposeAndLegalBasisReview, securityReview, migrationVerification }
    : null;
}

/** The error a change fails with when what it was made on condition of no longer holds. */
export const REFUSED_MEANWHILE = /CHECK constraint failed: sequence >= 1/;

/**
 * The change as the next entry of the history; a second change from the same status collides.
 * With `unless`, it is written only while that condition does not hold: no entry is numbered 0,
 * so the database refuses it, and the whole batch with it.
 */
export function recordStatusChangeStatement(
  db: D1Database,
  entry: {
    moduleId: ModuleId;
    sequence: number;
    fromStatus: ModuleActivationStatus;
    change: ModuleStatusChange;
    approvedBy: string;
    changedAt: string;
    unless?: Condition;
  },
): D1PreparedStatement {
  const { sql, binds } = entry.unless ?? { sql: '0', binds: [] };
  const reviews = entry.change.status === 'activated' ? entry.change.reviewReferences : undefined;
  return db
    .prepare(
      `INSERT INTO platform_module_status_change (module_id, sequence, from_status, to_status,
         processing_declaration_version, purpose_and_legal_basis_review_reference,
         security_review_reference, migration_verification_reference, review_references,
         reason, approved_by, changed_at)
       VALUES (?, CASE WHEN ${sql} THEN 0 ELSE ? END, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      entry.moduleId,
      ...binds,
      entry.sequence,
      entry.fromStatus,
      entry.change.status,
      entry.change.processingDeclarationVersion,
      reviews?.purposeAndLegalBasisReview ?? null,
      reviews?.securityReview ?? null,
      reviews?.migrationVerification ?? null,
      // The list a Worker deployed before migration 0037 reads; dropped with its column.
      JSON.stringify(reviews ? REVIEW_KINDS.map((kind) => reviews[kind]) : []),
      entry.change.reason,
      entry.approvedBy,
      entry.changedAt,
    );
}
