import type { HistorySpan } from '@shared/schemas/air-quality';
import { useState, type PointerEvent } from 'react';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { timeTicks } from './chart-scale';
import { figureOf, PERIOD_LABEL, UNIT } from './pm25-labels';
import type {
  HistoryEntry,
  HistoryGap,
  HistoryReading,
  PeriodHistory,
} from './reading-history-queries';
import { gapTimes } from './reading-history-text';

/** What the drawing is stretched from; its strokes keep their width whatever the size. */
const DRAWN = 1000;

const dotClass =
  'absolute size-2 -translate-1/2 rounded-full bg-ink outline-2 outline-card outline-solid';

const gapEdgeClass = 'absolute inset-y-0 border-l-[1.5px] border-dotted border-dq';

/** The readings between one gap and the next. */
function stretchesOf(entries: readonly HistoryEntry[]): HistoryReading[][] {
  const stretches: HistoryReading[][] = [[]];
  for (const entry of entries) {
    if (entry.kind === 'gap') stretches.push([]);
    else stretches.at(-1)?.push(entry);
  }
  return stretches.filter((stretch) => stretch.length > 0);
}

const isIn = ({ from, to }: HistoryGap, moment: number) =>
  Date.parse(from) <= moment && moment < Date.parse(to);

/** What the chart says of a moment: the gap it falls in, or the reading dated nearest to it. */
function entryAt(entries: readonly HistoryEntry[], moment: number): HistoryEntry | undefined {
  const gap = entries.find((entry) => entry.kind === 'gap' && isIn(entry, moment));
  if (gap) return gap;
  const away = ({ dataTime }: HistoryReading) => Math.abs(Date.parse(dataTime) - moment);
  return entries
    .filter((entry) => entry.kind === 'reading')
    .reduce<HistoryReading | undefined>(
      (nearest, each) => (nearest && away(nearest) <= away(each) ? nearest : each),
      undefined,
    );
}

/**
 * One averaging period's readings as a line (DESIGN.md, Reading History). The line is ink and
 * breaks where no data arrived; the gap is said in the data-quality language. No level is drawn,
 * so nothing here says whether the air is good or bad. Every value is in the table beneath too.
 */
