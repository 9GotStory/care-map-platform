import { FOLLOW_UP_STATES, type FollowUpState } from '@shared/schemas/pm25-follow-up';
import { useId, useState, type ReactNode } from 'react';
import { DataQualityTag, NotRecorded } from '@/components/shell/data-quality-tag';
import { secondaryButtonClass } from '@/components/shell/form-controls';
import { FOLLOW_UP_WORD, NO_UNIT } from './follow-up-labels';
import type { UnitProgress } from './follow-up-queries';
import { FollowUpGlyph } from './follow-up-stamp';

const countFormat = new Intl.NumberFormat('th-TH');

type Counts = Record<FollowUpState, number>;

const totalOf = (counts: Counts) =>
  FOLLOW_UP_STATES.reduce((total, state) => total + counts[state], 0);

/**
 * How far following up has come, of everyone this reader reaches in the area (Spec #3
 * stories 29 and 30). Not yet followed up is first and on its own; no share of the whole is
 * worked out, which would fold it in.
 */
export function FollowUpProgress({
  progress,
  byUnit,
}: {
  progress: readonly UnitProgress[];
  /** For the district, which looks for the unit that needs help; a unit sees only its own. */
  byUnit: boolean;
}) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const sums = Object.fromEntries(
    FOLLOW_UP_STATES.map((state) => [
      state,
      progress.reduce((sum, { inArea }) => sum + inArea[state], 0),
    ]),
  ) as Counts;
  return (
    <section aria-labelledby={id} className="space-y-2.5">
      <h2 id={id} className="text-title font-bold">
        ความคืบหน้า
      </h2>
      <ul
        aria-label="ความคืบหน้ารวม"
        className="grid grid-cols-2 overflow-hidden rounded-xl border border-line bg-card tabular-nums sm:flex sm:w-fit"
      >
        {FOLLOW_UP_STATES.map((state) => (
          <Count key={state} count={sums[state]} first={state === 'not_followed_up'}>
            <FollowUpGlyph state={state} />
            {FOLLOW_UP_WORD[state]}
          </Count>
        ))}
        <Count count={totalOf(sums)} total>
          รวม
        </Count>
      </ul>
      {byUnit && (
        <>
          <button
            type="button"
            aria-expanded={shown}
            aria-controls={`${id}-units`}
            onClick={() => setShown(!shown)}
            className={`${secondaryButtonClass} w-full sm:hidden`}
          >
            {shown ? 'ซ่อนรายหน่วย' : 'ดูแยกรายหน่วย'}
          </button>
          <div id={`${id}-units`} className={shown ? '' : 'max-sm:hidden'}>
            <UnitTable progress={progress} />
          </div>
        </>
      )}
    </section>
  );
}

/** One cell of DESIGN.md's Count Group: what is counted, over its figure. */
function Count({
  count,
  first = false,
  total = false,
  children,
}: {
  count: number;
  first?: boolean;
  total?: boolean;
  children: ReactNode;
}) {
  return (
    <li
      className={`border-line px-[18px] pt-[9px] pb-2.5 max-sm:border-t max-sm:px-3.5 max-sm:even:border-r sm:not-first:border-l ${first ? 'max-sm:col-span-2 max-sm:border-t-0' : ''} ${total ? 'bg-soft' : ''}`}
    >
      <span className="flex items-center gap-1.5 text-(length:--text-secondary) font-semibold whitespace-nowrap text-mute">
        {children}
      </span>{' '}
      <span className="text-figure-phone font-bold sm:text-figure">
        {countFormat.format(count)}
      </span>{' '}
      <span className="text-(length:--text-secondary) font-medium text-mute">คน</span>
    </li>
  );
}

/** Each unit by name, then those nobody is responsible for. On a phone, a card for each. */
function UnitTable({ progress }: { progress: readonly UnitProgress[] }) {
  return (
    <table
      aria-label="ความคืบหน้ารายหน่วย"
      className="w-full border-collapse tabular-nums max-sm:block sm:overflow-hidden sm:rounded-xl sm:border sm:border-line sm:bg-card"
    >
      <thead className="bg-soft max-sm:sr-only">
        <tr className="text-label font-semibold text-mute">
          <th scope="col" className="h-10 px-4 text-left">
            หน่วย
          </th>
          {FOLLOW_UP_STATES.map((state) => (
            <th key={state} scope="col" className="h-10 px-3 text-right whitespace-nowrap">
              {FOLLOW_UP_WORD[state]}
            </th>
          ))}
          <th scope="col" className="h-10 px-4 text-right">
            รวม
          </th>
        </tr>
      </thead>
      <tbody className="max-sm:block max-sm:space-y-2.5">
        {progress.map(({ unit, inArea, withoutResidence }) => (
          <tr
            key={unit.kind === 'unit' ? unit.serviceUnitId : unit.kind}
            className="border-rule align-baseline max-sm:block max-sm:rounded-xl max-sm:border max-sm:border-line max-sm:bg-card max-sm:px-3.5 max-sm:py-3 sm:border-t"
          >
            <th
              scope="row"
              className="px-4 py-[9px] text-left font-semibold break-words max-sm:block max-sm:p-0 max-sm:pb-1"
            >
              {unit.kind === 'unit' ? unit.name : <DataQualityTag>{NO_UNIT}</DataQualityTag>}
              {withoutResidence > 0 && (
                <span className="block text-sm font-normal">
                  <NotRecorded>
                    ไม่ได้บันทึกที่อยู่หลักอีก {countFormat.format(withoutResidence)} คน
                  </NotRecorded>
                </span>
              )}
            </th>
            {FOLLOW_UP_STATES.map((state) => (
              <Figure key={state} label={FOLLOW_UP_WORD[state]} count={inArea[state]} />
            ))}
            <Figure label="รวม" count={totalOf(inArea)} last />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Figure({ label, count, last = false }: { label: string; count: number; last?: boolean }) {
  return (
    <td
      className={`py-[9px] text-right max-sm:flex max-sm:justify-between max-sm:p-0 max-sm:py-0.5 ${last ? 'px-4' : 'px-3'} ${count === 0 ? 'text-mute' : 'font-semibold'}`}
    >
      {/* Beside its figure on a phone, where the headings are out of sight. */}
      <span
        aria-hidden="true"
        data-label={label}
        className="text-sm font-normal text-mute before:content-[attr(data-label)] sm:hidden"
      />
      {countFormat.format(count)}
    </td>
  );
}
