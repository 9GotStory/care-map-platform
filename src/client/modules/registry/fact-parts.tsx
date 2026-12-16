import type { ReactNode } from 'react';
import { stampText, type Recorded } from './stamp-text';

/** What is said under a fact, about it. */
export const Quiet = ({ children }: { children: ReactNode }) => (
  <span className="block text-sm text-mute">{children}</span>
);
/** Not counted towards completeness: a plain statement of what is recorded, never violet. */
export const NothingRecorded = () => <span className="text-sm text-mute">ไม่มีที่บันทึกไว้</span>;

/** When a fact was recorded and by whom, on a line of its own so that the two values compare at a glance. */
export const RecordedOn = ({ recorded }: { recorded: Recorded | null }) =>
  recorded && <Quiet>บันทึก {stampText(recorded)}</Quiet>;
