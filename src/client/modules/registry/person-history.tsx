import type { ReactNode } from 'react';
import { focusRing } from '@/components/shell/form-controls';
import { thaiDate } from '@/lib/thai-date';
import { stampText, type Recorded } from './stamp-text';

/**
 * What stood before, collapsed with how much there is, so the record of today reads
 * first (#1 story 93). Its entries are list items; with none, there is nothing to open.
 */
export function History({
  label,
  count,
  children,
}: {
  label: string;
  count: number;
  children: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <details className="group pt-1">
      <summary
        className={`inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-[4px] text-sm font-semibold text-mute hover:underline sm:min-h-0 [&::-webkit-details-marker]:hidden ${focusRing}`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="size-4 shrink-0 group-open:rotate-90"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m6 3.5 4.5 4.5L6 12.5" />
        </svg>
        <span>
          {label} ({count})
        </span>
      </summary>
      <ul aria-label={label} className="mt-1 divide-y divide-rule">
        {children}
      </ul>
    </details>
  );
}

/** One entry of a history: what it was in ink, then its dates and who recorded it, quieter. */
export function HistoryEntry({ what, when }: { what: ReactNode; when: ReactNode }) {
  return (
    <li className="py-1.5 text-sm text-pretty break-words tabular-nums">
      {what} <span className="text-mute">{when}</span>
    </li>
  );
}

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
