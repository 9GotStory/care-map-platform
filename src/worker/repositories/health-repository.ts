export async function checkDatabaseHealth(db: D1Database): Promise<boolean> {
  try {
    const row = await db.prepare('SELECT 1 AS ok').first<{ ok: number }>();
    return row?.ok === 1;
  } catch (error) {
    console.error('D1 health check failed', error);
    return false;
  }
}
