import { Hono } from 'hono';
import type { AppEnv } from '../platform/http/app-env';
import type { BackendModuleManifest } from '../platform/modules/manifest';

/**
 * The test-only example Module (OI-40): added through the test composition root
 * alone, with no change to the registry's or the platform's code or schema (BEH-021).
 */
export const exampleModule: BackendModuleManifest = {
  moduleId: 'example',
  displayName: 'โมดูลตัวอย่าง',
  dependencies: [],
  publicContracts: [],
  ownedTables: { prefix: 'example_', tables: [] },
  routes: new Hono<AppEnv>().get('/notes', (c) => c.json({ notes: [] as string[] })),
  permissions: { namespace: 'example', actions: ['note.read'] },
  eventSubscriptions: [],
  lifecycleHandlers: [],
  scheduledJobs: [],
  processingDeclaration: {
    version: 'example-1',
    purpose: 'ทดสอบการเพิ่มโมดูล (ข้อมูลสมมติ)',
    legalBasis: 'ไม่มี: ใช้ข้อมูลสมมติเท่านั้น',
    requiredData: [],
    recipients: [],
    retention: 'ไม่เก็บข้อมูล',
  },
};
