import type { StoredReading } from '../air-quality/reading-repository';

export type EpisodeStatus = 'proposed' | 'confirmed' | 'dismissed' | 'closed';

/** A PM2.5 Episode as it stands. Its area is the one in force, or the proposed one until it is confirmed. */
export interface EpisodeRow {
  episodeId: string;
  status: EpisodeStatus;
  /** Counts its changes, so that one is made only to the episode as it was seen. */
  version: number;
  rulesVersion: string;
  proposedAt: string;
  name: string | null;
  decidedAt: string | null;
  decidedBy: string | null;
  dismissalReason: string | null;
  /** The area as it was worded when it was set; null while it is only proposed. */
  areaDescription: string | null;
  subdistrictCodes: string[];
}

const EPISODES = `
  SELECT e.episode_id AS episodeId, e.status, e.version, e.rules_version AS rulesVersion,
         e.proposed_at AS proposedAt, e.name, e.decided_at AS decidedAt,
         e.decided_by AS decidedBy, e.dismissal_reason AS dismissalReason,
         a.description AS areaDescription,
         CASE WHEN a.version IS NULL
           THEN (SELECT json_group_array(code) FROM
                  (SELECT DISTINCT subdistrict_code AS code FROM pm25_episode_trigger_reading
                    WHERE episode_id = e.episode_id ORDER BY subdistrict_code))
           ELSE (SELECT json_group_array(code) FROM
                  (SELECT subdistrict_code AS code FROM pm25_episode_area_subdistrict
                    WHERE episode_id = a.episode_id AND version = a.version
                    ORDER BY subdistrict_code))
         END AS subdistrictsJson
    FROM pm25_episode e
    LEFT JOIN pm25_episode_area_version a
      ON a.episode_id = e.episode_id
     AND a.version = (SELECT MAX(version) FROM pm25_episode_area_version
                       WHERE episode_id = e.episode_id)`;

type EpisodeColumns = Omit<EpisodeRow, 'subdistrictCodes'> & { subdistrictsJson: string };

const episodeOf = ({ subdistrictsJson, ...episode }: EpisodeColumns): EpisodeRow => ({
  ...episode,
  subdistrictCodes: JSON.parse(subdistrictsJson) as string[],
});

/** What the database holds of every confirmed episode (migration 0018). */
interface ConfirmedEpisode extends EpisodeRow {
  status: 'confirmed';
  name: string;
  areaDescription: string;
  decidedAt: string;
}

type CurrentEpisode = ConfirmedEpisode | (EpisodeRow & { status: 'proposed' });

/** The one episode proposed or confirmed now, if there is one. */
export async function currentEpisode(db: D1Database): Promise<CurrentEpisode | null> {
  const row = await db
    .prepare(`${EPISODES} WHERE e.status IN ('proposed', 'confirmed')`)
    .first<EpisodeColumns>();
  return row && (episodeOf(row) as CurrentEpisode);
}

/** A proposal as it is written: the rules it was made under, and the readings that met them. */
export interface Proposal {
  episodeId: string;
  rulesVersion: string;
  proposedAt: string;
  sourceId: string;
  triggers: readonly StoredReading[];
}

