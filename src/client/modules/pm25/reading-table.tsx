import { useId, useState } from 'react';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { focusRing } from '@/components/shell/form-controls';
import { smallLinkClass } from '@/components/shell/page-style';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { figureOf, PERIOD_LABEL, UNIT } from './pm25-labels';
import type { HistoryEntry, PeriodHistory } from './reading-history-queries';
import { gapLength, gapTimes } from './reading-history-text';

const cellClass = 'px-3 py-1.5';

/** Every value and gap the chart is drawn from, the latest first, once it is asked for. */
export function ReadingTable({
  history: { averagingPeriod, entries },
}: {
  history: PeriodHistory;
}) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-expanded={shown}
        aria-controls={id}
        onClick={() => setShown(!shown)}
        className={smallLinkClass}
      >
        {shown ? 'ซ่อนตาราง' : 'ดูเป็นตาราง'}{' '}
        <span className="sr-only">{PERIOD_LABEL[averagingPeriod]}</span>
      </button>
      <div
        id={id}
        hidden={!shown}
        // Scrolled with the keyboard too, so it can take the focus.
        tabIndex={0}
        role="group"
        aria-label={`ตาราง${PERIOD_LABEL[averagingPeriod]}`}
        className={`max-h-96 w-full overflow-y-auto rounded-lg border border-line ${focusRing}`}
      >
        {shown && (
          <table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 bg-soft">
              <tr className="text-left text-label font-semibold text-mute">
                <th scope="col" className={cellClass}>
                  เวลาของข้อมูล
                </th>
                <th scope="col" className={cellClass}>
                  ค่า ({UNIT})
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.toReversed().map((entry) => (
                <EntryRow key={entry.kind === 'gap' ? entry.from : entry.dataTime} entry={entry} />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

function EntryRow({ entry }: { entry: HistoryEntry }) {
  return (
    <tr className="border-t border-rule">
      <th scope="row" className={`${cellClass} text-left font-normal`}>
        {entry.kind === 'gap' ? gapTimes(entry) : thaiDateTimeOfInstant(entry.dataTime)}
      </th>
      <td className={cellClass}>
        {entry.kind === 'gap' ? (
          <DataQualityTag>ไม่มีข้อมูล {gapLength([entry])}</DataQualityTag>
        ) : (
          // Wide enough for three digits, so decimal points line up down the column.
          <b className="inline-block min-w-[4.5ch] text-right font-bold tabular-nums">
            {figureOf(entry.value)}
          </b>
        )}
      </td>
    </tr>
  );
}
