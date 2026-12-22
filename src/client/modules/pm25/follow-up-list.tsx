import type { FollowUpSort } from '@shared/schemas/pm25-follow-up';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { useLocation } from 'react-router';
import { DataQualityTag, NotRecorded } from '@/components/shell/data-quality-tag';
import { NamedFilter } from '@/components/shell/filter-controls';
import {
  focusRing,
  linkClass,
  pm25Cover,
  secondaryButtonClass,
} from '@/components/shell/form-controls';
import { LOADING } from '@/components/shell/loading-placeholder';
import { RereadButton } from '@/components/shell/page-read-state';
import { ListPages, listBodyClass, PeopleTable } from '@/components/shell/people-list';
import { RereadPage } from '@/components/shell/reread-page';
import { SortHeading } from '@/components/shell/sort-heading';
import { ListBesideMap } from '@/features/map/list-beside-map';
import { useMapSelection, type MapSelection } from '@/features/map/use-map-selection';
import { sessionQueryOptions } from '@/features/session/queries';
import { isRefused } from '@/lib/failure-code';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { usePageInAddress } from '@/lib/use-page-in-address';
import { usePageTurn } from '@/lib/use-page-turn';
import {
  FOLLOW_UP_WORD,
  LIST_COLUMNS,
  LIST_REFUSAL,
  NO_UNIT,
  ORDER_TEXT,
} from './follow-up-labels';
import { FollowUpMap } from './follow-up-map';
import { FollowUpPanel } from './follow-up-panel';
import { FollowUpProgress } from './follow-up-progress';
import {
  followUpListKey,
  followUpListQueryOptions,
  totalOf,
  unitKeyOf,
  useFollowUpAddress,
  type FollowedPerson,
  type FollowUpList as ListRead,
} from './follow-up-queries';
import type { RecordedFollowUp } from './follow-up-record-queries';
import { FollowUpRow } from './follow-up-row';
import { withFollowUp } from './followed-in-list';
import { savedText } from './pm25-labels';
import { savedClass } from './pm25-style';

const countFormat = new Intl.NumberFormat('th-TH');

/**
 * An open episode's follow-up list (Spec #3 stories 29–36 and 38): a unit's own people under
 * Individual Monitoring in the area, or everyone there for the district.
 */
