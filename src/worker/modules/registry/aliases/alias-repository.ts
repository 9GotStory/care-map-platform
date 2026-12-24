/** What an alias is of: a Person or a Dwelling. */
export type AliasKind = 'person' | 'dwelling';

/** One ID merged into another, and the merge that did it. */
export interface NewAlias {
  kind: AliasKind;
  mergedAwayId: string;
  /** The ID chosen to stand: for a Person, the Canonical Person ID. */
  standingId: string;
  mergeId: string;
  at: string;
  by: string;
}

/** An alias row is in force when it is the latest version of its alias. */
const inForce = (alias: string) =>
  `${alias}.version = (SELECT MAX(version) FROM registry_alias
                        WHERE subject_kind = ${alias}.subject_kind AND alias_id = ${alias}.alias_id)`;

/** The ID that stands for the one in this column, as a SQL expression: itself, unless merged away. */
export const standingIdOf = (kind: AliasKind, column: string) =>
  `COALESCE((SELECT l.standing_id FROM registry_alias l
              WHERE l.subject_kind = '${kind}' AND l.alias_id = ${column} AND ${inForce('l')}), ${column})`;

/**
 * A standing ID and every alias that leads to it, as a SQL subquery: a fact keeps the ID it was
 * recorded under, so what was recorded about one thing is looked for under all of them.
 */
export const idsLeadingTo = (kind: AliasKind, column: string) =>
  `(SELECT ${column} UNION ALL
    SELECT l.alias_id FROM registry_alias l
     WHERE l.subject_kind = '${kind}' AND l.standing_id = ${column} AND ${inForce('l')})`;

/** The SQL condition that the ID in this column stands: it was not merged away. */
export const stands = (kind: AliasKind, column: string) =>
  `NOT EXISTS (SELECT 1 FROM registry_alias l
                WHERE l.subject_kind = '${kind}' AND l.alias_id = ${column})`;

/** An ID that was merged away, and the one that stands for it. */
export interface GivenAlias {
  kind: AliasKind;
  id: string;
  aliasOf: string;
}

/** Where IDs a caller gave lead. */
export interface ResolvedIds {
  /** The ID that stands for one of them: itself, unless it was merged away. */
  standingOf(id: string): string;
  /** Those of them that are aliases, each once. */
  aliases: GivenAlias[];
}

/** Where each of these IDs leads, in one query. */
export async function resolveIds(
  db: D1Database,
  kind: AliasKind,
  ids: readonly string[],
): Promise<ResolvedIds> {
  if (ids.length === 0) return { standingOf: (id) => id, aliases: [] };
  const { results } = await db
    .prepare(
      `SELECT l.alias_id AS id, l.standing_id AS aliasOf FROM registry_alias l
        WHERE l.subject_kind = ? AND l.alias_id IN (SELECT value FROM json_each(?))
          AND ${inForce('l')}`,
    )
    .bind(kind, JSON.stringify(ids))
    .all<{ id: string; aliasOf: string }>();
  const leadsTo = new Map(results.map(({ id, aliasOf }) => [id, aliasOf]));
  return {
    standingOf: (id) => leadsTo.get(id) ?? id,
    aliases: results.map((alias) => ({ kind, ...alias })),
  };
}

/** Every alias that leads to one of these IDs, which stand, in one query. */
export async function aliasesOf(
  db: D1Database,
  kind: AliasKind,
  standingIds: readonly string[],
): Promise<GivenAlias[]> {
  if (standingIds.length === 0) return [];
  const { results } = await db
    .prepare(
      `SELECT l.alias_id AS id, l.standing_id AS aliasOf FROM registry_alias l
        WHERE l.subject_kind = ? AND l.standing_id IN (SELECT value FROM json_each(?))
          AND ${inForce('l')}
        ORDER BY l.alias_id`,
    )
    .bind(kind, JSON.stringify(standingIds))
    .all<{ id: string; aliasOf: string }>();
  return results.map((alias) => ({ kind, ...alias }));
}

/**
 * Records that one ID was merged into another (#1 story 119), to commit in the merge's own
 * change (#61, #63). Every alias that led to the merged-away ID leads to the standing one from
 * now on, so that following one is a single step. No fact is touched. The database refuses the
 * whole change when the standing ID is an alias, or the merged-away one already is.
 */
export function aliasStatements(db: D1Database, alias: NewAlias): D1PreparedStatement[] {
  const { kind, mergedAwayId, standingId, mergeId, at, by } = alias;
  return [
    db
      .prepare(
        `INSERT INTO registry_alias (subject_kind, alias_id, version, standing_id, merge_id,
           recorded_at, recorded_by)
         SELECT l.subject_kind, l.alias_id, l.version + 1, ?, ?, ?, ? FROM registry_alias l
          WHERE l.subject_kind = ? AND l.standing_id = ? AND ${inForce('l')}`,
      )
      .bind(standingId, mergeId, at, by, kind, mergedAwayId),
    db
      .prepare(
        `INSERT INTO registry_alias (subject_kind, alias_id, version, standing_id, merge_id,
           recorded_at, recorded_by) VALUES (?, ?, 1, ?, ?, ?, ?)`,
      )
      .bind(kind, mergedAwayId, standingId, mergeId, at, by),
  ];
}
