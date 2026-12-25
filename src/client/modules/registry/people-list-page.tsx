import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import {
  focusRing,
  linkClass,
  registryPrimaryButtonClass,
  secondaryButtonClass,
} from '@/components/shell/form-controls';
import { LOADING } from '@/components/shell/loading-placeholder';
import { RereadButton } from '@/components/shell/page-read-state';
import { pageTitleClass, smallLinkClass } from '@/components/shell/page-style';
import { ListPages, listBodyClass, PeopleTable } from '@/components/shell/people-list';
import { RereadPage } from '@/components/shell/reread-page';
import { SavedNotice } from '@/components/shell/saved-notice';
import { SortHeading } from '@/components/shell/sort-heading';
import { sessionQueryOptions } from '@/features/session/queries';
import { isRefused } from '@/lib/failure-code';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageRead } from '@/lib/use-page-read';
import { usePageTurn } from '@/lib/use-page-turn';
import { PEOPLE_SORTS, type PeopleListQuery, type PeopleSort } from '@shared/schemas/person';
import { PeopleFigures } from './people-figures';
import { PeopleFilters } from './people-filters';
import {
  BACK_TO_PEOPLE,
  PEOPLE_COLUMNS,
  PEOPLE_LIST_REFUSAL,
  PEOPLE_ORDER_TEXT,
} from './people-labels';
import { isFiltered, sameFilters, usePeopleListAddress } from './people-list-address';
import { PeopleListRow } from './people-list-row';
import { usePeopleListWords } from './people-list-words';
import { useNameSearch } from './people-name-search';
import { PEOPLE_KEY, peopleListQueryOptions, type PeoplePage } from './people-queries';
import { PeopleLeftOut } from './people-left-out';
import { UNIT_TRANSFERS_PATH, UNIT_TRANSFERS_TITLE } from './review-address';
import { savedIn, type Saved } from './saved-state';

const countFormat = new Intl.NumberFormat('th-TH');

/**
 * The people a unit is responsible for, or everyone for the district (#12, #19; information
 * architecture §4): the daily working list. A table on a desktop, the same rows as cards on a
 * phone; a row opens the person page and never expands in place.
 */
export function PeopleListPage() {
  const { title } = usePeopleListWords();
  useDocumentTitle(title);
  const closed = useClosedHere();
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className={pageTitleClass}>{title}</h1>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 max-sm:w-full">
          <UnitTransfersLink />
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
      </div>
      {closed && (
        <SavedNotice>
          <strong>{closed}</strong>
          <span className="text-sm">รายชื่อนี้ไม่แสดงคนดังกล่าวอีก ถ้าบันทึกผิด ให้ติดต่อ สสอ.</span>
        </SavedNotice>
      )}
      <PeopleList />
    </section>
  );
}

/** What became of the Transfers the unit asked for: only a unit asks for one (#59). */
function UnitTransfersLink() {
  const { data: session } = useQuery(sessionQueryOptions);
  const ofUnit =
    session?.kind === 'signed-in' &&
    session.roles.some(({ role }) => role === 'service_unit_staff');
  if (!ofUnit) return null;
  return (
    <Link to={UNIT_TRANSFERS_PATH} className={smallLinkClass}>
      {UNIT_TRANSFERS_TITLE}
    </Link>
  );
}

/** What closes the person page to the unit that saved it, as their list says it (#21, #22). */
const CLOSES_THE_PAGE: Partial<Record<Saved['kind'], string>> = {
  deathConfirmed: 'ยืนยันการเสียชีวิตแล้ว',
  careEnded: 'สิ้นสุดหน่วยที่รับผิดชอบแล้ว',
};

/** Said once, to whoever can no longer open the Person: a reload never repeats it. */
function useClosedHere(): string | undefined {
  const location = useLocation();
  const navigate = useNavigate();
  const [closed] = useState(() => {
    const saved = savedIn(location.state);
    return saved ? CLOSES_THE_PAGE[saved.kind] : undefined;
  });
  useEffect(() => {
    if (closed) void navigate({ search: location.search }, { replace: true, state: null });
  }, [closed, navigate, location.search]);
  return closed;
}

