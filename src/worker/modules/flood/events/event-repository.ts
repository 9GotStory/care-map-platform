import type { Condition } from '../../../platform/condition';
import type { ExpandedArea } from './area';
import type { AreaPreview } from './area-preview';

/** The version of the Flood Event `e`'s area in force: the latest. */
const CURRENT_AREA_VERSION =
  '(SELECT MAX(version) FROM flood_event_area_version WHERE event_id = e.event_id)';

/** A Flood Event as it stands: its area is the latest version's. */
export interface FloodEventRow {
  eventId: string;
  name: string;
  areaDescription: string;
  startedAt: string;
  declaredAt: string;
  declaredBy: string;
  closedAt: string | null;
}

/** Every Flood Event, the latest declared first. */
export async function listFloodEvents(db: D1Database): Promise<FloodEventRow[]> {
  const { results } = await db
    .prepare(
      `SELECT e.event_id AS eventId, e.name, a.description AS areaDescription, e.started_at AS startedAt,
              e.declared_at AS declaredAt, e.declared_by AS declaredBy, e.closed_at AS closedAt
         FROM flood_event e
         JOIN flood_event_area_version a
           ON a.event_id = e.event_id
          AND a.version = ${CURRENT_AREA_VERSION}
        ORDER BY e.declared_at DESC, e.event_id`,
    )
    .all<FloodEventRow>();
  return results;
}

/** A Flood Event as its list needs it, with the villages of its area as it stands. */
export interface ListedEventRow {
  eventId: string;
  name: string;
  areaDescription: string;
  startedAt: string;
  declaredAt: string;
  closedAt: string | null;
  villageCodes: string[];
}

const LISTED_EVENTS = `
  SELECT e.event_id AS eventId, e.name, a.description AS areaDescription,
         e.started_at AS startedAt, e.declared_at AS declaredAt, e.closed_at AS closedAt,
         (SELECT json_group_array(v.village_code) FROM flood_event_area_village v
           WHERE v.event_id = a.event_id AND v.version = a.version) AS villagesJson
    FROM flood_event e
    JOIN flood_event_area_version a
      ON a.event_id = e.event_id
     AND a.version = ${CURRENT_AREA_VERSION}`;

type ListedEventColumns = Omit<ListedEventRow, 'villageCodes'> & { villagesJson: string };

const listedEvent = ({ villagesJson, ...event }: ListedEventColumns): ListedEventRow => ({
  ...event,
  villageCodes: JSON.parse(villagesJson) as string[],
});

export const EVENT_NOT_FOUND = {
  code: 'EVENT_NOT_FOUND',
  message: 'There is no such Flood Event',
  status: 404,
} as const;

/** The Flood Event of this ID, open or closed. */
export async function findFloodEvent(
  db: D1Database,
  eventId: string,
): Promise<ListedEventRow | null> {
  const row = await db
    .prepare(`${LISTED_EVENTS} WHERE e.event_id = ?`)
    .bind(eventId)
    .first<ListedEventColumns>();
  return row && listedEvent(row);
}

/** That any Flood Event is open. */
export const FLOOD_EVENT_OPEN: Condition = {
  sql: 'EXISTS (SELECT 1 FROM flood_event WHERE closed_at IS NULL)',
  binds: [],
};

/** Every open Flood Event, the latest declared first. */
export async function listOpenFloodEvents(db: D1Database): Promise<ListedEventRow[]> {
  const { results } = await db
    .prepare(`${LISTED_EVENTS} WHERE e.closed_at IS NULL ORDER BY e.declared_at DESC, e.event_id`)
    .all<ListedEventColumns>();
  return results.map(listedEvent);
}

/** A declaration as it is written: the event, and the first version of its area. */
export interface Declaration {
  eventId: string;
  name: string;
  startedAt: string;
  area: ExpandedArea;
  previewCounts: AreaPreview;
  declaredAt: string;
  declaredBy: string;
}

/** The area's villages come last, so the event that follows them is written only with them. */
export function declarationStatements(
  db: D1Database,
  { eventId, name, startedAt, area, previewCounts, declaredAt, declaredBy }: Declaration,
): D1PreparedStatement[] {
  return [
    db
      .prepare(
        `INSERT INTO flood_event (event_id, name, started_at, declared_at, declared_by)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(eventId, name, startedAt, declaredAt, declaredBy),
    db
      .prepare(
        `INSERT INTO flood_event_area_version (event_id, version, description, preview_counts,
           changed_at, changed_by)
         VALUES (?, 1, ?, ?, ?, ?)`,
      )
      .bind(eventId, area.description, JSON.stringify(previewCounts), declaredAt, declaredBy),
    db
      .prepare(
        `INSERT INTO flood_event_area_village (event_id, version, village_code)
         SELECT ?, 1, value FROM json_each(?)`,
      )
      .bind(eventId, JSON.stringify(area.villageCodes)),
  ];
}

/** The names of the open events whose current area holds any of these villages. */
export async function openEventNamesOver(
  db: D1Database,
  villageCodes: readonly string[],
): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT DISTINCT e.event_id, e.name
         FROM flood_event e
         JOIN flood_event_area_village v
           ON v.event_id = e.event_id
          AND v.version = ${CURRENT_AREA_VERSION}
        WHERE e.closed_at IS NULL AND v.village_code IN (SELECT value FROM json_each(?))
        ORDER BY e.declared_at, e.event_id`,
    )
    .bind(JSON.stringify(villageCodes))
    .all<{ name: string }>();
  return results.map(({ name }) => name);
}