export function proposalStatements(
  db: D1Database,
  { episodeId, rulesVersion, proposedAt, sourceId, triggers }: Proposal,
): D1PreparedStatement[] {
  return [
    db
      .prepare(
        `INSERT INTO pm25_episode (episode_id, status, version, rules_version, proposed_at)
         VALUES (?, 'proposed', 1, ?, ?)`,
      )
      .bind(episodeId, rulesVersion, proposedAt),
    ...triggers.map((reading) =>
      db
        .prepare(
          `INSERT INTO pm25_episode_trigger_reading (episode_id, source_id, subdistrict_code,
             averaging_period, data_time)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .bind(
          episodeId,
          sourceId,
          reading.subdistrictCode,
          reading.averagingPeriod,
          reading.dataTime,
        ),
    ),
  ];
}

/** The episode of this ID, whatever its status. */
export async function findEpisode(db: D1Database, episodeId: string): Promise<EpisodeRow | null> {
  const row = await db
    .prepare(`${EPISODES} WHERE e.episode_id = ?`)
    .bind(episodeId)
    .first<EpisodeColumns>();
  return row && episodeOf(row);
}

/** The readings an episode was proposed on, each with the source it came from. */
export async function triggersOf(
  db: D1Database,
  episodeId: string,
): Promise<(StoredReading & { sourceId: string })[]> {
  const { results } = await db
    .prepare(
      `SELECT r.source_id AS sourceId, r.subdistrict_code AS subdistrictCode,
              r.averaging_period AS averagingPeriod, r.data_time AS dataTime, r.value, r.nature
         FROM pm25_episode_trigger_reading t
         JOIN pm25_air_quality_reading r
           ON r.source_id = t.source_id AND r.subdistrict_code = t.subdistrict_code
          AND r.averaging_period = t.averaging_period AND r.data_time = t.data_time
        WHERE t.episode_id = ?
        ORDER BY r.subdistrict_code, r.averaging_period, r.data_time DESC`,
    )
    .bind(episodeId)
    .all<StoredReading & { sourceId: string }>();
  return results;
}

/** One area an episode had: the first was chosen at confirmation, and has no reason of its own. */
interface AreaVersion {
  area: string;
  reason: string | null;
  changedAt: string;
  changedBy: string;
}

/** Every area the episode has had, the one in force first; none while it is only proposed. */
export async function areaHistoryOf(db: D1Database, episodeId: string): Promise<AreaVersion[]> {
  const { results } = await db
    .prepare(
      `SELECT description AS area, reason, changed_at AS changedAt, changed_by AS changedBy
         FROM pm25_episode_area_version WHERE episode_id = ? ORDER BY version DESC`,
    )
    .bind(episodeId)
    .all<AreaVersion>();
  return results;
}

/** The version a proposal is decided at: it is proposed at 1, and decided once. */
export const DECIDED_VERSION = 2;

/** An area as it is written: its subdistricts, and the words it is kept under. */
interface DescribedArea {
  subdistrictCodes: readonly string[];
  description: string;
}

/** A confirmation as it is written: the name, and the first version of the area. */
export interface Confirmation {
  episodeId: string;
  name: string;
  area: DescribedArea;
  confirmedAt: string;
  confirmedBy: string;
}

/** Refused by the database when another decision came first. */
export function confirmationStatements(
  db: D1Database,
  { episodeId, name, area, confirmedAt, confirmedBy }: Confirmation,
): D1PreparedStatement[] {
  return [
    db
      .prepare(
        `UPDATE pm25_episode SET status = 'confirmed', version = ?, name = ?, decided_at = ?,
           decided_by = ?
          WHERE episode_id = ?`,
      )
      .bind(DECIDED_VERSION, name, confirmedAt, confirmedBy, episodeId),
    db
      .prepare(
        `INSERT INTO pm25_episode_area_version (episode_id, version, description, changed_at,
           changed_by)
         VALUES (?, 1, ?, ?, ?)`,
      )
      .bind(episodeId, area.description, confirmedAt, confirmedBy),
    db
      .prepare(
        `INSERT INTO pm25_episode_area_subdistrict (episode_id, version, subdistrict_code)
         SELECT ?, 1, value FROM json_each(?)`,
      )
      .bind(episodeId, JSON.stringify(area.subdistrictCodes)),
  ];
}

/** A change of an open episode's area as it is written, made to this version of the episode. */
export interface AreaAdjustment {
  episodeId: string;
  version: number;
  area: DescribedArea;
  reason: string;
  changedAt: string;
  changedBy: string;
}

/** Refused by the database when the episode changed since that version. */
export function adjustmentStatements(
  db: D1Database,
  { episodeId, version, area, reason, changedAt, changedBy }: AreaAdjustment,
): D1PreparedStatement[] {
  return [
    db
      .prepare('UPDATE pm25_episode SET version = ? WHERE episode_id = ?')
      .bind(version + 1, episodeId),
    db
      .prepare(
        `INSERT INTO pm25_episode_area_version (episode_id, version, description, reason,
           changed_at, changed_by)
         SELECT ?1, MAX(version) + 1, ?2, ?3, ?4, ?5
           FROM pm25_episode_area_version WHERE episode_id = ?1`,
      )
      .bind(episodeId, area.description, reason, changedAt, changedBy),
    db
      .prepare(
        `INSERT INTO pm25_episode_area_subdistrict (episode_id, version, subdistrict_code)
         SELECT ?1, (SELECT MAX(version) FROM pm25_episode_area_version WHERE episode_id = ?1), value
           FROM json_each(?2)`,
      )
      .bind(episodeId, JSON.stringify(area.subdistrictCodes)),
  ];
}

/** Refused by the database when another decision came first. */
export function dismissalStatement(
  db: D1Database,
  dismissal: { episodeId: string; reason: string; dismissedAt: string; dismissedBy: string },
): D1PreparedStatement {
  const { episodeId, reason, dismissedAt, dismissedBy } = dismissal;
  return db
    .prepare(
      `UPDATE pm25_episode SET status = 'dismissed', version = ?, dismissal_reason = ?,
         decided_at = ?, decided_by = ?
        WHERE episode_id = ?`,
    )
    .bind(DECIDED_VERSION, reason, dismissedAt, dismissedBy, episodeId);
}

/** When a proposal was last dismissed, or null when none ever was. */
export async function lastDismissedAt(db: D1Database): Promise<string | null> {
  return db
    .prepare(`SELECT MAX(decided_at) AS at FROM pm25_episode WHERE status = 'dismissed'`)
    .first<string | null>('at');
}