export function FollowUpList({
  episodeId,
  confirmedAt,
}: {
  episodeId: string;
  /** When the episode was confirmed: no follow-up in it took effect before. */
  confirmedAt: string;
}) {
  const session = useQuery(sessionQueryOptions);
  // District Health Office Staff see many units' people, so each row says whose they are.
  const ofDistrict =
    session.data?.kind === 'signed-in' &&
    session.data.roles.some((role) => role.role === 'district_health_office_staff');
  const { pathname, search } = useLocation();
  const { query: asked, choose } = useFollowUpAddress();
  // A unit has only its own people to list, whatever an address it was given names.
  const query = ofDistrict ? asked : { ...asked, unit: undefined };
  const [, setPage] = usePageInAddress();
  const [recording, setRecording] = useState<FollowedPerson>();
  const [saved, setSaved] = useState<{ handle: string; fullName: string; text: string }>();
  const open = recording !== undefined;
  const list = useQuery({
    ...followUpListQueryOptions(episodeId, query),
    // Every reading names people by new handles, so none is made while one is being recorded.
    refetchOnWindowFocus: !open,
    refetchOnReconnect: !open,
    // The list before stands in while the next one is read, unless it was refused since.
    placeholderData: (previous, before) =>
      isRefused(before?.state.error, LIST_REFUSAL) ? undefined : previous,
  });
  const refused = isRefused(list.error, LIST_REFUSAL);
  // A refusal is of the whole list, so the pages read before it go too.
  const queryClient = useQueryClient();
  useEffect(() => {
    if (refused) {
      queryClient.removeQueries({ queryKey: followUpListKey(episodeId), type: 'inactive' });
    }
  }, [refused, queryClient, episodeId]);
  // What undoes a choice goes away with it, so the keyboard goes on from the list's heading.
  const heading = useRef<HTMLHeadingElement>(null);
  const undo = (choice: Parameters<typeof choose>[0]) => {
    choose(choice);
    heading.current?.focus();
  };
  const { table, turnTo } = usePageTurn(query.page, list.data?.page, setPage);
  const selection = useMapSelection({
    read: list.data,
    settled: !list.isPlaceholderData,
    page: query.page,
    setPage,
  });
  const openRecord = (person: FollowedPerson) => {
    setSaved(undefined);
    setRecording(person);
  };
  const showFollowUp = (handle: string, followUp: FollowedPerson['followUp']) => {
    const queryKey = followUpListKey(episodeId);
    let shown = false;
    queryClient.setQueriesData<ListRead>({ queryKey }, (read) => {
      if (!read?.people.some((row) => row.handle === handle)) return read;
      shown = true;
      return withFollowUp(read, handle, followUp);
    });
    // Kept to another unit, order or page, the list was read before this: read it again when asked for.
    void queryClient.invalidateQueries({ queryKey, type: 'inactive', refetchType: 'none' });
    // Read anew since, the list has new handles and no row to change; a read still on its way
    // may hold what stood before this. Either way it is read once more.
    if (!shown || queryClient.isFetching({ queryKey }) > 0) {
      void queryClient.invalidateQueries({ queryKey });
    }
  };
  /** `readAt`: when the list was read, which the time beside each stamp is told from. */
  const onSaved = (person: FollowedPerson, answer: RecordedFollowUp, readAt: string) => {
    const { state, last } = answer.followUp;
    showFollowUp(person.handle, answer.followUp);
    // What stands now and since when, which a follow-up entered late may not have changed.
    const standing = `บันทึกแล้ว: ${FOLLOW_UP_WORD[state]}`;
    setSaved({
      handle: person.handle,
      fullName: person.fullName,
      text: last ? savedText(standing, last.recorded.effectiveAt, Date.parse(readAt)) : standing,
    });
    setRecording(undefined);
  };
  // Whoever closes the panel goes on from its stamp, or from the list if that row was read anew.
  useEffect(() => {
    if (!open) return;
    const people = table.current;
    return () => {
      if (document.activeElement === document.body) people?.focus();
    };
  }, [open, table]);

  return (
    <RereadPage
      query={list}
      title="โหลดรายชื่อติดตามไม่สำเร็จ"
      refusals={LIST_REFUSAL}
      outdated={(readAt) => `รายชื่อนี้อ่านเมื่อ ${readAt} อาจมีคนหรือข้อมูลเปลี่ยนไปแล้ว`}
    >
      {(read) => {
        const listed = read.total + read.withoutResidence;
        const nobodyInArea = read.progress.every(({ inArea }) => totalOf(inArea) === 0);
        return (
          <>
            {read.guidance && <Guidance guidance={read.guidance} />}
            {read.progress.length > 0 && (
              <FollowUpProgress progress={read.progress} byUnit={ofDistrict} />
            )}
            <ListSection
              headingRef={heading}
              about={
                <AboutList
                  read={read}
                  sort={query.sort}
                  byPlace={() => undo({ sort: '' })}
                  reading={list.isFetching}
                  readAgain={() => void list.refetch()}
                />
              }
              filter={
                ofDistrict &&
                (read.progress.length > 1 || query.unit !== undefined) && (
                  <UnitFilter
                    progress={read.progress}
                    unit={query.unit}
                    choose={(unit) => choose({ unit })}
                  />
                )
              }
            >
              {nobodyInArea && (
                <NobodyMonitored
                  ofDistrict={ofDistrict}
                  someUnplaced={read.progress.some(({ withoutResidence }) => withoutResidence > 0)}
                />
              )}
              {listed === 0 ? (
                // The list of one unit, standing in for the next one, says nothing of that.
                list.isPlaceholderData ? (
                  <p>{LOADING}</p>
                ) : read.progress.length > 0 ? (
                  <Notice title="ไม่มีคนของหน่วยที่เลือกในรายชื่อนี้">
                    <button
                      type="button"
                      className={secondaryButtonClass}
                      onClick={() => undo({ unit: '' })}
                    >
                      ดูทุกหน่วย
                    </button>
                  </Notice>
                ) : null
              ) : (
                <BesideMap
                  // Nobody recorded as living in the area, there is nothing to put on a map.
                  map={
                    read.total > 0 && (
                      <FollowUpMap key={query.unit} read={read} selection={selection} />
                    )
                  }
                  selection={selection}
                >
                  {read.people.length === 0 ? (
                    <Notice title="หน้านี้ไม่มีรายชื่อแล้ว">
                      <button
                        type="button"
                        className={secondaryButtonClass}
                        onClick={() => turnTo(1)}
                      >
                        ไปหน้าแรกของรายชื่อ
                      </button>
                    </Notice>
                  ) : (
                    <>
                      <PeopleTable
                        ref={table}
                        label="รายชื่อคนที่ติดตาม"
                        columns={columnsOf(query.sort, (sort) => choose({ sort }))}
                      >
                        <PeopleByPlace read={read}>
                          {(person) => (
                            <FollowUpRow
                              key={person.handle}
                              person={person}
                              showsUnit={ofDistrict}
                              wayBack={{ path: pathname + search, label: 'รายชื่อติดตามฝุ่น PM2.5' }}
                              readAt={read.loadedAt}
                              onRecord={openRecord}
                              selected={person.personKey === selection.selected?.personKey}
                              reveal={selection.revealOf(person)}
                              onSelect={selection.selectInList}
                              onRevealed={selection.onRevealed}
                              saved={saved?.handle === person.handle ? saved.text : undefined}
                            />
                          )}
                        </PeopleByPlace>
                      </PeopleTable>
                      <ListPages
                        shown={read.people.length}
                        page={read.page}
                        pageSize={read.pageSize}
                        total={listed}
                        turning={list.isPlaceholderData}
                        turnTo={turnTo}
                      />
                    </>
                  )}
                </BesideMap>
              )}
              {/* Said beside the stamp it changed, and here only to be heard, while that row is on screen. */}
              <p
                role="status"
                className={
                  saved && !read.people.some(({ handle }) => handle === saved.handle)
                    ? `${savedClass} w-fit`
                    : 'sr-only'
                }
              >
                {saved && `${saved.fullName} ${saved.text}`}
              </p>
              {recording && (
                <FollowUpPanel
                  episodeId={episodeId}
                  confirmedAt={confirmedAt}
                  person={recording}
                  onSaved={(answer) => onSaved(recording, answer, read.loadedAt)}
                  onClose={() => setRecording(undefined)}
                />
              )}
            </ListSection>
          </>
        );
      }}
    </RereadPage>
  );
}

