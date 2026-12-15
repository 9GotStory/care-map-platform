export const MINUTE_MS = 60_000;

/** An Air Quality Reading is allowed to be twice its source's update interval old (Spec #3, decision 2). */
const ALLOWED_INTERVALS = 2;

/** Whether a reading is Current, or Stale because it is older than the age allowed for it (GLOSSARY). */
export function freshnessOf(
  dataTime: string,
  updateIntervalMinutes: number,
  now: number,
): 'current' | 'stale' {
  const allowed = ALLOWED_INTERVALS * updateIntervalMinutes * MINUTE_MS;
  return now - Date.parse(dataTime) > allowed ? 'stale' : 'current';
}
