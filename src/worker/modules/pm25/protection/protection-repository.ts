import type { RecordedMoment } from '../../../platform/accounts/recorded-stamp';

/** A Protection Action as it is kept: no Person is named in it (BEH-043). */
export interface ProtectionActionRow extends RecordedMoment {
  actionId: string;
  episodeId: string;
  subdistrictCode: string;
  type: string;
  typesVersion: string;
  quantity: number;
}

const COLUMNS = `action_id AS actionId, episode_id AS episodeId,
  subdistrict_code AS subdistrictCode, type, types_version AS typesVersion, quantity,
  effective_at AS effectiveAt, entered_at AS enteredAt, entered_by AS enteredBy,
  service_unit_id AS serviceUnitId`;

/** An episode's Protection Actions, the latest done first. */
export async function protectionActionsOf(
  db: D1Database,
  episodeId: string,
): Promise<ProtectionActionRow[]> {
  const { results } = await db
    .prepare(
      `SELECT ${COLUMNS} FROM pm25_protection_action WHERE episode_id = ?
       ORDER BY effective_at DESC, entered_at DESC, action_id`,
    )
    .bind(episodeId)
    .all<ProtectionActionRow>();
  return results;
}

/** The Protection Action saved under this ID, if any. */
export const protectionActionById = (
  db: D1Database,
  actionId: string,
): Promise<ProtectionActionRow | null> =>
  db
    .prepare(`SELECT ${COLUMNS} FROM pm25_protection_action WHERE action_id = ?`)
    .bind(actionId)
    .first<ProtectionActionRow>();

/** Writes one Protection Action. */
export const protectionActionStatement = (db: D1Database, row: ProtectionActionRow) =>
  db
    .prepare(
      `INSERT INTO pm25_protection_action (action_id, episode_id, subdistrict_code, type,
         types_version, quantity, effective_at, entered_at, entered_by, service_unit_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      row.actionId,
      row.episodeId,
      row.subdistrictCode,
      row.type,
      row.typesVersion,
      row.quantity,
      row.effectiveAt,
      row.enteredAt,
      row.enteredBy,
      row.serviceUnitId,
    );
