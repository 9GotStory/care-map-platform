import type { RecordedRow } from './person-repository';

/** A dated stamp as the person page answers it. */
export interface Stamp {
  at: string;
  by: string | null;
}

/** When something was recorded and by whom, by display name: the person page's dated stamp. */
export const stampOf = (recorded: RecordedRow, names: Map<string, string>): Stamp => ({
  at: recorded.recordedAt,
  by: names.get(recorded.recordedBy) ?? null,
});
