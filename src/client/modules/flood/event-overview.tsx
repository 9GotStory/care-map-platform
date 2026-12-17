import { UNASSIGNED_QUEUE_PATH } from '@shared/modules/registry';
import { EVACUATION_STATUSES, type EvacuationStatus } from '@shared/schemas/evacuation-status';
import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { DataQualityTag, NotRecorded } from '@/components/shell/data-quality-tag';
import {
  focusRing,
  linkClass,
  secondaryButtonClass,
  segmentClass,
  segmentedClass,
} from '@/components/shell/form-controls';
import { effectiveText } from '@/lib/recorded-by';
import {
  totalOf,
  unitKeyOf,
  unitName,
  villageName,
  type EventListChoice,
  type EventListPage,
  type StatusCounts,
} from './flood-queries';
import { StatusGlyph } from './status-glyph';
import { STATUS_WORD } from './status-labels';

type Overview = NonNullable<EventListPage['overview']>;
type By = 'unit' | 'village';

const BY: Record<By, { button: string; table: string; heading: string }> = {
  unit: { button: 'รายหน่วย', table: 'ภาพรวมรายหน่วย', heading: 'หน่วย' },
  village: { button: 'รายหมู่บ้าน', table: 'ภาพรวมรายหมู่บ้าน', heading: 'หมู่บ้าน' },
};
const LAST_SAVED = 'บันทึกล่าสุด';
const TOTAL = 'รวม';

const countFormat = new Intl.NumberFormat('th-TH');

/** Leads to the list behind a figure: exactly whom it counts, and nothing it was kept to before. */
export interface FigureLink {
  to: (choice: EventListChoice) => { search: string };
  onOpen: () => void;
}

/** One row: whose figures they are, and what keeps the list to them. */
interface Row {
  key: string;
  name: string;
  head: ReactNode;
  counts: StatusCounts;
  kept: EventListChoice;
  /** When a unit last saved a status; a village has none, and nobody is there to save one for the Unassigned. */
  lastSaved?: ReactNode;
  /** What to do about the row instead. */
  action?: ReactNode;
}

/**
 * Where the evacuation has stalled, for the District Health Office (Spec #2 story 37): the
 * whole area by unit or by village, whatever the list below is kept to. Every figure opens
 * the list behind it. On a phone or a tablet it waits behind a button, each row a card.
 */