export function ReadingChart({
  history: { averagingPeriod, entries },
  span,
  from,
  to,
  ticks,
}: {
  history: PeriodHistory;
  span: HistorySpan;
  from: string;
  to: string;
  /** The marks of the figure axis, the same for every chart of the page. */
  ticks: readonly number[];
}) {
  const [pointed, setPointed] = useState<number | null>(null);
  const start = Date.parse(from);
  const length = Date.parse(to) - start;
  const top = ticks.at(-1) ?? 1;
  const across = (moment: number) => ((moment - start) / length) * 100;
  const down = (value: number) => (1 - value / top) * 100;
  const place = ({ dataTime, value }: HistoryReading) => ({
    left: `${across(Date.parse(dataTime))}%`,
    top: `${down(value)}%`,
  });

  const gaps = entries.filter((entry) => entry.kind === 'gap');
  const stretches = stretchesOf(entries);
  const values = stretches.flat().map(({ value }) => value);
  const last = stretches.at(-1)?.at(-1);
  const line = stretches
    .map((stretch) =>
      stretch
        .map((each, index) => {
          const x = (across(Date.parse(each.dataTime)) / 100) * DRAWN;
          const y = (down(each.value) / 100) * DRAWN;
          return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(''),
    )
    .join('');
  const read = pointed === null ? undefined : entryAt(entries, pointed);
  const marks = timeTicks(span, start, Date.parse(to));

  const point = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width > 0) setPointed(start + ((event.clientX - box.left) / box.width) * length);
  };

  return (
    <div className="pt-2 pr-2 pb-7 pl-9 text-label text-mute">
      <div
        role="img"
        aria-label={`กราฟ${PERIOD_LABEL[averagingPeriod].replace('เฉลี่ย', 'ค่าเฉลี่ย')} ตั้งแต่ ${thaiDateTimeOfInstant(from)} ถึง ${thaiDateTimeOfInstant(to)} ต่ำสุด ${figureOf(Math.min(...values))} สูงสุด ${figureOf(Math.max(...values))} ${UNIT}`}
        onPointerMove={point}
        onPointerDown={point}
        // A finger hides what it points at, so what it read stays once it is lifted.
        onPointerLeave={(event) => event.pointerType !== 'touch' && setPointed(null)}
        className="relative h-40 touch-pan-y"
      >
        {ticks.map((tick) => (
          <div
            key={tick}
            className="absolute inset-x-0 border-t border-line"
            style={{ top: `${down(tick)}%` }}
          >
            <span className="absolute right-full -translate-y-1/2 pr-2">{tick}</span>
          </div>
        ))}
        {marks.map(({ at, label }, index) => (
          <div
            key={at}
            // A week of days is too many to name side by side on a phone.
            className={`absolute top-full h-1.5 border-l border-ctl ${marks.length > 6 && index % 2 === 1 ? 'max-sm:[&>span]:hidden' : ''}`}
            style={{ left: `${across(at)}%` }}
          >
            <span className="absolute top-full left-0 -translate-x-1/2 whitespace-nowrap">
              {label}
            </span>
          </div>
        ))}
        {gaps.map((gap) => (
          <div
            key={gap.from}
            className="@container absolute inset-y-0 bg-dq-tint pt-1 text-center font-semibold text-dq"
            style={{
              left: `${across(Date.parse(gap.from))}%`,
              width: `${across(Date.parse(gap.to)) - across(Date.parse(gap.from))}%`,
            }}
          >
            <span className={`left-0 ${gapEdgeClass}`} />
            {/* A band too narrow for two edges to be told apart has one. */}
            <span className={`right-0 hidden @min-[6px]:block ${gapEdgeClass}`} />
            {/* Said in the band where it has the room; the count beneath says it always. */}
            <span className="hidden whitespace-nowrap @min-[3.75rem]:inline">ไม่มีข้อมูล</span>
          </div>
        ))}
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${DRAWN} ${DRAWN}`}
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
        >
          <path
            d={line}
            fill="none"
            stroke="var(--color-ink)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {stretches.map(([only, ...others]) =>
          // A reading alone between two gaps has no line to be seen by.
          only && others.length === 0 && only !== last ? (
            <span
              key={only.dataTime}
              className="absolute size-[5px] -translate-1/2 rounded-full bg-ink"
              style={place(only)}
            />
          ) : null,
        )}
        {last && <span className={dotClass} style={place(last)} />}
        {read && <Readout entry={read} across={across} place={place} />}
      </div>
    </div>
  );
}

/** The value or the gap under the pointer, on whichever side of it has the room. */
function Readout({
  entry,
  across,
  place,
}: {
  entry: HistoryEntry;
  across: (moment: number) => number;
  place: (reading: HistoryReading) => { left: string; top: string };
}) {
  const middle =
    entry.kind === 'reading'
      ? Date.parse(entry.dataTime)
      : (Date.parse(entry.from) + Date.parse(entry.to)) / 2;
  const at = across(middle);
  return (
    <>
      {entry.kind === 'reading' && (
        <>
          <span className="absolute inset-y-0 border-l border-ctl" style={{ left: `${at}%` }} />
          <span className={dotClass} style={place(entry)} />
        </>
      )}
      <span
        data-testid="readout"
        className={`pointer-events-none absolute top-1 z-10 rounded-lg border border-ctl bg-card px-2.5 py-1 text-label whitespace-nowrap ${at > 50 ? '-translate-x-[calc(100%+10px)]' : 'translate-x-2.5'}`}
        style={{ left: `${at}%` }}
      >
        {entry.kind === 'reading' ? (
          <>
            <b className="block text-sm font-bold text-ink">
              {figureOf(entry.value)} {UNIT}
            </b>
            {thaiDateTimeOfInstant(entry.dataTime)}
          </>
        ) : (
          <>
            <b className="block text-sm font-bold text-dq">ไม่มีข้อมูล</b>
            {/* On two lines, to cover less of the line beside the gap. */}
            <span className="block w-max max-w-40 whitespace-normal">{gapTimes(entry)}</span>
          </>
        )}
      </span>
    </>
  );
}
