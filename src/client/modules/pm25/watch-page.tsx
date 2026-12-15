import type { AveragingPeriod, ReadingNature } from '@shared/schemas/air-quality';
import { useQuery } from '@tanstack/react-query';
import { DataQualityTag, NotRecorded } from '@/components/shell/data-quality-tag';
import { LoadFailure, PageReadState } from '@/components/shell/page-read-state';
import { failureCode } from '@/lib/failure-code';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageRead } from '@/lib/use-page-read';
import {
  watchQueryOptions,
  type WatchedReading,
  type WatchedSubdistrict,
  type WatchView,
} from './watch-queries';

const PERIOD_LABEL: Record<AveragingPeriod, string> = {
  '1h': 'เฉลี่ย 1 ชั่วโมง',
  '24h': 'เฉลี่ย 24 ชั่วโมง',
};

const NATURE_LABEL: Record<ReadingNature, string> = {
  satellite_derived: 'ประมาณจากข้อมูลดาวเทียม',
};

const figureFormat = new Intl.NumberFormat('th-TH', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Refusals that trying again cannot mend. */
const REFUSALS: Partial<Record<string, string>> = {
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์ดูค่าฝุ่น PM2.5',
  MODULE_NOT_ACTIVATED: 'โมดูลฝุ่น PM2.5 ยังไม่ได้เปิดใช้',
};

/**
 * The PM2.5 watch view (Spec #3 stories 1–7; information architecture §7): the latest
 * reading of every subdistrict, in the order of their codes and never ranked by figure.
 * Nothing here says whether the air is good or bad: no criteria are approved (OI-26).
 */
export function WatchPage() {
  useDocumentTitle('ฝุ่น PM2.5');
  const watch = useQuery(watchQueryOptions);
  const read = usePageRead(watch);
  // A role or the Module taken away while the page is open takes the readings with it.
  const refused = REFUSALS[failureCode(watch.error) ?? ''] !== undefined;
  return (
    <section className="space-y-4">
      <h1 className="flex items-center gap-2.5 text-xl leading-snug font-bold tracking-[-0.01em] sm:text-2xl">
        {/* The Module's cover colour as its swatch; its own shell waits for one (Cover Colour Rule). */}
        <span aria-hidden="true" className="h-[18px] w-[9px] shrink-0 bg-haze" />
        ฝุ่น PM2.5
      </h1>
      {read.status === 'ready' && watch.data && !refused ? (
        <>
          {watch.data.criteria === 'not_approved' && <NoCriteria />}
          {watch.isRefetchError && (
            <LoadFailure
              title="อ่านข้อมูลใหม่ไม่สำเร็จ"
              reason={`ตารางนี้อ่านเมื่อ ${thaiDateTimeOfInstant(new Date(watch.dataUpdatedAt).toISOString())} สถานะอาจเปลี่ยนไปแล้ว`}
              read={read}
            />
          )}
          <RetrievalLine view={watch.data} />
          <ReadingTable
            subdistricts={watch.data.subdistricts}
            statesKnown={!watch.isRefetchError}
          />
        </>
      ) : (
        <PageReadState
          read={refused ? { ...read, status: 'failed' } : read}
          title="โหลดค่าฝุ่นไม่สำเร็จ"
          refusals={REFUSALS}
        />
      )}
    </section>
  );
}

/** Said before any figure, so that the absence of criteria is never read as good news (story 6). */
function NoCriteria() {
  return (
    <p className="flex max-w-3xl flex-wrap items-center gap-x-2.5 gap-y-1">
      <DataQualityTag>ยังไม่มีเกณฑ์</DataQualityTag>
      <span>ยังไม่มีเกณฑ์สุขภาพที่อนุมัติ ตัวเลขนี้จึงไม่ได้บอกว่าอากาศดีหรือไม่ดี</span>
    </p>
  );
}

/**
 * The latest round of retrieval, and how many subdistricts it left without a value. It
 * speaks of the round only: the table may still hold figures from an earlier one.
 */
function RetrievalLine({ view: { lastRetrieval, subdistricts } }: { view: WatchView }) {
  if (lastRetrieval === null) {
    return (
      <p className="text-sm">
        <NotRecorded>ยังไม่เคยดึงข้อมูล</NotRecorded>
      </p>
    );
  }
  const missing = lastRetrieval.withoutValue.length;
  return (
    <p className="flex flex-wrap gap-x-2 text-sm text-mute tabular-nums">
      <span>ดึงข้อมูลรอบล่าสุด {thaiDateTimeOfInstant(lastRetrieval.at)}</span>
      {missing > 0 && (
        <NotRecorded>
          รอบนี้ไม่ได้ข้อมูล {missing} จาก {subdistricts.length} ตำบล
        </NotRecorded>
      )}
    </p>
  );
}

/** A table on a desktop; on a phone each row is a card, its averaging periods named in place. */
function ReadingTable({
  subdistricts,
  statesKnown,
}: {
  subdistricts: readonly WatchedSubdistrict[];
  /** Whether the server's word on each reading's state is fresh enough to repeat. */
  statesKnown: boolean;
}) {
  const periods = subdistricts[0]?.readings.map(({ averagingPeriod }) => averagingPeriod) ?? [];
  return (
    <table className="w-full border-collapse tabular-nums max-sm:block sm:table-fixed sm:overflow-hidden sm:rounded-xl sm:border sm:border-line sm:bg-card">
      <thead className="bg-soft max-sm:sr-only">
        <tr className="text-left text-label font-semibold text-mute">
          <th scope="col" className="h-10 w-[22%] px-4">
            ตำบล
          </th>
          {periods.map((period) => (
            <th key={period} scope="col" className="h-10 w-[25%] px-4 whitespace-nowrap">
              {PERIOD_LABEL[period]}
            </th>
          ))}
          <th scope="col" className="h-10 px-4 whitespace-nowrap">
            แหล่งและชนิดข้อมูล
          </th>
        </tr>
      </thead>
      <tbody className="max-sm:block max-sm:space-y-2.5">
        {subdistricts.map((subdistrict) => (
          <tr
            key={subdistrict.code}
            className="border-rule align-top max-sm:block max-sm:space-y-2.5 max-sm:rounded-xl max-sm:border max-sm:border-line max-sm:bg-card max-sm:px-3.5 max-sm:py-3 sm:border-t"
          >
            <th
              scope="row"
              className="px-4 py-[9px] text-left font-semibold max-sm:block max-sm:p-0 max-sm:text-title max-sm:font-bold"
            >
              {subdistrict.name ?? (
                <>
                  {subdistrict.code} <NotRecorded>ยังไม่บันทึกชื่อตำบล</NotRecorded>
                </>
              )}
            </th>
            {subdistrict.readings.map((reading) => (
              <td key={reading.averagingPeriod} className="px-4 py-[9px] max-sm:block max-sm:p-0">
                <span className="block text-label font-semibold text-mute sm:hidden">
                  {PERIOD_LABEL[reading.averagingPeriod]}{' '}
                </span>
                <Reading reading={reading} stateKnown={statesKnown} />
              </td>
            ))}
            <td className="px-4 py-[9px] text-sm text-mute max-sm:block max-sm:p-0">
              <span className="block text-label font-semibold sm:hidden">แหล่งและชนิดข้อมูล </span>
              <Sources readings={subdistrict.readings} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * One reading. The figure is always in ink, whatever it is; what is missing or out of
 * date is said in the data-quality language, and a missing figure is never a nought.
 */
function Reading({ reading, stateKnown }: { reading: WatchedReading; stateKnown: boolean }) {
  if (reading.state === 'unavailable') {
    return (
      <>
        <DataQualityTag>ไม่มีข้อมูล</DataQualityTag>
        <span className="mt-0.5 block text-sm text-mute">ยังไม่เคยได้ค่าที่ใช้ได้</span>
      </>
    );
  }
  const time = thaiDateTimeOfInstant(reading.dataTime);
  return (
    <>
      <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="inline-flex items-baseline gap-1.5">
          {/* Wide enough for three digits, so decimal points line up down the column. */}
          <span className="text-figure-phone font-bold sm:min-w-[4.5ch] sm:text-right sm:text-figure">
            {figureFormat.format(reading.value)}
          </span>{' '}
          <span className="text-(length:--text-secondary) font-medium text-mute">มคก./ลบ.ม.</span>
        </span>
        {reading.state === 'stale' && <DataQualityTag>ข้อมูลไม่เป็นปัจจุบัน</DataQualityTag>}
      </span>
      <span className="block text-sm text-mute">
        {reading.state === 'current' && stateKnown ? 'ปัจจุบัน · ' : 'ข้อมูลเมื่อ '}
        {time}
      </span>
    </>
  );
}

/** Where a subdistrict's readings come from, and what kind of data they are, each said once. */
function Sources({ readings }: { readings: readonly WatchedReading[] }) {
  const said = new Map(
    readings.flatMap((reading) =>
      reading.state === 'unavailable'
        ? []
        : [[`${reading.source.id}:${reading.nature}`, reading] as const],
    ),
  );
  if (said.size === 0) return <NotRecorded>ยังไม่มีข้อมูลจากแหล่งใด</NotRecorded>;
  return [...said].map(([key, { source, nature }]) => (
    <span key={key} className="block">
      <span className="block text-ink">{source.name}</span> {NATURE_LABEL[nature]}
    </span>
  ));
}
