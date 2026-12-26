import { roleSchema, type UserAccountStatus } from '@shared/schemas/session';
import type { NewUserAccount, UserAccount, UserAccountDetails } from '@shared/schemas/user-account';
import { accountEntryStatement, type AccountAction } from './audit-log-repository';
import { holdsServiceUnit } from './thaiphc-copy-repository';

interface UserAccountRow {
  id: number;
  email: string;
  name: string;
  role: string | null;
  is_system_administrator: number;
  status: UserAccountStatus;
  service_unit_code: string | null;
  service_unit_name: string | null;
}

const SELECT = `
  SELECT id, email, user_account.name, role, is_system_administrator, status, service_unit_code,
    service_unit.name AS service_unit_name
  FROM user_account LEFT JOIN service_unit ON service_unit.code = service_unit_code`;

function toUserAccount(row: UserAccountRow): UserAccount {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: roleSchema.nullable().parse(row.role),
    isSystemAdministrator: row.is_system_administrator === 1,
    status: row.status,
    serviceUnit:
      row.service_unit_code !== null && row.service_unit_name !== null
        ? { code: row.service_unit_code, name: row.service_unit_name }
        : null,
  };
}

export async function findUserAccountByEmail(
  db: D1Database,
  email: string,
): Promise<UserAccount | undefined> {
  const row = await db.prepare(`${SELECT} WHERE email = ?`).bind(email).first<UserAccountRow>();
  return row ? toUserAccount(row) : undefined;
}

export async function findUserAccountById(
  db: D1Database,
  id: number,
): Promise<UserAccount | undefined> {
  const row = await db.prepare(`${SELECT} WHERE id = ?`).bind(id).first<UserAccountRow>();
  return row ? toUserAccount(row) : undefined;
}

export async function listUserAccounts(db: D1Database): Promise<UserAccount[]> {
  const { results } = await db.prepare(`${SELECT} ORDER BY id`).all<UserAccountRow>();
  return results.map(toUserAccount);
}

export async function addUserAccount(
  db: D1Database,
  administratorId: number,
  { email, name, role, isSystemAdministrator, serviceUnitCode }: NewUserAccount,
): Promise<'added' | 'email_taken' | 'unknown_service_unit'> {
  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO user_account (email, name, role, is_system_administrator, service_unit_code)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .bind(email, name, role, isSystemAdministrator ? 1 : 0, serviceUnitCode),
      accountEntryStatement(db, administratorId, 'add_account', 'email = ?', [email]),
    ]);
    return 'added';
  } catch (error) {
    // Asked only afterwards: the answer may change between a question and the change itself.
    if (await findUserAccountByEmail(db, email)) {
      return 'email_taken';
    }
    if (serviceUnitCode !== null && !(await holdsServiceUnit(db, serviceUnitCode))) {
      return 'unknown_service_unit';
    }
    throw error;
  }
}

/**
 * Changes one User Account and writes the entry of it, both or neither. False when neither, because
 * the change would take the last open System Administrator away. The database looks for another one
 * in the change itself, so two of them closing each other at once leaves one.
 */
async function changeWithEntry(
  db: D1Database,
  change: {
    administratorId: number;
    id: number;
    action: AccountAction;
    set: string;
    values: (string | number | null)[];
    /** An account that is an open System Administrator still is one afterwards. */
    keepsAdministrator: boolean;
  },
): Promise<boolean> {
  const { administratorId, id, action, set, values, keepsAdministrator } = change;
  const allowed = `id = ? AND (
    ? OR status = 'closed' OR is_system_administrator = 0 OR EXISTS (
      SELECT 1 FROM user_account AS other
      WHERE other.id <> user_account.id AND other.status = 'open' AND other.is_system_administrator = 1
    )
  )`;
  const allowedValues = [id, keepsAdministrator ? 1 : 0];

  // The entry goes first: once the account is changed, the condition reads differently.
  const [entry] = await db.batch([
    accountEntryStatement(db, administratorId, action, allowed, allowedValues),
    db.prepare(`UPDATE user_account SET ${set} WHERE ${allowed}`).bind(...values, ...allowedValues),
  ]);
  return entry?.meta.changes === 1;
}

export async function changeUserAccount(
  db: D1Database,
  administratorId: number,
  id: number,
  { name, role, isSystemAdministrator, serviceUnitCode }: UserAccountDetails,
): Promise<'changed' | 'last_administrator' | 'unknown_service_unit'> {
  try {
    const isChanged = await changeWithEntry(db, {
      administratorId,
      id,
      action: 'change_account',
      set: 'name = ?, role = ?, is_system_administrator = ?, service_unit_code = ?',
      values: [name, role, isSystemAdministrator ? 1 : 0, serviceUnitCode],
      keepsAdministrator: isSystemAdministrator,
    });
    return isChanged ? 'changed' : 'last_administrator';
  } catch (error) {
    if (serviceUnitCode !== null && !(await holdsServiceUnit(db, serviceUnitCode))) {
      return 'unknown_service_unit';
    }
    throw error;
  }
}

export async function setUserAccountStatus(
  db: D1Database,
  administratorId: number,
  id: number,
  status: UserAccountStatus,
): Promise<boolean> {
  return changeWithEntry(db, {
    administratorId,
    id,
    action: status === 'open' ? 'reopen_account' : 'close_account',
    set: 'status = ?',
    values: [status],
    keepsAdministrator: status === 'open',
  });
}
