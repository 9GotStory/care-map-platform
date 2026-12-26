import type { User, UserAccountStatus } from '@shared/schemas/session';
import { env } from 'cloudflare:workers';
import { vi } from 'vitest';

interface AccountFixture {
  email: string;
  name?: string;
  role?: User['role'];
  serviceUnitCode?: string | null;
  isSystemAdministrator?: boolean;
  status?: UserAccountStatus;
}

/** Enters a made-up User Account straight into the database, where no System Administrator is needed. */
export async function enterAccount({
  email,
  name = 'สมมติ ทดสอบ',
  role = 'district_health_office_staff',
  serviceUnitCode = null,
  isSystemAdministrator = false,
  status = 'open',
}: AccountFixture): Promise<number> {
  const { meta } = await env.DB.prepare(
    `INSERT INTO user_account (email, name, role, service_unit_code, is_system_administrator, status)
     VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(email, name, role, serviceUnitCode, isSystemAdministrator ? 1 : 0, status)
    .run();
  return meta.last_row_id;
}

export async function closeAccount(id: number): Promise<void> {
  await env.DB.prepare(`UPDATE user_account SET status = 'closed' WHERE id = ?`).bind(id).run();
}

/** Everything the Audit Log holds, whole rows, oldest first: no route reads it yet. */
export async function auditLog(): Promise<Record<string, unknown>[]> {
  const { results } = await env.DB.prepare('SELECT * FROM audit_log ORDER BY id').all();
  return results;
}

/** Until `makeAuditLogWritable`, the database refuses every new entry. */
export async function makeAuditLogUnwritable(): Promise<void> {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  await env.DB.prepare(
    `CREATE TRIGGER test_audit_log_is_unwritable BEFORE INSERT ON audit_log
     BEGIN SELECT RAISE(ABORT, 'unwritable'); END`,
  ).run();
}

export async function makeAuditLogWritable(): Promise<void> {
  vi.restoreAllMocks();
  await env.DB.prepare('DROP TRIGGER IF EXISTS test_audit_log_is_unwritable').run();
}
