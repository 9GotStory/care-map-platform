import type { AveragingPeriod, ReadingNature } from '@shared/schemas/air-quality';
import type { ProviderReading } from './provider';

/** Stores one reading; the same reading retrieved again changes nothing. */
export function storeReadingStatement(
  db: D1Database,
  subdistrictCode: string,
  reading: ProviderReading,
  retrievedAt: string,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO pm25_air_quality_reading (source_id, subdistrict_code, averaging_period,
         data_time, value, nature, retrieved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (source_id, subdistrict_code, averaging_period, data_time) DO NOTHING`,
    )
    .bind(
      reading.sourceId,
      subdistrictCode,
      reading.averagingPeriod,
      reading.dataTime,
      reading.value,
      reading.nature,
      retrievedAt,
    );
}

export interface StoredReading {
  subdistrictCode: string;
  averagingPeriod: AveragingPeriod;
  dataTime: string;
  value: number;
  nature: ReadingNature;
}

/** What this one source has measured since a moment, the latest first. */
export async function readingsSince(
  db: D1Database,
  sourceId: string,
  since: string,
): Promise<StoredReading[]> {
  const { results } = await db
    .prepare(
      `SELECT subdistrict_code AS subdistrictCode, averaging_period AS averagingPeriod,
              data_time AS dataTime, value, nature
         FROM pm25_air_quality_reading
        WHERE source_id = ? AND data_time >= ?
        ORDER BY data_time DESC, subdistrict_code, averaging_period`,
    )
    .bind(sourceId, since)
    .all<StoredReading>();
  return results;
}

/** What this one source has measured in one subdistrict since a moment, the earliest first. */
export async function subdistrictReadingsSince(
  db: D1Database,
  sourceId: string,
  subdistrictCode: string,
  since: string,
): Promise<StoredReading[]> {
  const { results } = await db
    .prepare(
      `SELECT subdistrict_code AS subdistrictCode, averaging_period AS averagingPeriod,
              data_time AS dataTime, value, nature
         FROM pm25_air_quality_reading
        WHERE source_id = ? AND subdistrict_code = ? AND data_time >= ?
        ORDER BY data_time`,
    )
    .bind(sourceId, subdistrictCode, since)
    .all<StoredReading>();
  return results;
}

/** The latest reading this one source has for each subdistrict and averaging period. */
export async function latestReadings(db: D1Database, sourceId: string): Promise<StoredReading[]> {
  const { results } = await db
    .prepare(
      `SELECT subdistrict_code AS subdistrictCode, averaging_period AS averagingPeriod,
              MAX(data_time) AS dataTime, value, nature
         FROM pm25_air_quality_reading
        WHERE source_id = ?
        GROUP BY subdistrict_code, averaging_period`,
    )
    .bind(sourceId)
    .all<StoredReading>();
  return results;
}
