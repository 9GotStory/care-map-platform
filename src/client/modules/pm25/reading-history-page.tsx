import { PM25_MODULE, PM25_SECTION_PATH } from '@shared/modules/pm25';
import { DEFAULT_HISTORY_SPAN, HISTORY_SPANS, type HistorySpan } from '@shared/schemas/air-quality';
import { useQuery } from '@tanstack/react-query';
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
import { figureOf, NATURE_LABEL, PAGE_REFUSAL, PERIOD_LABEL, UNIT } from './pm25-labels';
import { ReadingChart } from './reading-chart';
import {
  readingHistoryQueryOptions,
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
  const history = useQuery(readingHistoryQueryOptions(subdistrictCode, span));
  const shown = isRefused(history.error, PAGE_REFUSAL) ? undefined : history.data;
  const name = shown?.subdistrict.name;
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
            {TITLE} {shown && <SubdistrictName subdistrict={shown.subdistrict} />}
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
        query={history}
        title="โหลดค่าฝุ่นย้อนหลังไม่สำเร็จ"
        refusals={PAGE_REFUSAL}
        outdated={(readAt) => `หน้านี้อ่านเมื่อ ${readAt} สถานะอาจเปลี่ยนไปแล้ว`}
      >
        {(view) => (
          <>
            {view.approvedCriteria.level_bands === null && <NoLevelBands />}
            <SourceLine view={view} />
            {view.history.map((each) => (
              <PeriodSection
                key={each.averagingPeriod}
                view={view}
                history={each}
                stateKnown={!history.isRefetchError}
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
    history.flatMap(({ entries }) =>
      entries.flatMap((entry) => (entry.kind === 'reading' ? [NATURE_LABEL[entry.nature]] : [])),
    ),
  );
  return <p className="text-sm text-mute">แหล่ง: {[source.name, ...natures].join(' · ')}</p>;
}

function PeriodSection({
  view: { span, from, to, history: periods },
  history,
  stateKnown,
}: {
  view: ReadingHistory;
  history: PeriodHistory;
  stateKnown: boolean;
}) {
  const id = useId();
  const { averagingPeriod, latest, entries } = history;
  const gaps = entries.filter((entry) => entry.kind === 'gap');
  // One scale for every period, so that the charts can be read against one another.
  const highest = Math.max(
    0,
    ...periods.flatMap((period) =>
      period.entries.flatMap((entry) => (entry.kind === 'reading' ? [entry.value] : [])),
    ),
  );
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
        <p>
          <NotRecorded>ไม่มีข้อมูลตลอดช่วงที่เลือก</NotRecorded>
        </p>
      ) : (
        <>
          <ReadingChart
            history={history}
            span={span}
            from={from}
            to={to}
            ticks={figureTicks(highest)}
          />
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
            {gaps.length === 0 ? (
              <p className="text-mute">ไม่มีช่วงที่ขาดข้อมูล</p>
            ) : (
              <p>
                <NotRecorded>
                  ไม่มีข้อมูล {gaps.length} ช่วง รวม {gapLength(gaps)}
                </NotRecorded>
              </p>
            )}
            <ReadingTable history={history} />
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
        <DataQualityTag>ไม่มีข้อมูล</DataQualityTag> ยังไม่เคยได้ค่าที่ใช้ได้
      </p>
    );
  }
  const time = thaiDateTimeOfInstant(latest.dataTime);
  return (
    <p className="text-sm text-mute">
      ค่าล่าสุด <b className="text-body font-bold text-ink">{figureOf(latest.value)}</b> {UNIT} ·{' '}
      {latest.state === 'stale' ? (
        <>
          <DataQualityTag>ข้อมูลไม่เป็นปัจจุบัน</DataQualityTag> ข้อมูลเมื่อ {time}
        </>
      ) : (
        `${stateKnown ? 'ปัจจุบัน · ' : 'ข้อมูลเมื่อ '}${time}`
      )}
    </p>
  );
}
