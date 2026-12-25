import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { focusRing } from '@/components/shell/form-controls';
import { pageTitleClass } from '@/components/shell/page-style';
import type { FigureReading } from '@/modules/manifest';
import { useDocumentTitle } from '@/lib/use-document-title';
import { UnassignedQueue } from './unassigned-queue';
import { DuplicateQueue } from './duplicate-queue';
import { ReviewQueue } from './review-queue';
import { TransferQueue } from './transfer-queue';
import {
  useDataQualityFigure,
  usePossibleDuplicatesFigure,
  useTransfersFigure,
  useUnassignedFigure,
} from './work-queue-queries';

/** The five queues, in the order the information architecture names them (§8; Spec #4 story 1). */
const QUEUES = [
  { key: 'unassigned', label: 'ยังไม่มีหน่วยรับผิดชอบ' },
  { key: 'data-quality', label: 'ทบทวนคุณภาพข้อมูล' },
  { key: 'registration-review', label: 'ทบทวนเหตุผลการขึ้นทะเบียน' },
  { key: 'duplicates', label: 'อาจซ้ำกัน' },
  { key: 'transfers', label: 'คำขอโอน' },
] as const;

type QueueKey = (typeof QUEUES)[number]['key'];

/** The queues that can be worked; the others say that they are not open yet. */
const BUILT: Partial<Record<QueueKey, ReactNode>> = {
  unassigned: <UnassignedQueue />,
  'data-quality': <ReviewQueue />,
  duplicates: <DuplicateQueue />,
  transfers: <TransferQueue />,
};

const isQueue = (value: string | null): value is QueueKey =>
  QUEUES.some((queue) => queue.key === value);

const figureFormat = new Intl.NumberFormat('th-TH');

/**
 * งานของ สสอ. (Spec #4; information architecture §8): one page with a tab for each
 * queue. The tab is kept in the address, so back and reload return to it; which
 * Person is being decided never is (story 19).
 */
export function DistrictWorkPage() {
  useDocumentTitle('งานของ สสอ.');
  const [search, setSearch] = useSearchParams();
  const requested = search.get('tab');
  const selected: QueueKey = isQueue(requested) ? requested : 'unassigned';
  const figures: Partial<Record<QueueKey, FigureReading>> = {
    unassigned: useUnassignedFigure(),
    'data-quality': useDataQualityFigure(),
    duplicates: usePossibleDuplicatesFigure(),
    transfers: useTransfersFigure(),
  };
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  // On a phone the strip is wider than the screen: the open tab shows whole, its count too.
  const strip = useRef<HTMLDivElement>(null);
  const openTab = QUEUES.findIndex((queue) => queue.key === selected);
  const reading = figures[selected]?.status;
  useEffect(() => {
    const [box, tab] = [strip.current, tabs.current[openTab]];
    if (!box || !tab) return;
    const hidden = tab.offsetLeft + tab.offsetWidth + 16 - (box.scrollLeft + box.clientWidth);
    if (hidden > 0) box.scrollLeft += hidden;
    else if (tab.offsetLeft < box.scrollLeft) box.scrollLeft = Math.max(0, tab.offsetLeft - 16);
  }, [openTab, reading]);

  const select = (key: QueueKey) =>
    setSearch(key === 'unassigned' ? {} : { tab: key }, { replace: true });

  // The arrow keys, Home and End move between tabs, as a tab list does (WAI-ARIA Authoring Practices).
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const last = QUEUES.length - 1;
    const next = {
      ArrowRight: (index + 1) % QUEUES.length,
      ArrowLeft: (index + last) % QUEUES.length,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(QUEUES[next]!.key);
    tabs.current[next]?.focus();
  };

  return (
    <section className="space-y-4">
      <h1 className={pageTitleClass}>งานของ สสอ.</h1>
      <div
        ref={strip}
        role="tablist"
        aria-label="คิวงาน"
        className="relative -mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0"
      >
        {QUEUES.map((queue, index) => {
          const isSelected = queue.key === selected;
          const figure = figures[queue.key];
          return (
            <button
              key={queue.key}
              ref={(element) => {
                tabs.current[index] = element;
              }}
              type="button"
              role="tab"
              id={`${id}-${queue.key}-tab`}
              aria-selected={isSelected}
              aria-controls={`${id}-${queue.key}-panel`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => select(queue.key)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={`-mb-px inline-flex min-h-11 shrink-0 items-center gap-2 rounded-t-lg border border-b-0 px-3 text-control font-semibold whitespace-nowrap ${
                // The open queue reads without colour alone: a registry bar, a control-strength edge, bolder words.
                isSelected
                  ? 'border-ctl border-t-[3px] border-t-registry bg-paper font-bold text-ink'
                  : 'border-transparent text-mute hover:text-ink hover:underline'
              } ${focusRing}`}
            >
              {queue.label}
              {figure?.status === 'known' && (
                <span className="rounded-full bg-soft px-2 text-label font-bold text-ink tabular-nums">
                  <span className="sr-only"> เปิดอยู่ </span>
                  {figureFormat.format(figure.value)}
                </span>
              )}
              {/* A count that could not be read is said so, never left blank (Unknown Is Counted). */}
              {figure?.status === 'unknown' && <DataQualityTag>ไม่ทราบ</DataQualityTag>}
            </button>
          );
        })}
      </div>
      {QUEUES.filter((queue) => queue.key === selected).map((queue) => (
        <div
          key={queue.key}
          role="tabpanel"
          id={`${id}-${queue.key}-panel`}
          aria-labelledby={`${id}-${queue.key}-tab`}
          // A panel with nothing to focus is itself a stop; the queue's rows have their own.
          tabIndex={BUILT[queue.key] ? undefined : 0}
          className={`rounded-[4px] ${focusRing}`}
        >
          {BUILT[queue.key] ?? <NotOpenYet />}
        </div>
      ))}
    </section>
  );
}

/**
 * A queue whose list is not built yet: said as it is, with no figure, so it never reads
 * as nothing waiting (Unknown Is Counted Rule).
 */
function NotOpenYet() {
  return (
    <div className="max-w-xl rounded-xl border border-line bg-card p-6">
      <p className="font-semibold">คิวนี้ยังไม่เปิดใช้งาน</p>
      <p className="mt-1 text-sm text-mute">รายการของคิวนี้จะแสดงที่นี่เมื่อพร้อมใช้งาน</p>
    </div>
  );
}
