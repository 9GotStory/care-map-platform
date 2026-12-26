import { roleSchema, type UserAccountStatus } from '@shared/schemas/session';
import type { NewUserAccount, UserAccount, UserAccountDetails } from '@shared/schemas/user-account';

interface UserAccountRow {
  id: number;
  email: string;
  name: string;
  role: string | null;
  is_system_administrator: number;
  status: UserAccountStatus;
}

const COLUMNS = 'id, email, name, role, is_system_administrator, status';

function toUserAccount(row: UserAccountRow): UserAccount {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: roleSchema.nullable().parse(row.role),
    isSystemAdministrator: row.is_system_administrator === 1,
    status: row.status,
  };
}

export async function findUserAccountByEmail(
  db: D1Database,
  email: string,
): Promise<UserAccount | undefined> {
  const row = await db
    .prepare(`SELECT ${COLUMNS} FROM user_account WHERE email = ?`)
    .bind(email)
    .first<UserAccountRow>();
  return row ? toUserAccount(row) : undefined;
}

export async function findUserAccountById(
  db: D1Database,
  id: number,
): Promise<UserAccount | undefined> {
  const row = await db
    .prepare(`SELECT ${COLUMNS} FROM user_account WHERE id = ?`)
    .bind(id)
    .first<UserAccountRow>();
  return row ? toUserAccount(row) : undefined;
}

export async function listUserAccounts(db: D1Database): Promise<UserAccount[]> {
  const { results } = await db
    .prepare(`SELECT ${COLUMNS} FROM user_account ORDER BY id`)
    .all<UserAccountRow>();
  return results.map(toUserAccount);
}

/** The entry goes in the same batch as the change, so that neither is there without the other. */
export async function addUserAccount(
  db: D1Database,
  administratorId: number,
  { email, name, role, isSystemAdministrator }: NewUserAccount,
): Promise<UserAccount> {
  const [added] = await db.batch<UserAccountRow>([
    db
      .prepare(
        `INSERT INTO user_account (email, name, role, is_system_administrator)
         VALUES (?, ?, ?, ?) RETURNING ${COLUMNS}`,
      )
      .bind(email, name, role, isSystemAdministrator ? 1 : 0),
    db
      .prepare(
        `INSERT INTO audit_log (user_account_id, action, outcome, target_user_account_id)
         SELECT ?, 'add_account', 'allowed', id FROM user_account WHERE email = ?`,
      )
      .bind(administratorId, email),
  ]);
  const row = added?.results[0];
  if (!row) {
    throw new Error('The added User Account was not returned');
  }
  return toUserAccount(row);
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
    action: 'change_account' | 'close_account' | 'reopen_account';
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
    db
      .prepare(
        `INSERT INTO audit_log (user_account_id, action, outcome, target_user_account_id)
         SELECT ?, ?, 'allowed', id FROM user_account WHERE ${allowed}`,
      )
      .bind(administratorId, action, ...allowedValues),
    db.prepare(`UPDATE user_account SET ${set} WHERE ${allowed}`).bind(...values, ...allowedValues),
  ]);
  return entry?.meta.changes === 1;
}

export async function changeUserAccount(
  db: D1Database,
  administratorId: number,
  id: number,
  { name, role, isSystemAdministrator }: UserAccountDetails,
): Promise<boolean> {
  return changeWithEntry(db, {
    administratorId,
    id,
    action: 'change_account',
    set: 'name = ?, role = ?, is_system_administrator = ?',
    values: [name, role, isSystemAdministrator ? 1 : 0],
    keepsAdministrator: isSystemAdministrator,
  });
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