export function EventOverview({
  overview,
  readAt,
  link,
}: {
  overview: Overview;
  /** When it was read: a time from another day says which. */
  readAt: string;
  link: FigureLink;
}) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const [by, setBy] = useState<By>('unit');
  const rows = by === 'unit' ? unitRows(overview, readAt) : villageRows(overview);
  return (
    <section aria-labelledby={id} className="space-y-2.5 pt-1">
      <h2 id={id} className="text-title font-bold">
        ภาพรวม
      </h2>
      <button
        type="button"
        aria-expanded={shown}
        aria-controls={`${id}-by`}
        onClick={() => setShown(!shown)}
        className={`${secondaryButtonClass} max-sm:w-full lg:hidden`}
      >
        {shown ? 'ซ่อนภาพรวม' : 'ดูภาพรวมรายหน่วยและหมู่บ้าน'}
      </button>
      <div id={`${id}-by`} className={`space-y-2.5 ${shown ? '' : 'max-lg:hidden'}`}>
        <div role="group" aria-label="แยกภาพรวมตาม" className={segmentedClass}>
          {(['unit', 'village'] as const).map((each) => (
            <button
              key={each}
              type="button"
              aria-pressed={by === each}
              onClick={() => setBy(each)}
              className={`${segmentClass} aria-pressed:bg-flood`}
            >
              {BY[each].button}
            </button>
          ))}
        </div>
        <table
          aria-label={BY[by].table}
          className="w-full border-collapse tabular-nums max-lg:block lg:overflow-hidden lg:rounded-xl lg:border lg:border-line lg:bg-card"
        >
          <thead className="bg-soft max-lg:sr-only">
            <tr className="text-label font-semibold text-mute">
              <th scope="col" className="h-10 px-4 text-left">
                {BY[by].heading}
              </th>
              {EVACUATION_STATUSES.map((status) => (
                <th key={status} scope="col" className="px-2 py-1.5 text-right">
                  <span className="flex items-center justify-end gap-1.5">
                    <StatusGlyph status={status} />
                    {STATUS_WORD[status]}
                  </span>
                </th>
              ))}
              <th scope="col" className="px-3 text-right">
                {TOTAL}
              </th>
              {by === 'unit' && (
                <th scope="col" className="px-4 text-left whitespace-nowrap">
                  {LAST_SAVED}
                </th>
              )}
            </tr>
          </thead>
          <tbody className="max-lg:grid max-lg:gap-2.5 sm:max-lg:grid-cols-2">
            {rows.map((row) => (
              <OverviewRow key={row.key} row={row} link={link} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function unitRows({ units }: Overview, readAt: string): Row[] {
  return units.map(({ unit, statusCounts, lastSavedAt }) => ({
    key: unitKeyOf(unit),
    name: unitName(unit),
    head: unit.kind === 'unit' ? unit.name : <DataQualityTag>{unitName(unit)}</DataQualityTag>,
    counts: statusCounts,
    kept: { unit: unitKeyOf(unit) },
    // What the Unassigned need is a unit (Spec #2 story 38).
    action: unit.kind === 'unassigned' && (
      <Link
        to={UNASSIGNED_QUEUE_PATH}
        className={`inline-flex min-h-11 items-center lg:min-h-0 ${linkClass}`}
      >
        ไปกำหนดหน่วย
      </Link>
    ),
    lastSaved:
      unit.kind === 'unassigned' ? undefined : lastSavedAt === null ? (
        <NotRecorded>ยังไม่เคยบันทึก</NotRecorded>
      ) : (
        `${effectiveText(lastSavedAt, Date.parse(readAt))}\u00a0น.`
      ),
  }));
}

const villageRows = ({ villages }: Overview): Row[] =>
  villages.map(({ village, subdistrictName, statusCounts }) => ({
    key: village.code,
    name: villageName(village),
    head: (
      <>
        {villageName(village)}{' '}
        <span className="text-sm font-normal text-mute">ต.{subdistrictName}</span>
      </>
    ),
    counts: statusCounts,
    kept: { village: village.code },
  }));

function OverviewRow({
  row: { name, head, counts, kept, lastSaved, action },
  link,
}: {
  row: Row;
  link: FigureLink;
}) {
  const total = totalOf(counts);
  const figure = (word: string, count: number, status?: EvacuationStatus) => (
    <Figure
      key={word}
      of={name}
      word={word}
      count={count}
      to={link.to({ ...kept, status })}
      onOpen={link.onOpen}
    />
  );
  return (
    <tr className="border-rule align-baseline max-lg:grid max-lg:grid-cols-2 max-lg:content-start max-lg:gap-x-4 max-lg:rounded-xl max-lg:border max-lg:border-line max-lg:bg-card max-lg:px-3.5 max-lg:py-3 lg:border-t">
      <th
        scope="row"
        className="px-4 py-[9px] text-left font-semibold break-words max-lg:col-span-2 max-lg:p-0 max-lg:pb-1"
      >
        {head}
      </th>
      {total === 0 ? (
        // Nought in every status would read as nobody left to reach.
        <td
          colSpan={EVACUATION_STATUSES.length + 1}
          className="px-3 py-[9px] text-right max-lg:col-span-2 max-lg:p-0 max-lg:text-left"
        >
          <NotRecorded>ยังไม่มีคนในรายชื่อ</NotRecorded>
        </td>
      ) : (
        <>
          {EVACUATION_STATUSES.map((status) => figure(STATUS_WORD[status], counts[status], status))}
          {figure(TOTAL, total)}
        </>
      )}
      {(lastSaved || action) && (
        <td className="px-4 py-[9px] whitespace-nowrap max-lg:col-span-2 max-lg:flex max-lg:items-center max-lg:justify-between max-lg:p-0 max-lg:pt-1">
          {lastSaved && <PhoneLabel>{LAST_SAVED}</PhoneLabel>}
          {lastSaved ?? action}
        </td>
      )}
    </tr>
  );
}

/** A column's heading beside its value on a card, where the headings are out of sight. */
const PhoneLabel = ({ children }: { children: string }) => (
  <span
    aria-hidden="true"
    data-label={children}
    className="text-sm font-normal text-mute before:content-[attr(data-label)] lg:hidden"
  />
);

function Figure({
  of,
  word,
  count,
  to,
  onOpen,
}: {
  of: string;
  word: string;
  count: number;
  to: { search: string };
  onOpen: () => void;
}) {
  const figure = countFormat.format(count);
  return (
    <td className="px-1 text-right max-lg:p-0">
      <Link
        to={to}
        onClick={onOpen}
        aria-label={`${of} ${word} ${figure} คน`}
        className={`flex min-h-11 items-center justify-between gap-2 rounded-[4px] hover:bg-soft lg:inline-flex lg:min-h-[38px] lg:min-w-11 lg:justify-end lg:px-2 ${focusRing}`}
      >
        <PhoneLabel>{word}</PhoneLabel>
        <span
          className={
            count === 0 ? 'text-mute' : 'font-semibold text-flood underline underline-offset-4'
          }
        >
          {figure}
        </span>
      </Link>
    </td>
  );
}