function PeopleList() {
  const session = useQuery(sessionQueryOptions);
  // District Health Office Staff see many units' people, so each row says whose they are (ADR-0007).
  const ofDistrict =
    session.data?.kind === 'signed-in' &&
    session.data.roles.some((role) => role.role === 'district_health_office_staff');
  const words = usePeopleListWords();
  const { pathname, search } = useLocation();
  const { query: asked, setPage, choose, clear, sortBy } = usePeopleListAddress();
  // A unit has only its own people to list, whatever an address it was given names.
  const ofAddress = ofDistrict ? asked : { ...asked, unit: undefined };
  const looking = useNameSearch();
  const { name } = looking;
  const query = name === undefined ? ofAddress : { ...ofAddress, page: looking.page };
  const list = useQuery({
    ...peopleListQueryOptions(query, name),
    // The list before stands in while the next one is read, unless it was refused since.
    placeholderData: (previous, before) =>
      isRefused(before?.state.error, PEOPLE_LIST_REFUSAL) ? undefined : previous,
  });
  const refused = isRefused(list.error, PEOPLE_LIST_REFUSAL);
  // A refusal is of the whole list, so the pages read before it go too.
  const queryClient = useQueryClient();
  useEffect(() => {
    if (refused) queryClient.removeQueries({ queryKey: PEOPLE_KEY, type: 'inactive' });
  }, [refused, queryClient]);
  const { table, turnTo } = usePageTurn(
    query.page,
    list.data?.page,
    name === undefined ? setPage : looking.turnTo,
  );

  // What undoes a choice goes away with it, so the keyboard goes on from the list's heading.
  const heading = useRef<HTMLHeadingElement>(null);
  const lookFor = (wanted: string) => {
    if (wanted.trim() === (name ?? '')) return;
    looking.keepTo(wanted);
    // Another list begins at its first page.
    choose({});
  };
  const clearAll = () => {
    looking.type('');
    looking.keepTo('');
    clear();
    heading.current?.focus();
  };
  const byName = () => {
    sortBy('name');
    heading.current?.focus();
  };
  const narrowed = isFiltered(query) || name !== undefined;
  const toFirstPage = (
    <button type="button" className={secondaryButtonClass} onClick={() => turnTo(1)}>
      ไปหน้าแรกของรายชื่อ
    </button>
  );
  const clearButton = (
    <button type="button" className={secondaryButtonClass} onClick={clearAll}>
      ล้างตัวกรอง
    </button>
  );

  // The list before stands in while another is read: its figures and people are not these.
  const { status } = usePageRead(list);
  const shown =
    status === 'ready' &&
    list.data &&
    sameFilters(list.data.asked, query) &&
    list.data.name === name
      ? list.data
      : undefined;
  const nobodyYet = shown?.total === 0 && !narrowed;
  // Nobody can be due before an interval is set (#23): nought would read as a fact.
  const noInterval = query.review !== undefined && !shown?.reviewScheduled;

  return (
    <>
      {!refused && !nobodyYet && (
        <>
          {status !== 'failed' && !noInterval && <PeopleFigures counts={shown?.counts} />}
          <h2
            ref={heading}
            tabIndex={-1}
            className={`w-fit scroll-mt-4 pt-1 text-title font-bold ${focusRing}`}
          >
            รายชื่อ
          </h2>
          {/* Outside what is read, so that they stay to be changed when it cannot be. */}
          <PeopleFilters
            query={query}
            looked={{ ...looking, lookFor }}
            ofDistrict={ofDistrict}
            choose={choose}
            clear={clearAll}
          />
        </>
      )}
      <RereadPage
        query={list}
        title="โหลดรายชื่อไม่สำเร็จ"
        refusals={PEOPLE_LIST_REFUSAL}
        outdated={(readAt) => `รายชื่อนี้อ่านเมื่อ ${readAt} อาจมีคนหรือข้อมูลเปลี่ยนไปแล้ว`}
      >
        {(read) =>
          nobodyYet ? (
            <NobodyYet title={words.nobodyYet} />
          ) : (
            <>
              {shown && <PeopleLeftOut leftOut={shown.leftOut} />}
              <AboutList
                read={read}
                shown={shown !== undefined}
                byName={byName}
                reading={list.isFetching}
                readAgain={() => void list.refetch()}
              />
              {!shown ? (
                <p>{LOADING}</p>
              ) : noInterval ? (
                <Notice title="ยังไม่กำหนดรอบทบทวน จึงยังไม่มีใครถึงกำหนด">{clearButton}</Notice>
              ) : read.total === 0 ? (
                <Notice
                  title={
                    name === undefined ? 'ไม่มีคนตรงกับตัวกรองนี้' : `ไม่พบชื่อใกล้เคียง “${name}” ในรายชื่อนี้`
                  }
                >
                  {clearButton}
                </Notice>
              ) : read.people.length === 0 ? (
                <Notice title="หน้านี้ไม่มีรายชื่อแล้ว">{toFirstPage}</Notice>
              ) : (
                <>
                  <PeopleTable
                    ref={table}
                    label={words.rows}
                    columns={columnsOf(read.asked, ofDistrict, sortBy)}
                  >
                    <tbody className={listBodyClass}>
                      {read.people.map((person) => (
                        <PeopleListRow
                          key={person.handle}
                          person={person}
                          showsUnit={ofDistrict}
                          wayBack={{ path: pathname + search, label: BACK_TO_PEOPLE }}
                        />
                      ))}
                    </tbody>
                  </PeopleTable>
                  {read.people.some(
                    ({ dependencyLevel: level }) => level.state === 'assessed' && level.provisional,
                  ) && (
                    <p className="text-sm text-pretty text-mute">
                      ระดับพึ่งพิงมาจากเกณฑ์ชั่วคราวที่ยังไม่ได้รับรอง
                    </p>
                  )}
                  <ListPages
                    shown={read.people.length}
                    page={read.page}
                    pageSize={read.pageSize}
                    total={read.total}
                    turning={list.isPlaceholderData}
                    turnTo={turnTo}
                  />
                </>
              )}
            </>
          )
        }
      </RereadPage>
      {status === 'failed' && !refused && query.page > 1 && toFirstPage}
    </>
  );
}

