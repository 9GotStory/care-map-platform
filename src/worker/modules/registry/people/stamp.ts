import type { RecordedRow } from './person-repository';

/** When something was recorded and by whom, by display name: the person page's dated stamp. */
export const stampOf = (recorded: RecordedRow, names: Map<string, string>) => ({
  at: recorded.recordedAt,
  by: names.get(recorded.recordedBy) ?? null,
});
