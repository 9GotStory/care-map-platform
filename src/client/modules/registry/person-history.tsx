import type { ReactNode } from 'react';
import { HistoryEntry } from '@/components/shell/history';
import { thaiDate } from '@/lib/thai-date';
import { stampText, type Recorded } from './stamp-text';

/** One period that is over: what stood, from when to when, and who recorded its end when. */
export function PastPeriod({
  from,
  to,
  recorded,
  children,
}: {
  from: string;
  to: string;
  recorded: Recorded;
  children: ReactNode;
}) {
  return (
    <HistoryEntry
      what={children}
      when={`${thaiDate(from)} – ${thaiDate(to)} · บันทึก ${stampText(recorded)}`}
    />
  );
}
