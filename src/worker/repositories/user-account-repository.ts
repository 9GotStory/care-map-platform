import { roleSchema, type User } from '@shared/schemas/session';

export interface UserAccount extends User {
  id: number;
  email: string;
  status: 'open' | 'closed';
}

interface UserAccountRow {
  id: number;
  email: string;
  name: string;
  role: string | null;
  is_system_administrator: number;
  status: 'open' | 'closed';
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

export async function listUserAccounts(db: D1Database): Promise<UserAccount[]> {
  const { results } = await db
    .prepare(`SELECT ${COLUMNS} FROM user_account ORDER BY id`)
    .all<UserAccountRow>();
  return results.map(toUserAccount);
}
