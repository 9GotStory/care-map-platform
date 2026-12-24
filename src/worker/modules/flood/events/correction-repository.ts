/** What an event is called, and when its flood began. */
export interface EventFacts {
  name: string;
  startedAt: string;
}

/** One correction of an event's name or start, with what stood before it. */
export interface Correction {
  version: number;
  before: EventFacts;
  after: EventFacts;
  reason: string;
  changedAt: string;
  changedBy: string;
}

/** The database refuses one on a version already taken. */
export const correctionStatements = (
  db: D1Database,
  eventId: string,
  { version, before, after, reason, changedAt, changedBy }: Correction,
): D1PreparedStatement[] => [
  db
    .prepare(
      `INSERT INTO flood_event_correction (event_id, version, name_before, name,
         started_at_before, started_at, reason, changed_at, changed_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      eventId,
      version,
      before.name,
      after.name,
      before.startedAt,
      after.startedAt,
      reason,
      changedAt,
      changedBy,
    ),
  db
    .prepare('UPDATE flood_event SET name = ?, started_at = ? WHERE event_id = ?')
    .bind(after.name, after.startedAt, eventId),
];

/** Every correction of the event, the latest first. */
export async function correctionsOf(db: D1Database, eventId: string): Promise<Correction[]> {
  const { results } = await db
    .prepare(
      `SELECT version, name_before AS nameBefore, name, started_at_before AS startedAtBefore,
              started_at AS startedAt, reason, changed_at AS changedAt, changed_by AS changedBy
         FROM flood_event_correction WHERE event_id = ? ORDER BY version DESC`,
    )
    .bind(eventId)
    .all<
      Omit<Correction, 'before' | 'after'> &
        EventFacts & {
          nameBefore: string;
          startedAtBefore: string;
        }
    >();
  return results.map(({ nameBefore, startedAtBefore, name, startedAt, ...correction }) => ({
    ...correction,
    before: { name: nameBefore, startedAt: startedAtBefore },
    after: { name, startedAt },
  }));
}
