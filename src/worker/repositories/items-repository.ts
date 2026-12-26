import type { Item } from '@shared/schemas/item';

interface ItemRow {
  id: number;
  title: string;
  created_at: string;
}

function mapItemRow(row: ItemRow): Item {
  return {
    id: row.id,
    title: row.title,
    createdAt: row.created_at,
  };
}

export async function listItems(db: D1Database): Promise<Item[]> {
  const result = await db
    .prepare('SELECT id, title, created_at FROM items ORDER BY id DESC LIMIT 50')
    .all<ItemRow>();

  return result.results.map(mapItemRow);
}

export async function createItem(db: D1Database, title: string): Promise<Item> {
  const row = await db
    .prepare('INSERT INTO items (title) VALUES (?1) RETURNING id, title, created_at')
    .bind(title)
    .first<ItemRow>();

  if (!row) {
    throw new Error('Failed to create item');
  }

  return mapItemRow(row);
}

export async function checkDatabaseHealth(db: D1Database): Promise<boolean> {
  try {
    const row = await db.prepare('SELECT 1 AS ok').first<{ ok: number }>();
    return row?.ok === 1;
  } catch (error) {
    console.error('D1 health check failed', error);
    return false;
  }
}
