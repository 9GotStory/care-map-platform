import type { NoValueReason } from '@shared/schemas/air-quality';

/** When readings were last retrieved from this source, or null when they never were. */
export async function lastRetrievalAt(db: D1Database, sourceId: string): Promise<string | null> {
  const row = await db
    .prepare('SELECT MAX(started_at) AS startedAt FROM pm25_retrieval WHERE source_id = ?')
    .bind(sourceId)
    .first<{ startedAt: string | null }>();
  return row?.startedAt ?? null;
}

export function recordRetrievalStatement(
  db: D1Database,
  retrieval: { retrievalId: string; sourceId: string; startedAt: string },
): D1PreparedStatement {
  return db
    .prepare('INSERT INTO pm25_retrieval (retrieval_id, source_id, started_at) VALUES (?, ?, ?)')
    .bind(retrieval.retrievalId, retrieval.sourceId, retrieval.startedAt);
}

export function recordOutcomeStatement(
  db: D1Database,
  retrievalId: string,
  subdistrictCode: string,
  outcome: 'retrieved' | NoValueReason,
): D1PreparedStatement {
  return db
    .prepare(
      'INSERT INTO pm25_retrieval_outcome (retrieval_id, subdistrict_code, outcome) VALUES (?, ?, ?)',
    )
    .bind(retrievalId, subdistrictCode, outcome);
}

/** The last retrieval from a source, with the subdistricts it left without a value, and why. */
export interface LastRetrieval {
  at: string;
  withoutValue: { code: string; reason: NoValueReason }[];
}

/** What the last retrieval from this source came to, or null when there was none yet. */
export async function lastRetrieval(
  db: D1Database,
  sourceId: string,
): Promise<LastRetrieval | null> {
  const { results } = await db
    .prepare(
      `SELECT r.started_at AS at, o.subdistrict_code AS code, o.outcome AS reason
         FROM (SELECT retrieval_id, started_at FROM pm25_retrieval
                WHERE source_id = ? ORDER BY started_at DESC LIMIT 1) r
         LEFT JOIN pm25_retrieval_outcome o
           ON o.retrieval_id = r.retrieval_id AND o.outcome <> 'retrieved'
        ORDER BY o.subdistrict_code`,
    )
    .bind(sourceId)
    .all<{ at: string; code: string | null; reason: NoValueReason }>();
  const [first] = results;
  if (!first) return null;
  return {
    at: first.at,
    withoutValue: results.flatMap(({ code, reason }) => (code === null ? [] : [{ code, reason }])),
  };
}
