import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { NotRecorded } from '@/components/shell/data-quality-tag';
import { History, HistoryEntry } from '@/components/shell/history';
import { LoadFailure } from '@/components/shell/page-read-state';
import { isRefused } from '@/lib/failure-code';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { usePageRead } from '@/lib/use-page-read';
import { EVENT_REFUSAL, movementText, UNKNOWN_CHANGER, UNKNOWN_DECLARER } from './flood-labels';
import { eventQueryOptions, type EventHistoryEntry } from './flood-queries';

/**
 * What the event was declared over and every change since, folded at the foot of its page (Spec
 * #2 story 10). Everyone who can open the event sees it, for it says why their list changed.
 */
export function EventHistory({ eventId }: { eventId: string }) {
  const event = useQuery(eventQueryOptions(eventId));
  const read = usePageRead(event);
  // The page has already said why nothing of the event is shown.
  if (isRefused(event.error, EVENT_REFUSAL)) return null;
  if (!event.data) {
    return read.status === 'failed' ? (
      <LoadFailure title="โหลดประวัติเหตุการณ์ไม่สำเร็จ" reason="ประวัติเหตุการณ์ยังไม่ได้แสดง" read={read} />
    ) : null;
  }
  const { history } = event.data;
  return (
    <History label="ประวัติเหตุการณ์" count={history.length}>
      {history.map((entry, index) => (
        <HistoryEntry
          key={`${entry.kind} ${entry.changedAt}`}
          what={<What entry={entry} before={areaBefore(history, index)} />}
          when={
            <>
              {thaiDateTimeOfInstant(entry.changedAt)} ·{' '}
              {entry.changedBy ?? (
                <NotRecorded>
                  {entry.kind === 'declared' ? UNKNOWN_DECLARER : UNKNOWN_CHANGER}
                </NotRecorded>
              )}
            </>
          }
        />
      ))}
    </History>
  );
}

const Line = ({ children }: { children: ReactNode }) => <span className="block">{children}</span>;

/** The area in force before this entry, latest first as they are; none before the declaration. */
function areaBefore(history: readonly EventHistoryEntry[], index: number): string | undefined {
  const earlier = history.slice(index + 1).find((entry) => entry.kind !== 'correction');
  return earlier && 'area' in earlier ? earlier.area : undefined;
}

function What({ entry, before }: { entry: EventHistoryEntry; before: string | undefined }) {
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
        {kind === 'declared' ? 'ประกาศเหตุการณ์' : `ปรับพื้นที่จาก ${before ?? ''} เป็น`}{' '}
        <b className="font-semibold">{area}</b>
      </Line>
      {moved && <Line>{movementText(moved)}</Line>}
    </>
  );
}