/** What the health officer advises, as it was written: never a due date or a warning (story 36). */
function Guidance({ guidance }: { guidance: NonNullable<ListRead['guidance']> }) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="max-w-3xl space-y-1 rounded-xl border border-line bg-card p-4"
    >
      <h2 id={id} className="text-title font-bold">
        คำแนะนำการติดตาม
      </h2>
      <p className="text-pretty break-words whitespace-pre-line">{guidance.text}</p>
      {guidance.synthetic && <p className="text-sm text-mute">(คำแนะนำสมมติ ใช้กับข้อมูลจำลองเท่านั้น)</p>}
    </section>
  );
}

/** The list, with its map beside it if it has one. */
const BesideMap = ({
  map,
  selection,
  children,
}: {
  map: ReactNode;
  selection: MapSelection;
  children: ReactNode;
}) =>
  map ? (
    <ListBesideMap cover={pm25Cover} selection={selection} map={map}>
      {children}
    </ListBesideMap>
  ) : (
    children
  );

function ListSection({
  headingRef,
  about,
  filter,
  children,
}: {
  headingRef: Ref<HTMLHeadingElement>;
  about: ReactNode;
  filter: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-3 pt-2">
      <h2
        ref={headingRef}
        id={id}
        tabIndex={-1}
        className={`w-fit text-title font-bold ${focusRing}`}
      >
        รายชื่อติดตามรายบุคคล
      </h2>
      {filter}
      {about}
      {children}
    </section>
  );
}

/** Whose people to list: the units that have any in reach, and those nobody is responsible for. */
function UnitFilter({
  progress,
  unit,
  choose,
}: {
  progress: ListRead['progress'];
  unit: string | undefined;
  choose: (unit: string) => void;
}) {
  return (
    <NamedFilter
      label="หน่วย"
      value={unit}
      onChange={choose}
      all="ทุกหน่วย"
      named={progress.map(({ unit: of }) => ({
        key: unitKeyOf(of),
        name: of.kind === 'unit' ? of.name : NO_UNIT,
      }))}
      gone="หน่วยที่เลือกไว้"
    />
  );
}

