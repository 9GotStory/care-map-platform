import type { BackendModuleManifest } from '../platform/modules/manifest';
import type { ModuleStatusSource } from '../platform/modules/module-status';

/** The prefix of a test Module's tables: its Module ID in the letters an SQL name may have. */
export const tablePrefixOf = (moduleId: string) => `${moduleId.replaceAll('-', '_')}_`;

/**
 * A status port for tests: each named Module in the status given, as approved under the
 * Processing Declaration version its manifest declares, so that none is Awaiting Re-approval.
 */
export function recordedStatuses(
  modules: readonly BackendModuleManifest[],
  statuses: Iterable<readonly [string, unknown]>,
): ModuleStatusSource {
  const recorded = new Map(
    [...statuses].map(([moduleId, status]) => {
      const manifest = modules.find((registered) => registered.moduleId === moduleId);
      // Without a version the status would read as unknown, and a denial pass for that alone.
      if (!manifest) throw new Error(`${moduleId} is given a status, and is not among the Modules`);
      return [
        manifest.moduleId,
        { status, processingDeclarationVersion: manifest.processingDeclaration.version },
      ] as const;
    }),
  );
  return { read: async () => recorded };
}

/** The Module as a deploy that declares another Processing Declaration version registers it. */
export const declaringVersion = <M extends BackendModuleManifest>(
  manifest: M,
  version: string,
): M => ({
  ...manifest,
  processingDeclaration: { ...manifest.processingDeclaration, version },
});

/**
 * The Module as an earlier deploy declared it: a status recorded for it then leaves the Module
 * registered now Awaiting Re-approval (ADR-0040).
 */
export const asDeclaredEarlier = (manifest: BackendModuleManifest): BackendModuleManifest =>
  declaringVersion(manifest, `${manifest.processingDeclaration.version}-earlier`);

/** Dependencies read through such a status port, unless they bring a status port of their own. */
export const withStatuses = <D extends { modules: readonly BackendModuleManifest[] }>(
  dependencies: D,
  statuses: Iterable<readonly [string, unknown]>,
): D & { moduleStatuses: ModuleStatusSource } => ({
  moduleStatuses: recordedStatuses(dependencies.modules, statuses),
  ...dependencies,
});

/** One synthetic reference for each review that becoming Activated requires (ADR-0040). */
export const SYNTHETIC_REVIEWS = {
  purposeAndLegalBasisReview: 'PLBR-SYN-TEST-001',
  securityReview: 'SECURITY-SYN-TEST-001',
  migrationVerification: 'MIGRATION-SYN-TEST-001',
};

/** What a change to this status cites: only becoming Activated cites reviews (ADR-0040). */
export const reviewsCitedFor = (status: string) =>
  status === 'activated' ? { reviewReferences: SYNTHETIC_REVIEWS } : {};

/** Activates a Module for API tests with a synthetic approval, as local fixtures do (#10). */
export async function activateModule(
  db: D1Database,
  moduleId: string,
  processingDeclarationVersion: string,
  approvedBy: string,
): Promise<void> {
  const { purposeAndLegalBasisReview, securityReview, migrationVerification } = SYNTHETIC_REVIEWS;
  const cited = [purposeAndLegalBasisReview, securityReview, migrationVerification];
  await db
    .prepare(
      `INSERT INTO platform_module_status_change (module_id, sequence, from_status, to_status,
         processing_declaration_version, purpose_and_legal_basis_review_reference,
         security_review_reference, migration_verification_reference, review_references,
         reason, approved_by, changed_at)
       VALUES (?, 1, 'not_activated', 'activated', ?, ?, ?, ?, ?,
         'เปิดใช้สำหรับการทดสอบ (ข้อมูลสมมติ)', ?, '2026-12-10T00:00:00.000Z')`,
    )
    .bind(moduleId, processingDeclarationVersion, ...cited, JSON.stringify(cited), approvedBy)
    .run();
}
