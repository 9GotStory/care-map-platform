import type { Context } from 'hono';
import type { AuditLog } from '../../platform/audit/audit-log';
import type { OrganizationScope } from '../../platform/authorization/authorization';
import type { SubdistrictBoundaries } from '../../platform/geography/subdistrict-boundaries';
import type { AppEnv } from '../../platform/http/app-env';
import type { Outbox } from '../../platform/outbox/outbox';

/**
 * What a named operation of the registry works with for one request, whether one of its own
 * routes performs it or a Feature Module asks for it through the Public Contract (#114).
 */
export interface RegistryWriter {
  db: D1Database;
  organizationScope: OrganizationScope;
  audit: AuditLog;
  outbox: Outbox;
  subdistrictBoundaries: SubdistrictBoundaries;
  /** The User ID of whoever acts: the recorder of every fact written. */
  userId: string;
  now(): number;
  newId(): string;
}

/** The same, for one of the registry's own routes. */
export const writerOf = (c: Context<AppEnv>): RegistryWriter => ({
  db: c.env.DB,
  organizationScope: c.var.organizationScope,
  audit: c.var.audit,
  outbox: c.var.outbox,
  subdistrictBoundaries: c.var.configuration.subdistrictBoundaries,
  userId: c.var.account.userId,
  now: c.var.now,
  newId: c.var.newId,
});
