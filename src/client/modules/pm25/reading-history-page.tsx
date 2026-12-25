import { PM25_MODULE, PM25_SECTION_PATH } from '@shared/modules/pm25';
import { DEFAULT_HISTORY_SPAN, HISTORY_SPANS, type HistorySpan } from '@shared/schemas/air-quality';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useId } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { DataQualityTag, NotRecorded } from '@/components/shell/data-quality-tag';
import { segmentClass, segmentedClass } from '@/components/shell/form-controls';
import { pageTitleClass, smallLinkClass } from '@/components/shell/page-style';
import { RereadPage } from '@/components/shell/reread-page';
import { isRefused } from '@/lib/failure-code';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { useDocumentTitle } from '@/lib/use-document-title';
import { figureTicks } from './chart-scale';
import { NoLevelBands } from './no-level-bands';
import {
  figureOf,
  NATURE_LABEL,
  PAGE_REFUSAL,
  PERIOD_LABEL,
  STATE_LABEL,
  UNIT,
} from './pm25-labels';
import { ReadingChart } from './reading-chart';
import {
  readingHistoryKey,
  readingHistoryQueryOptions,
  readingsOf,
  type PeriodHistory,
  type ReadingHistory,
} from './reading-history-queries';
import { gapLength } from './reading-history-text';
import { ReadingTable } from './reading-table';
import { SubdistrictName } from './subdistrict-name';

const TITLE = 'ค่าฝุ่นย้อนหลัง';

const SPAN_LABEL: Record<HistorySpan, string> = {
  '24h': '24 ชั่วโมง',
  '7d': '7 วัน',
  '30d': '30 วัน',
};

/** How far back the page goes, kept in the address so that reload and back return to it. */
function useSpanInAddress() {
  const [search, setSearch] = useSearchParams();
  const asked = search.get('span');
  const span = HISTORY_SPANS.find((each) => each === asked) ?? DEFAULT_HISTORY_SPAN;
  const choose = (next: HistorySpan) => setSearch({ span: next }, { replace: true });
  return [span, choose] as const;
}

/**
 * One subdistrict's readings over time (Spec #3 story 8): each averaging period on its own,
 * with the gaps where no data arrived. Nothing here says whether the air is good or bad.
 */
export function ReadingHistoryPage() {
  const { subdistrictCode = '' } = useParams();
  const [span, chooseSpan] = useSpanInAddress();
  const query = useQuery(readingHistoryQueryOptions(subdistrictCode, span));
  const readBefore = useQueryClient()
    .getQueriesData<ReadingHistory>({ queryKey: readingHistoryKey(subdistrictCode) })
    .find(([, data]) => data)?.[1];
  // Another span says which subdistrict this is while the one chosen is read.
  const subdistrict = isRefused(query.error, PAGE_REFUSAL)
    ? undefined
    : (query.data ?? readBefore)?.subdistrict;
  const name = subdistrict?.name;
  useDocumentTitle(name ? `${TITLE} ต.${name}` : TITLE);
  return (
    <section className="space-y-4">
      <div>
        <Link to={PM25_SECTION_PATH} className={smallLinkClass}>
          ‹ {PM25_MODULE.displayName}
        </Link>
        <h1 className={`flex items-center gap-2.5 ${pageTitleClass}`}>
          <span aria-hidden="true" className="h-[18px] w-[9px] shrink-0 bg-haze" />
          <span>
            {TITLE} {subdistrict && <SubdistrictName subdistrict={subdistrict} />}
          </span>
        </h1>
      </div>
      <div role="group" aria-label="ย้อนหลัง" className={segmentedClass}>
        {HISTORY_SPANS.map((each) => (
          <button
            key={each}
            type="button"
            aria-pressed={span === each}
            onClick={() => chooseSpan(each)}
            className={`${segmentClass} aria-pressed:bg-haze`}
          >
            {SPAN_LABEL[each]}
          </button>
        ))}
      </div>
      <RereadPage
        query={query}
        title="โหลดค่าฝุ่นย้อนหลังไม่สำเร็จ"
        refusals={PAGE_REFUSAL}
        outdated={(readAt) => `หน้านี้อ่านเมื่อ ${readAt} สถานะอาจเปลี่ยนไปแล้ว`}
      >
        {(view) => (
          <>
            {view.approvedCriteria.level_bands === null && <NoLevelBands />}
            <SourceLine view={view} />
            {view.history.map((period) => (
              <PeriodSection
                key={period.averagingPeriod}
                view={view}
                period={period}
                ticks={figureTicks(highestOf(view))}
                stateKnown={!query.isRefetchError}
              />
            ))}
          </>
        )}
      </RereadPage>
    </section>
  );
}