const SORTED = { asc: 'ascending', desc: 'descending' } as const;

const isSort = (column: string): column is PeopleSort =>
  (PEOPLE_SORTS as readonly string[]).includes(column);

const columnsOf = (
  { sort, order }: PeopleListQuery,
  ofDistrict: boolean,
  sortBy: (sort: PeopleSort) => void,
) =>
  Object.entries(PEOPLE_COLUMNS)
    .filter(([column]) => ofDistrict || column !== 'unit')
    .map(([column, label]) => {
      if (!isSort(column)) return { label };
      const sorted = column === sort ? SORTED[order] : undefined;
      const heading = <SortHeading label={label} sorted={sorted} onSort={() => sortBy(column)} />;
      return { label, sorted, heading };
    });

/** How many it holds, in what order, and how current it is: of the rows shown, not those asked for. */
function AboutList({
  read: { asked, name, total, page, readAt },
  shown,
  byName,
  reading,
  readAgain,
}: {
  read: PeoplePage;
  /** Whether it holds the people asked for, and not those before standing in for them. */
  shown: boolean;
  byName: () => void;
  reading: boolean;
  readAgain: () => void;
}) {
  const matching =
    name !== undefined ? `ชื่อใกล้เคียง “${name}”` : isFiltered(asked) ? 'ตรงกับตัวกรอง' : 'ทั้งหมด';
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 space-y-1">
        {shown && total > 0 && (
          <>
            <p className="font-semibold break-words tabular-nums">
              {matching} {countFormat.format(total)} คน
            </p>
            <p className="text-sm text-pretty text-mute">
              {PEOPLE_ORDER_TEXT[asked.sort][asked.order]}
            </p>
            {(asked.sort !== 'name' || asked.order !== 'asc') && (
              <button
                type="button"
                onClick={byName}
                className={`${linkClass} min-h-11 text-sm sm:min-h-0`}
              >
                เรียงตามชื่อ
              </button>
            )}
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 max-sm:w-full max-sm:justify-between">
        <p className="text-sm text-mute tabular-nums">ข้อมูลเมื่อ {thaiDateTimeOfInstant(readAt)}</p>
        {/* Changes on every read, so reading again within a minute is heard too. */}
        <p role="status" className="sr-only">
          {reading ? 'กำลังโหลดรายชื่อ' : `โหลดรายชื่อหน้า ${page} แล้ว`}
        </p>
        <RereadButton reading={reading} readAgain={readAgain}>
          โหลดใหม่
        </RereadButton>
      </div>
    </div>
  );
}

const NobodyYet = ({ title }: { title: string }) => (
  <div className="max-w-xl rounded-xl border border-line bg-card p-6">
    <p className="font-semibold">{title}</p>
    <p className="mt-1 text-sm text-mute">คนที่หน่วยลงทะเบียนจะปรากฏที่นี่ เรียงตามชื่อ</p>
  </div>
);

const Notice = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="max-w-xl space-y-3 rounded-xl border border-line bg-card p-6">
    <p className="font-semibold text-pretty break-words">{title}</p>
    {children}
  </div>
);
