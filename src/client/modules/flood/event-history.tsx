import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { NotRecorded } from '@/components/shell/data-quality-tag';
import { smallLinkClass } from '@/components/shell/page-style';
import { History, HistoryEntry } from '@/components/shell/history';
import { isRefused } from '@/lib/failure-code';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { EVENT_REFUSAL, UNKNOWN_CHANGER } from './flood-labels';
import { eventQueryOptions, type EventHistoryEntry } from './flood-queries';

const countFormat = new Intl.NumberFormat('th-TH');

/**
 * What the event was declared over and every change since, folded at the foot of its page (Spec
 * #2 story 10). Everyone who can open the event sees it, for it says why their list changed.
 */
export function EventHistory({ eventId }: { eventId: string }) {
  const event = useQuery(eventQueryOptions(eventId));
  // The page has already said why nothing of the event is shown.
  if (isRefused(event.error, EVENT_REFUSAL)) return null;
  if (!event.data) {
    return event.isError ? (
      <p className="flex flex-wrap items-center gap-x-3 text-sm">
        โหลดประวัติเหตุการณ์ไม่สำเร็จ{' '}
        <button type="button" onClick={() => void event.refetch()} className={smallLinkClass}>
          โหลดประวัติเหตุการณ์อีกครั้ง
        </button>
      </p>
    ) : null;
  }
  const { history } = event.data;
  return (
    <History label="ประวัติเหตุการณ์" count={history.length}>
      {history.map((entry) => (
        <HistoryEntry
          key={`${entry.kind} ${entry.changedAt}`}
          what={<What entry={entry} />}
          when={
            <>
              {thaiDateTimeOfInstant(entry.changedAt)} ·{' '}
              {entry.changedBy ?? <NotRecorded>{UNKNOWN_CHANGER}</NotRecorded>}
            </>
          }
        />
      ))}
    </History>
  );
}

const Line = ({ children }: { children: ReactNode }) => <span className="block">{children}</span>;

function What({ entry }: { entry: EventHistoryEntry }) {
  if (entry.kind === 'correction') {
    const { name, startedAt, reason } = entry;
    return (
      <>
        {name && (
          <Line>
            แก้ชื่อจาก “{name.before}” เป็น <b className="font-semibold">“{name.after}”</b>
          </Line>
        )}
        {startedAt && (
          <Line>
            แก้เวลาเริ่มจาก {thaiDateTimeOfInstant(startedAt.before)} เป็น{' '}
            <b className="font-semibold">{thaiDateTimeOfInstant(startedAt.after)}</b>
          </Line>
        )}
        <span className="block whitespace-pre-line">เหตุผล: {reason}</span>
      </>
    );
  }
  const { kind, area, moved } = entry;
  return (
    <>
      <Line>
        {kind === 'declared' ? 'ประกาศเหตุการณ์' : 'ปรับพื้นที่เป็น'}{' '}
        <b className="font-semibold">{area}</b>
      </Line>
      {moved && (
        <Line>
          เข้ารายชื่อ {countFormat.format(moved.joining)} คน · ออกจากรายชื่อ{' '}
          {countFormat.format(moved.leaving)} คน
          {moved.leavingAwaiting > 0 &&
            ` (กำลังรออพยพ ${countFormat.format(moved.leavingAwaiting)} คน)`}
        </Line>
      )}
    </>
  );
}