/** How many it holds, in what order, and how current it is. */
function AboutList({
  read: { total, withoutResidence, page, loadedAt },
  sort,
  byPlace,
  reading,
  readAgain,
}: {
  read: ListRead;
  sort: FollowUpSort;
  byPlace: () => void;
  reading: boolean;
  readAgain: () => void;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 space-y-1">
        {total + withoutResidence > 0 && (
          <>
            <p className="flex flex-wrap gap-x-3 font-semibold tabular-nums">
              <span>{countFormat.format(total)} คนในพื้นที่</span>
              {withoutResidence > 0 && (
                <NotRecorded>ไม่ได้บันทึกที่อยู่หลัก {countFormat.format(withoutResidence)} คน</NotRecorded>
              )}
            </p>
            <p className="text-sm text-pretty text-mute">
              {ORDER_TEXT[sort]}{' '}
              {sort !== 'place' && (
                <button
                  type="button"
                  onClick={byPlace}
                  className={`${linkClass} min-h-11 sm:min-h-0`}
                >
                  เรียงตามที่อยู่
                </button>
              )}
            </p>
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 max-sm:w-full max-sm:justify-between">
        <p className="text-sm text-mute tabular-nums">ข้อมูลเมื่อ {thaiDateTimeOfInstant(loadedAt)}</p>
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

const SORTED = { longest_ago: 'ascending', latest: 'descending' } as const;

/** The columns, of which the last follow-up sorts the list: a desktop job (DESIGN.md). */
const columnsOf = (sort: FollowUpSort, sortBy: (sort: FollowUpSort) => void) =>
  Object.entries(LIST_COLUMNS).map(([column, label]) => {
    if (column !== 'last') return { label };
    const sorted = sort === 'place' ? undefined : SORTED[sort];
    const onSort = () => sortBy(sort === 'longest_ago' ? 'latest' : 'longest_ago');
    return {
      label,
      sorted,
      heading: <SortHeading label={label} sorted={sorted} onSort={onSort} />,
    };
  });

/** Those in the area, then a group of those who may be, since where they live is not recorded (story 38). */
function PeopleByPlace({
  read: { people, withoutResidence },
  children,
}: {
  read: ListRead;
  children: (person: FollowedPerson) => ReactNode;
}) {
  const inArea = people.filter(({ residence }) => residence !== null);
  const unplaced = people.filter(({ residence }) => residence === null);
  return (
    <>
      {inArea.length > 0 && <tbody className={listBodyClass}>{inArea.map(children)}</tbody>}
      {unplaced.length > 0 && (
        <tbody className={listBodyClass}>
          <tr className="border-line max-lg:block lg:border-t">
            <th
              scope="rowgroup"
              colSpan={Object.keys(LIST_COLUMNS).length}
              className="bg-dq-tint px-4 py-2.5 text-left font-normal max-lg:mt-4 max-lg:block max-lg:rounded-xl max-lg:px-3.5"
            >
              <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <DataQualityTag>
                  ไม่ได้บันทึกที่อยู่หลัก {countFormat.format(withoutResidence)} คน
                </DataQualityTag>{' '}
                <span className="text-sm text-pretty">
                  อาจอยู่ในพื้นที่นี้ จึงแสดงไว้ แต่ไม่นับรวมในยอดของพื้นที่
                </span>
              </span>
            </th>
          </tr>
          {unplaced.map(children)}
        </tbody>
      )}
    </>
  );
}

/**
 * An area with nobody to follow up, said so that it never reads as "nobody at risk": the
 * wider public there is cared for by Area-based Protection (Spec #3). Those who may live
 * there unrecorded are listed below it.
 */
function NobodyMonitored({
  ofDistrict,
  someUnplaced,
}: {
  ofDistrict: boolean;
  someUnplaced: boolean;
}) {
  const title = ofDistrict
    ? 'ไม่มีคนที่อยู่ในการติดตามรายบุคคลในพื้นที่นี้'
    : 'หน่วยของคุณไม่มีคนที่อยู่ในการติดตามรายบุคคลในพื้นที่นี้';
  return (
    <Notice title={someUnplaced ? 'ยังไม่พบคนที่บันทึกว่าอยู่ในพื้นที่นี้และอยู่ในการติดตามรายบุคคล' : title}>
      <p className="text-pretty">มาตรการป้องกันระดับพื้นที่ยังใช้อยู่</p>
    </Notice>
  );
}

const Notice = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="max-w-xl space-y-3 rounded-xl border border-line bg-card p-6">
    <p className="font-semibold text-pretty">{title}</p>
    {children}
  </div>
);
