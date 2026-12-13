/**
 * What the registry's backend and frontend manifests share (ADR-0015): the
 * Module ID they agree on and the name it is shown under.
 */
export const REGISTRY_MODULE = {
  moduleId: 'registry',
  displayName: 'ทะเบียนกลุ่มเปราะบาง',
} as const;

/** Where the registry serves its master data, under its Module path (#9). */
export const REGISTRY_MASTER_DATA_PATH = '/master-data';

/**
 * The Domain Event written with every master data change: which kind and which
 * code, and the new version as the aggregate version. Nothing subscribes yet.
 */
export const MASTER_DATA_CHANGED = { eventType: 'registry.master-data-changed', schemaVersion: 1 };
