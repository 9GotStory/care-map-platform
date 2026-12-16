import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { PageReadState } from '@/components/shell/page-read-state';
import { focusRing, registryPrimaryButtonClass } from '@/components/shell/form-controls';
import { ReviewFlags } from '@/components/shell/review-flags';
import { SavedNotice } from '@/components/shell/saved-notice';
import { Pager } from '@/components/shell/pager';
import { sessionQueryOptions } from '@/features/session/queries';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageInAddress } from '@/lib/use-page-in-address';
import { usePageRead } from '@/lib/use-page-read';
import { AgeText } from '@/components/shell/age-text';
import { peoplePageQueryOptions } from './people-queries';
import { PossibleDuplicateTag } from './possible-duplicate-tag';
import { savedIn } from './saved-state';
import { ResponsibleUnitText } from './responsible-unit-text';

/**
 * My unit's people (#12; information architecture §4): the Persons the unit is
 * responsible for, by name, age and village. A table on a desktop, the same rows
 * as cards on a phone; a row opens the person page and never expands in place.
 */
export function PeopleListPage() {
  useDocumentTitle('คนในความดูแล');
  const location = useLocation();
  const navigate = useNavigate();
  // Said once, to whoever can no longer open the Person (#21): a reload never repeats it.
  const [deathConfirmed] = useState(() => savedIn(location.state)?.kind === 'deathConfirmed');
  useEffect(() => {
    if (deathConfirmed) void navigate({ search: location.search }, { replace: true, state: null });
  }, [deathConfirmed, navigate, location.search]);
  const session = useQuery(sessionQueryOptions);
  // District Health Office Staff see many units' people, so each row says whose they are (ADR-0007).
  const showsUnit =
    session.data?.kind === 'signed-in' &&
    session.data.roles.some((role) => role.role === 'district_health_office_staff');
  const [page, setPage] = usePageInAddress();
  const people = useQuery({ ...peoplePageQueryOptions(page), placeholderData: keepPreviousData });
  const read = usePageRead(people);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-xl leading-snug font-bold tracking-[-0.01em] text-balance sm:text-2xl">
          คนในความดูแล
        </h1>
        <Link
          to="/people/new"
          className={`${registryPrimaryButtonClass} inline-flex items-center gap-2 max-sm:w-full max-sm:justify-center`}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 18 18"
            className="size-[18px]"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M9 3.5v11M3.5 9h11" />
          </svg>
          ลงทะเบียนคนใหม่
        </Link>
      </div>

      {deathConfirmed && (
        <SavedNotice>
          <strong>ยืนยันการเสียชีวิตแล้ว</strong>
          <span className="text-sm">รายชื่อนี้ไม่แสดงคนดังกล่าวอีก ถ้าบันทึกผิด ให้ติดต่อ สสอ.</span>
        </SavedNotice>
      )}

      <PageReadState
        read={read}
        title="โหลดรายชื่อไม่สำเร็จ"
        refusals={{ FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์ดูรายชื่อคนในความดูแล' }}
      />
      {read.status === 'ready' && people.data && people.data.people.length === 0 && page === 1 && (
        <div className="max-w-xl rounded-xl border border-line bg-card p-6">
          <p className="font-semibold">ยังไม่มีคนในความดูแล</p>
          <p className="mt-1 text-sm text-mute">คนที่หน่วยลงทะเบียนจะปรากฏที่นี่ เรียงตามชื่อ</p>
        </div>
      )}
      {read.status === 'ready' && people.data && people.data.people.length > 0 && (
        <>
          <table className="w-full border-collapse tabular-nums max-sm:block sm:overflow-hidden sm:rounded-xl sm:border sm:border-line sm:bg-card">
            <thead className="bg-soft max-sm:sr-only">
              <tr className="text-left text-label font-semibold text-mute">
                <th scope="col" className="h-10 px-4">
                  ชื่อ-สกุล
                </th>
                <th scope="col" className="h-10 px-4 whitespace-nowrap">
                  อายุ
                </th>
                <th scope="col" className="h-10 px-4">
                  หมู่บ้าน
                </th>
                {showsUnit && (
                  <th scope="col" className="h-10 px-4">
                    หน่วยบริการหลักที่รับผิดชอบ
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="max-sm:block max-sm:space-y-2.5">
              {people.data.people.map((person) => (
                <tr
                  key={person.handle}
                  className="relative border-rule hover:bg-row-hover max-sm:block max-sm:rounded-xl max-sm:border max-sm:border-line max-sm:bg-card max-sm:px-3.5 max-sm:py-3 sm:border-t"
                >
                  <td className="px-4 py-[9px] max-sm:block max-sm:p-0">
                    <Link
                      to={`/person#${person.handle}`}
                      className={`rounded-[4px] font-semibold text-ink after:absolute after:inset-0 after:rounded-xl hover:underline max-sm:text-title max-sm:font-bold ${focusRing}`}
                    >
                      {person.fullName}
                    </Link>
                    {(person.possibleDuplicate || person.dataQualityReviews.length > 0) && (
                      <p className="flex flex-wrap gap-1 pt-0.5">
                        {person.possibleDuplicate && <PossibleDuplicateTag />}
                        <ReviewFlags reviews={person.dataQualityReviews} />
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-[9px] text-body whitespace-nowrap max-sm:inline max-sm:p-0 max-sm:text-sm max-sm:text-mute">
                    <AgeText age={person.age} />
                  </td>
                  <td className="px-4 py-[9px] text-body max-sm:inline max-sm:p-0 max-sm:text-sm max-sm:text-mute">
                    <span aria-hidden="true" className="sm:hidden">
                      {' · '}
                    </span>
                    {person.village === null ? (
                      // Nowhere to live on record, as after a corrected death (#21): still listed.
                      <DataQualityTag>ยังไม่บันทึกที่อยู่</DataQualityTag>
                    ) : (
                      <span>
                        {person.village.name} ม.{person.village.villageNumber}
                      </span>
                    )}
                    {/* The list works without the map: no location is marked, never dropped (#17). */}
                    {person.village !== null && person.location === 'none' && (
                      <>
                        {' '}
                        <DataQualityTag>ไม่มีพิกัด</DataQualityTag>
                      </>
                    )}
                  </td>
                  {showsUnit && (
                    <td className="px-4 py-[9px] text-body max-sm:mt-1 max-sm:block max-sm:p-0 max-sm:text-sm">
                      <ResponsibleUnitText unit={person.responsibleUnit} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <Pager
            page={page}
            hasMore={people.data.hasMore}
            turning={people.isPlaceholderData}
            turnTo={setPage}
          />
        </>
      )}
    </section>
  );
}