/** Where every figure on the page comes from, and what kind of data it is, said once. */
function SourceLine({ view: { source, history } }: { view: ReadingHistory }) {
  const natures = new Set(
    history.flatMap((period) => [
      ...readingsOf(period).map(({ nature }) => NATURE_LABEL[nature]),
      // The latest is shown even when it is from before the span.
      ...(period.latest.state === 'unavailable' ? [] : [NATURE_LABEL[period.latest.nature]]),
    ]),
  );
  return <p className="text-sm text-mute">แหล่ง: {[source.name, ...natures].join(' · ')}</p>;
}

/** The highest reading of any period: one scale lets the charts be read against one another. */
const highestOf = ({ history }: ReadingHistory) =>
  Math.max(0, ...history.flatMap(readingsOf).map(({ value }) => value));

function PeriodSection({
  view: { span, from, to },
  period,
  ticks,
  stateKnown,
}: {
  view: ReadingHistory;
  period: PeriodHistory;
  ticks: readonly number[];
  stateKnown: boolean;
}) {
  const id = useId();
  const { averagingPeriod, latest, entries } = period;
  const gaps = entries.filter((entry) => entry.kind === 'gap');
  return (
    <section
      aria-labelledby={id}
      className="space-y-2 rounded-xl border border-line bg-card px-4 py-3.5 tabular-nums"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={id} className="text-title font-bold">
          {PERIOD_LABEL[averagingPeriod]}
        </h2>
        <LatestReading latest={latest} stateKnown={stateKnown} />
      </div>
      {gaps.length === entries.length ? (
        // Where no value ever came, the line above has said so and no other span shows more.
        latest.state !== 'unavailable' && (
          <p>
            <NotRecorded>ไม่มีข้อมูลตลอดช่วงที่เลือก</NotRecorded>
          </p>
        )
      ) : (
        <>
          <ReadingChart history={period} span={span} from={from} to={to} ticks={ticks} />
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
            {gaps.length === 0 ? (
              <p className="text-mute">ไม่มีช่วงที่ขาดข้อมูล</p>
            ) : (
              <p>
                <NotRecorded>
                  ไม่มีข้อมูล {gaps.length} ช่วง รวม {gapLength(gaps)}
                </NotRecorded>
              </p>
            )}
            <ReadingTable history={period} />
          </div>
        </>
      )}
    </section>
  );
}

/** The latest reading in one line, in the words of the watch view. */
function LatestReading({
  latest,
  stateKnown,
}: {
  latest: PeriodHistory['latest'];
  /** Whether the server's word on its state is fresh enough to repeat. */
  stateKnown: boolean;
}) {
  if (latest.state === 'unavailable') {
    return (
      <p className="flex flex-wrap items-center gap-x-2 text-sm text-mute">
        <DataQualityTag>{STATE_LABEL.unavailable}</DataQualityTag> ยังไม่เคยได้ค่าที่ใช้ได้
      </p>
    );
  }
  const time = thaiDateTimeOfInstant(latest.dataTime);
  return (
    <p className="text-sm text-mute">
      ค่าล่าสุด{' '}
      <b className="text-body-phone font-bold text-ink sm:text-body">{figureOf(latest.value)}</b>{' '}
      {UNIT} ·{' '}
      {latest.state === 'stale' ? (
        <>
          <DataQualityTag>{STATE_LABEL.stale}</DataQualityTag>{' '}
          <span className="whitespace-nowrap">ข้อมูลเมื่อ {time}</span>
        </>
      ) : (
        <span className="whitespace-nowrap">
          {stateKnown ? `${STATE_LABEL.current} · ` : 'ข้อมูลเมื่อ '}
          {time}
        </span>
      )}
    </p>
  );
}
