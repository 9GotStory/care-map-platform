import { PM25_MODULE, PM25_SECTION_PATH } from '@shared/modules/pm25';
import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { Link } from 'react-router';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { FigurePlaceholder } from '@/components/shell/loading-placeholder';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { PERIOD_LABEL, STATE_LABEL } from './pm25-labels';
import { SubdistrictName } from './subdistrict-name';
import { watchQueryOptions, type WatchedReading, type WatchView } from './watch-queries';

/**
 * Each subdistrict's reading status on the district overview (Spec #3 story 9), as the watch
 * view states it and in its order, with no figure. The whole tile opens the watch view. Once a
 * read fails nothing is said of any subdistrict: a state may have changed since.
 */
export function ReadingStatusTile() {
  const id = useId();
  const watch = useQuery(watchQueryOptions);
  const view = watch.isError ? undefined : watch.data;
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h2 id={id} className="text-title font-bold">
        สถานะค่าฝุ่นรายตำบล
      </h2>
      <div className="group relative overflow-hidden rounded-xl border border-line bg-card hover:bg-row-hover has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-flood">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5">
          <Link
            to={PM25_SECTION_PATH}
            // The whole tile shows the focus, as the whole tile is the target.
            className="font-bold text-flood outline-none group-hover:underline after:absolute after:inset-0"
          >
            {PM25_MODULE.displayName}
          </Link>
          {view?.approvedCriteria.level_bands === null && (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-mute">
              <DataQualityTag>ยังไม่มีเกณฑ์</DataQualityTag> สถานะนี้ไม่ได้บอกว่าอากาศดีหรือไม่ดี
            </p>
          )}
          {watch.isError && <DataQualityTag>ไม่ทราบสถานะ</DataQualityTag>}
          {watch.isPending && <FigurePlaceholder />}
        </div>
        {view && <Subdistricts subdistricts={view.subdistricts} />}
      </div>
    </section>
  );
}

function Subdistricts({ subdistricts }: Pick<WatchView, 'subdistricts'>) {
  return (
    // Each cell draws its right and top line; those along the right edge fall outside the clip.
    <ul className="-mr-px grid text-sm tabular-nums sm:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
      {subdistricts.map((subdistrict) => (
        <li
          key={subdistrict.code}
          className="border-t border-r border-line px-4 py-2 max-sm:flex max-sm:items-start max-sm:justify-between max-sm:gap-x-4"
        >
          <span className="block text-body-phone font-semibold sm:text-body">
            <SubdistrictName subdistrict={subdistrict} prefix="" />
          </span>{' '}
          <Status readings={subdistrict.readings} />
        </li>
      ))}
    </ul>
  );
}

/** One state where every averaging period has it; otherwise each period with its own. */
function Status({ readings }: { readings: readonly WatchedReading[] }) {
  const [first] = readings;
  if (!first) return null;
  if (readings.every((reading) => sameStatus(reading, first))) return <State reading={first} />;
  return (
    <span className="block space-y-0.5 max-sm:text-right">
      {readings.map((reading) => (
        <span key={reading.averagingPeriod} className="block">
          <span className="text-mute">{PERIOD_LABEL[reading.averagingPeriod]}</span>{' '}
          <State reading={reading} />
        </span>
      ))}
    </span>
  );
}

function sameStatus(one: WatchedReading, other: WatchedReading): boolean {
  if (one.state === 'stale' && other.state === 'stale') return one.dataTime === other.dataTime;
  return one.state === other.state;
}

function State({ reading }: { reading: WatchedReading }) {
  if (reading.state === 'unavailable')
    return <DataQualityTag>{STATE_LABEL.unavailable}</DataQualityTag>;
  if (reading.state === 'current') return <span className="text-mute">{STATE_LABEL.current}</span>;
  return (
    <span className="max-sm:text-right">
      <DataQualityTag>{STATE_LABEL.stale}</DataQualityTag>{' '}
      <span className="mt-0.5 block text-label text-mute">
        ข้อมูลเมื่อ {thaiDateTimeOfInstant(reading.dataTime)}
      </span>
    </span>
  );
}
