import { Link } from 'react-router';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { smallLinkClass } from '@/components/shell/page-style';
import { ReviewFlags } from '@/components/shell/review-flags';
import { wayBackState, type WayBack } from '@/lib/way-back';
import { comparedSections, type Difference } from './compared-facts';
import type { PairView } from './duplicate-queries';
import { itemTypeKey } from '@shared/schemas/data-quality';

type Side = PairView['people'][number];

/** What a fact the two records do not share is marked with, in words (DESIGN.md: never colour alone). */
const DIFFERENCE_WORD: Record<NonNullable<Difference>, string> = {
  different: 'ต่างกัน',
  partly: 'ตรงกันบางส่วน',
  one_sided: 'มีข้างเดียว',
};

const WHO = ['คนที่ 1', 'คนที่ 2'] as const;

/**
 * Both records of a pair side by side, fact by fact (Spec #4 story 57). On a phone the two
 * values stand one above the other under the name of the fact. The roles are said outright,
 * for a table laid out as blocks is no longer read as one.
 */
export function PairComparison({
  sides,
  wayBack,
}: {
  sides: readonly [Side, Side];
  wayBack: WayBack;
}) {
  const sections = comparedSections(sides[0].person, sides[1].person);
  const all = sections.flatMap(({ facts }) => facts);
  const said = (['different', 'partly', 'one_sided'] as const).flatMap((difference) => {
    const count = all.filter((fact) => fact.difference === difference).length;
    return count > 0 ? [`${DIFFERENCE_WORD[difference]} ${count} เรื่อง`] : [];
  });
  return (
    <div className="space-y-2">
      <p className="text-pretty tabular-nums">
        {said.length > 0 ? said.join(' · ') : 'ไม่พบเรื่องที่ต่างกันในข้อมูลที่เทียบได้'}
      </p>
      <table
        role="table"
        aria-label="เทียบข้อมูลของสองคน"
        className="block w-full table-fixed rounded-xl border border-line bg-card text-left tabular-nums sm:table sm:border-separate sm:border-spacing-0"
      >
        <thead role="rowgroup" className="block sm:sticky sm:top-0 sm:table-header-group">
          <tr role="row" className="block sm:table-row">
            <th
              role="columnheader"
              scope="col"
              className="hidden rounded-tl-xl border-b border-line bg-card px-4 py-3 text-left align-bottom text-label font-semibold text-mute sm:table-cell sm:w-48"
            >
              เรื่อง
            </th>
            {sides.map(({ handle, person, sourceRecord }, index) => (
              <th
                key={handle}
                role="columnheader"
                scope="col"
                className="block border-b border-line bg-card px-3.5 py-3 text-left align-top font-normal max-sm:first-of-type:rounded-t-xl sm:table-cell sm:border-l sm:px-4 sm:last:rounded-tr-xl"
              >
                <span className="block text-label font-semibold text-mute">{WHO[index]}</span>{' '}
                <span className="block text-title font-bold break-words">{person.fullName}</span>{' '}
                {sourceRecord && (
                  <span className="block text-sm break-words text-mute">
                    ต้นทาง: {sourceRecord.system} {sourceRecord.recordId}
                  </span>
                )}{' '}
                <Link
                  to={`/person#${handle}`}
                  state={wayBackState(wayBack)}
                  aria-label={`เปิดหน้าบุคคล ${WHO[index]} ${person.fullName}`}
                  className={smallLinkClass}
                >
                  เปิดหน้าบุคคล
                </Link>
                {/* What else waits about them: a disputed fact never looks settled (story 14). */}
                <span className="flex flex-wrap gap-1 empty:hidden">
                  <ReviewFlags
                    reviews={person.openItems.flatMap((item) =>
                      item.kind === 'data_quality_review' ? [itemTypeKey(item)] : [],
                    )}
                  />
                </span>
              </th>
            ))}
          </tr>
        </thead>
        {sections.map(({ title, facts }) => (
          <tbody key={title} role="rowgroup" className="block sm:table-row-group">
            <tr role="row" className="block sm:table-row">
              <th
                role="rowheader"
                scope="rowgroup"
                colSpan={3}
                className="block border-b border-line bg-soft px-3.5 py-2 text-left font-bold sm:table-cell sm:px-4"
              >
                {title}
              </th>
            </tr>
            {facts.map(({ label, facts: values, difference }) => (
              <tr
                key={label}
                role="row"
                className={`block border-b border-rule px-3.5 py-3 sm:table-row ${
                  difference === 'different' ? 'bg-dq-tint' : ''
                }`}
              >
                <th
                  role="rowheader"
                  scope="row"
                  className="block pb-1 text-left align-top text-sm font-semibold text-mute sm:table-cell sm:border-b sm:border-rule sm:px-4 sm:py-2.5"
                >
                  {label}{' '}
                  {difference && <DataQualityTag>{DIFFERENCE_WORD[difference]}</DataQualityTag>}
                </th>
                {values.map(({ shown }, index) => (
                  <td
                    key={WHO[index]}
                    role="cell"
                    className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-2 py-1 align-top sm:table-cell sm:border-b sm:border-l sm:border-rule sm:px-4 sm:py-2.5"
                  >
                    {/* The column head says it where there are columns. */}
                    <span aria-hidden="true" className="text-sm text-mute sm:hidden">
                      {WHO[index]}
                    </span>{' '}
                    <div className="min-w-0 break-words">{shown}</div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
