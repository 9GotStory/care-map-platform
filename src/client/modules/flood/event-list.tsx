import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Link, useLocation, useParams } from 'react-router';
import { DataQualityTag, NotRecorded } from '@/components/shell/data-quality-tag';
import {
  focusRing,
  linkClass,
  secondaryButtonClass,
  segmentClass,
  segmentedClass,
} from '@/components/shell/form-controls';
import { LOADING } from '@/components/shell/loading-placeholder';
import { RereadButton } from '@/components/shell/page-read-state';
import { pageTitleClass, smallLinkClass } from '@/components/shell/page-style';
import {
  ListPages,
  listBodyClass,
  PeopleTable,
  type ListColumn,
} from '@/components/shell/people-list';
import { SortHeading } from '@/components/shell/sort-heading';
import { RereadPage } from '@/components/shell/reread-page';
import { SavedNotice } from '@/components/shell/saved-notice';
import { sessionQueryOptions } from '@/features/session/queries';
import { failureCode, isRefused } from '@/lib/failure-code';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageTurn } from '@/lib/use-page-turn';
import { addPersonPath, FLOOD_SECTION_PATH } from '@shared/modules/flood';
import type { EvacuationStatusView } from '@shared/schemas/evacuation-status';
import type { EventListSort } from '@shared/schemas/flood-event';
import { EventCounts } from './event-counts';
import {
  filterKey,
  isFiltered,
  sameFilters,
  useEventListAddress,
  type EventListChoice,
  type ListLink,
} from './event-list-address';
import { EventFilters } from './event-filters';
import { EventListRow } from './event-list-row';
import { EventMap } from './event-map';
import { EventOverview } from './event-overview';
import { LIST_COLUMNS, LIST_REFUSAL, ORDER_COLUMN } from './flood-labels';
import {
  addedPersonKey,
  eventListKey,
  eventListQueryOptions,
  totalOf,
  type AddedPerson,
  type EventListPage,
  type ListedPerson,
  type MappedPerson,
  type RecordedStatus,
} from './flood-queries';
import { withStatus } from './recorded-in-list';
import { savedText } from './status-labels';
import { savedStatusClass } from './status-style';
import { UnassignedQueueLink } from './unassigned-queue-link';
import { OverridePanel } from './override-panel';
import { UpdatePanel } from './update-panel';

/** The columns the list can be sorted by, and what each sorts it by. */
const SORTS: Partial<Record<string, EventListSort>> = {
  order: 'order',
  person: 'name',
  status: 'status',
};

/**
 * The list's columns, led by the order pins while it is ordered by priority. Sorting is a
 * desktop job, one way only: each person keeps their order number (story 29; DESIGN.md).
 */
const columnsOf = (
  ordered: boolean,
  sort: EventListSort,
  sortBy: (sort: EventListSort) => void,
): ListColumn[] =>
  Object.entries({ ...(ordered ? { order: ORDER_COLUMN } : {}), ...LIST_COLUMNS }).map(
    ([column, label]) => {
      const by = SORTS[column];
      if (by === undefined) return { label };
      const sorted = by === sort ? 'ascending' : undefined;
      return {
        label,
        sorted,
        heading: <SortHeading label={label} sorted={sorted} onSort={() => sortBy(by)} />,
      };
    },
  );

const countFormat = new Intl.NumberFormat('th-TH');

/** A Flood Event's page (information architecture §6): the list of people to reach. */
export function FloodEventPage() {
  const { eventId = '' } = useParams();
  return <EventList key={eventId} eventId={eventId} />;
}

/** The same list as a unit's home, under the shell's line that already names the event. */
export const EventListHome = ({ eventId }: { eventId: string }) => (
  <EventList key={eventId} eventId={eventId} atHome />
);

/** The List / Map toggle (DESIGN.md, Layout). */
const SHOWING = { list: 'รายการ', map: 'แผนที่' };

/** The last status saved from this list, said beside the stamp it changed. */
interface SavedStatus {
  handle: string;
  fullName: string;
  text: string;
}

/** A unit's own people in the event's area, or everyone there for the district (Spec #2 stories 13–25). */
function EventList({ eventId, atHome = false }: { eventId: string; atHome?: boolean }) {
  useDocumentTitle('เหตุการณ์น้ำท่วม');
  const session = useQuery(sessionQueryOptions);
  // District Health Office Staff see many units' people, so each row says whose they are.
  const showsUnit =
    session.data?.kind === 'signed-in' &&
    session.data.roles.some((role) => role.role === 'district_health_office_staff');
  const { pathname, search } = useLocation();
  const { query: asked, setPage, choose, clear, only, sortBy } = useEventListAddress();
  // A unit has only its own people to list, whatever an address it was given names.
  const query = showsUnit ? asked : { ...asked, unit: undefined, village: undefined };
  const { page } = query;
  const [updating, setUpdating] = useState<ListedPerson>();
  const [overriding, setOverriding] = useState<ListedPerson>();
  // What the last override or withdrawal did: said by name, since the list is read anew for it,
  // and only of the list it was done in: sorted, filtered or turned, that list is gone.
  const [overriddenIn, setOverriddenIn] = useState<{ text: string; address: string }>();
  const address = JSON.stringify(asked);
  if (overriddenIn && overriddenIn.address !== address) setOverriddenIn(undefined);
  const overridden = overriddenIn?.address === address ? overriddenIn.text : undefined;
  const overriddenNotice = useRef<HTMLParagraphElement>(null);
  const [saved, setSaved] = useState<SavedStatus>();
  const open = updating !== undefined;
  const list = useQuery({
    ...eventListQueryOptions(eventId, query),
    // Every reading names people by new handles, so none is made of itself while one is updated.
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
    if (refused) queryClient.removeQueries({ queryKey: eventListKey(eventId), type: 'inactive' });
  }, [refused, queryClient, eventId]);

  // What clears the filters goes away with them, so the keyboard goes on from the list's heading.
  const heading = useRef<HTMLHeadingElement>(null);
  const clearFilters = () => {
    clear();
    heading.current?.focus();
  };
  const listOf = (choice: EventListChoice): ListLink => ({
    to: only(choice),
    onClick: () => {
      // Open already, it may still show whom a status saved since has moved out of it.
      if (sameFilters(choice, query)) void list.refetch();
      heading.current?.focus();
    },
  });
  const { table, turnTo } = usePageTurn(page, list.data?.page, setPage);

  // Whoever is chosen, in the list or on the map: the same person in both (story 61).
  const [chosen, setChosen] = useState<string>();
  // Too narrow for both, the page shows one of the two at a time.
  const [showing, setShowing] = useState<'list' | 'map'>('list');
  const [reveal, setReveal] = useState<{ personKey: string; how: 'scroll' | 'focus' }>();
  const onRevealed = useCallback(() => setReveal(undefined), []);
  const mapPanel = useRef<HTMLElement>(null);
  const selectInList = ({ personKey }: ListedPerson, button: HTMLElement) => {
    if (personKey === chosen) return setChosen(undefined);
    flushSync(() => {
      setChosen(personKey);
      setShowing('map');
    });
    // The list has given way to the map, and the button with it: the keyboard goes on from there.
    if (button.getClientRects().length === 0) mapPanel.current?.focus();
  };
  const selectOnMap = ({ personKey, page: theirs }: MappedPerson) => {
    if (personKey === chosen) return setChosen(undefined);
    setChosen(personKey);
    setReveal({ personKey, how: 'scroll' });
    if (theirs !== page) setPage(theirs);
  };

  const openUpdate = (person: ListedPerson) => {
    setSaved(undefined);
    setOverriddenIn(undefined);
    setUpdating(person);
  };
  const openOverride = (person: ListedPerson) => {
    setSaved(undefined);
    setOverriddenIn(undefined);
    setOverriding(person);
  };
  const onOverridden = (text: string) => {
    setOverriding(undefined);
    setOverriddenIn({ text, address });
    // The order goes by the level in force, so the whole list is read again.
    void queryClient.invalidateQueries({ queryKey: eventListKey(eventId) });
  };
  // The row that opened the panel is read anew: the keyboard goes on from what it did.
  useEffect(() => {
    if (overriddenIn) overriddenNotice.current?.focus();
  }, [overriddenIn]);
  const showStatus = ({ handle }: ListedPerson, current: EvacuationStatusView) => {
    const queryKey = eventListKey(eventId);
    let shown = false;
    queryClient.setQueriesData<EventListPage>({ queryKey }, (read) => {
      if (!read?.people.some((row) => row.handle === handle)) return read;
      shown = true;
      return withStatus(read, handle, current);
    });
    // Kept to something else, or another page, the list was read before this: read it again when asked for.
    void queryClient.invalidateQueries({ queryKey, type: 'inactive', refetchType: 'none' });
    // Read anew since, the list has new handles and no row to change; a read still on its way
    // may hold the status from before this one. Either way it is read once more.
    if (!shown || queryClient.isFetching({ queryKey }) > 0) {
      void queryClient.invalidateQueries({ queryKey });
    }
  };
  const onSaved = (person: ListedPerson, text: string, { current }: RecordedStatus) => {
    showStatus(person, current);
    setSaved({ handle: person.handle, fullName: person.fullName, text });
    setUpdating(undefined);
  };
  const onNewer = (person: ListedPerson, evacuationStatus: EvacuationStatusView) => {
    showStatus(person, evacuationStatus);
    setUpdating({ ...person, evacuationStatus });
  };
  // Whoever closes the panel goes on from its stamp, or from the list if that row was read anew.
  useEffect(() => {
    if (!open) return;
    const list = table.current;
    return () => {
      if (document.activeElement === document.body) list?.focus();
    };
  }, [open, table]);

  const [added] = useState(() => queryClient.getQueryData<AddedPerson>(addedPersonKey(eventId)));
  useEffect(() => {
    // Said once: it is gone when the list is next opened.
    queryClient.removeQueries({ queryKey: addedPersonKey(eventId), exact: true });
  }, [queryClient, eventId]);

  // Once refused, not even the event's name stays.
  const event = refused ? undefined : list.data?.event;
  const code = failureCode(list.error);
  const toFirstPage = (
    <button type="button" className={secondaryButtonClass} onClick={() => turnTo(1)}>
      ไปหน้าแรกของรายชื่อ
    </button>
  );
  return (
    // The shell widens for it, so that the list and its map fit side by side (DESIGN.md, Layout).
    <section data-wide className="space-y-4">
      <div className="space-y-1">
        <h1 className={`${pageTitleClass} break-words`}>
          {atHome ? 'รายชื่อในเหตุการณ์น้ำท่วม' : (event?.name ?? 'เหตุการณ์น้ำท่วม')}
        </h1>
        {!atHome && event && <p className="text-pretty break-words">{event.area}</p>}
      </div>
      {added && !refused && (
        <SavedNotice>
          <strong className="min-w-0 break-words">เพิ่ม {added.fullName} เข้ารายชื่อแล้ว</strong>
          <span className="text-sm">ข้อมูลที่ยังขาดเพิ่มได้จากหน้าบุคคล</span>
          <Link to={`/person#${added.handle}`} className={smallLinkClass}>
            เปิดหน้าบุคคล
          </Link>
        </SavedNotice>
      )}
      <RereadPage
        query={list}
        title="โหลดรายชื่อของเหตุการณ์ไม่สำเร็จ"
        refusals={LIST_REFUSAL}
        outdated={(readAt) => `รายชื่อนี้อ่านเมื่อ ${readAt} อาจมีคนหรือข้อมูลเปลี่ยนไปแล้ว`}
      >
        {(read) => {
          const everyone = totalOf(read.statusCounts);
          // The list before stands in while this one is read: its figures and people are not these.
          const ofThisUnit = read.asked.unit === query.unit;
          const ofThisChoice = sameFilters(read.asked, query) && read.asked.sort === query.sort;
          // Numbered only under criteria: until then the order is not one of urgency (DESIGN.md).
          const ordered = read.priorityCriteria !== null;
          // A level comes from the criteria in force: with none, there is none to give.
          const mayOverride = ordered && read.mayOverridePriority;
          // Read again, the list may no longer have them, nor the map.
          const mapped = read.map.places
            .flatMap(({ people }) => people)
            .find(({ personKey }) => personKey === chosen);
          const selected = mapped?.personKey;
          return (
            <>
              {(everyone > 0 || !ofThisUnit) && (
                <EventCounts
                  read={ofThisUnit ? read : undefined}
                  unassignedList={listOf({ unit: 'unassigned' })}
                />
              )}
              {ofThisUnit && read.unassignedNotListed !== null && read.unassignedNotListed > 0 && (
                <p className="text-pretty tabular-nums">
                  <NotRecorded>
                    อีก {countFormat.format(read.unassignedNotListed)}{' '}
                    คนในพื้นที่ไม่มีหน่วยรับผิดชอบและไม่อยู่ในรายชื่อนี้
                  </NotRecorded>{' '}
                  <UnassignedQueueLink>ดูคิวที่ยังไม่มีหน่วย</UnassignedQueueLink>
                </p>
              )}
              {read.overview?.units.some(({ statusCounts }) => totalOf(statusCounts) > 0) && (
                <EventOverview overview={read.overview} readAt={read.loadedAt} listOf={listOf} />
              )}
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 pt-1">
                <h2
                  ref={heading}
                  tabIndex={-1}
                  className={`w-fit scroll-mt-4 text-title font-bold ${focusRing}`}
                >
                  รายชื่อ
                </h2>
                {read.mayEnrolInEmergency && (
                  <Link
                    to={addPersonPath(eventId)}
                    className={`${secondaryButtonClass} inline-flex items-center justify-center hover:bg-soft max-sm:w-full`}
                  >
                    เพิ่มคนที่พบ
                  </Link>
                )}
              </div>
              {(everyone > 0 || isFiltered(query)) && (
                <EventFilters
                  query={query}
                  overview={read.overview}
                  choose={choose}
                  clear={clearFilters}
                />
              )}
              {query.unit === 'unassigned' && (
                <p>
                  <UnassignedQueueLink>ไปกำหนดหน่วยให้คนเหล่านี้</UnassignedQueueLink>
                </p>
              )}
              {query.device !== undefined && ofThisChoice && read.devicesNotRecorded > 0 && (
                <p className="text-pretty tabular-nums">
                  <NotRecorded>
                    อีก {countFormat.format(read.devicesNotRecorded)} คนยังไม่บันทึกอุปกรณ์ จึงไม่อยู่ในรายชื่อนี้
                  </NotRecorded>
                </p>
              )}
              <AboutList
                read={read}
                shown={ofThisChoice}
                filtered={isFiltered(query)}
                sort={query.sort ?? 'order'}
                byOrder={() => sortBy('order')}
                reading={list.isFetching}
                readAgain={() => void list.refetch()}
              />
              {/* Said beside the stamp it changed, and here only to be heard, while that row is on screen. */}
              <p
                role="status"
                className={
                  saved && !read.people.some(({ handle }) => handle === saved.handle)
                    ? savedStatusClass
                    : 'sr-only'
                }
              >
                {saved && `${saved.fullName} ${saved.text}`}
              </p>
              {overridden && (
                <p
                  ref={overriddenNotice}
                  tabIndex={-1}
                  role="status"
                  className={`${savedStatusClass} w-fit ${focusRing}`}
                >
                  {overridden}
                </p>
              )}
              {!ofThisChoice ? (
                <p>{LOADING}</p>
              ) : read.total === 0 ? (
                <Nobody
                  read={read}
                  filtered={isFiltered(query)}
                  clear={clearFilters}
                  ofDistrict={showsUnit}
                />
              ) : read.people.length === 0 ? (
                <div className="max-w-xl space-y-3 rounded-xl border border-line bg-card p-6">
                  <p className="font-semibold">หน้านี้ไม่มีรายชื่อแล้ว</p>
                  {toFirstPage}
                </div>
              ) : (
                <>
                  <div
                    role="group"
                    aria-label="แสดงเป็น"
                    className={`${segmentedClass} beside:hidden`}
                  >
                    {(['list', 'map'] as const).map((each) => (
                      <button
                        key={each}
                        type="button"
                        aria-pressed={showing === each}
                        onClick={() => setShowing(each)}
                        className={`${segmentClass} aria-pressed:bg-flood`}
                      >
                        {SHOWING[each]}
                      </button>
                    ))}
                  </div>
                  <div className="grid items-start gap-4 beside:grid-cols-[minmax(0,1fr)_288px]">
                    <div className={`space-y-4 ${showing === 'list' ? '' : 'max-beside:hidden'}`}>
                      <PeopleTable
                        ref={table}
                        label="รายชื่อคนในเหตุการณ์"
                        columns={columnsOf(ordered, query.sort ?? 'order', sortBy)}
                      >
                        <tbody className={listBodyClass}>
                          {read.people.map((person) => (
                            <EventListRow
                              key={person.handle}
                              person={person}
                              saved={saved?.handle === person.handle ? saved.text : undefined}
                              showsUnit={showsUnit}
                              ordered={ordered}
                              wayBack={{ path: pathname + search, label: 'รายชื่อในเหตุการณ์น้ำท่วม' }}
                              readAt={read.loadedAt}
                              selected={person.personKey === selected}
                              reveal={
                                person.personKey === reveal?.personKey ? reveal.how : undefined
                              }
                              onUpdate={openUpdate}
                              onSelect={selectInList}
                              onRevealed={onRevealed}
                              onOverride={mayOverride ? openOverride : undefined}
                            />
                          ))}
                        </tbody>
                      </PeopleTable>
                      <ListPages
                        shown={read.people.length}
                        page={read.page}
                        pageSize={read.pageSize}
                        total={read.total}
                        turning={list.isPlaceholderData}
                        turnTo={turnTo}
                      />
                    </div>
                    <div
                      className={`beside:sticky beside:top-4 ${showing === 'map' ? '' : 'max-beside:hidden'}`}
                    >
                      <EventMap
                        // Kept to other people, it opens on them anew.
                        key={filterKey(query)}
                        ref={mapPanel}
                        map={read.map}
                        nameOf={(key) =>
                          read.people.find(({ personKey }) => personKey === key)?.fullName
                        }
                        selected={selected}
                        onSelect={selectOnMap}
                        onShowInList={() => {
                          if (!mapped) return;
                          setShowing('list');
                          setReveal({ personKey: mapped.personKey, how: 'focus' });
                          if (mapped.page !== page) setPage(mapped.page);
                        }}
                      />
                    </div>
                  </div>
                </>
              )}
              {overriding && (
                <OverridePanel
                  eventId={eventId}
                  person={overriding}
                  onSaved={onOverridden}
                  onClose={() => setOverriding(undefined)}
                />
              )}
              {updating && (
                <UpdatePanel
                  event={read.event}
                  locations={read.evacuationLocations}
                  person={updating}
                  onSaved={(update, answer) =>
                    onSaved(updating, savedText(update, answer, Date.parse(read.loadedAt)), answer)
                  }
                  onNewer={(status) => onNewer(updating, status)}
                  onClose={() => setUpdating(undefined)}
                />
              )}
            </>
          );
        }}
      </RereadPage>
      {list.isError && !list.data && !refused && (
        <div className="flex flex-wrap gap-2 empty:hidden">
          {page > 1 && toFirstPage}
          {isFiltered(query) && (
            <button type="button" className={secondaryButtonClass} onClick={clear}>
              ล้างตัวกรอง
            </button>
          )}
        </div>
      )}
      {(code === 'EVENT_CLOSED' || code === 'EVENT_NOT_FOUND') && (
        <Link to={FLOOD_SECTION_PATH} className={`inline-flex min-h-11 items-center ${linkClass}`}>
          ดูเหตุการณ์น้ำท่วมทั้งหมด
        </Link>
      )}
    </section>
  );
}

const BY_PLACE = 'เรียงตามหมู่บ้านและบ้านเลขที่';
const AWAITING_APPROVAL = 'เกณฑ์ยังรออนุมัติ';
const SORTED_BY: Record<Exclude<EventListSort, 'order'>, string> = {
  name: 'เรียงตามชื่อ',
  status: 'เรียงตามสถานะการอพยพ',
};

/**
 * The order the list is in: by priority under criteria, or by another column asked for; while
 * the criteria are not approved, the order numbers are said to be provisional (story 54).
 */
function orderStatement(criteria: EventListPage['priorityCriteria'], sort: EventListSort) {
  if (criteria === null) {
    return sort === 'order'
      ? `${BY_PLACE} ยังไม่ได้เรียงตามความเร่งด่วน เพราะยังไม่มีเกณฑ์`
      : SORTED_BY[sort];
  }
  const provisional = criteria.approval !== 'approved';
  if (sort === 'order') {
    return `เรียงตามความสำคัญ${provisional ? ` (ลำดับชั่วคราว: ${AWAITING_APPROVAL})` : ''}`;
  }
  // Sorted by another column, it is the numbers, not this order, that are provisional.
  return `${SORTED_BY[sort]}${
    provisional ? ` · เลขลำดับยังเป็นลำดับชั่วคราว (${AWAITING_APPROVAL})` : ''
  }`;
}

/** How many it holds, in what order, and how current it is. */
function AboutList({
  read: { total, page, loadedAt, priorityCriteria },
  shown,
  filtered,
  sort,
  byOrder,
  reading,
  readAgain,
}: {
  read: EventListPage;
  /** Whether it is the list asked for, and not the one before standing in for it. */
  shown: boolean;
  filtered: boolean;
  sort: EventListSort;
  /** Back to the list's own order. */
  byOrder: () => void;
  reading: boolean;
  readAgain: () => void;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 space-y-1">
        {shown && total > 0 && (
          <>
            <p className="font-semibold tabular-nums">
              {filtered ? 'ตรงกับตัวกรอง' : 'ทั้งหมด'} {countFormat.format(total)} คน
            </p>
            <p className="text-sm text-pretty text-mute">
              <span>{orderStatement(priorityCriteria, sort)}</span>
              {sort !== 'order' && (
                <>
                  {' '}
                  <button
                    type="button"
                    onClick={byOrder}
                    className={`${linkClass} min-h-11 sm:min-h-0`}
                  >
                    {priorityCriteria === null ? 'เรียงตามหมู่บ้านและบ้านเลขที่' : 'เรียงตามลำดับความสำคัญ'}
                  </button>
                </>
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

/**
 * An empty list, said so that it never reads as "nobody at risk" or "all safe" (Spec #2
 * stories 27 and 28): nobody listed yet, or nobody the filters keep.
 */
function Nobody({
  read: { statusCounts, dwellingsNotAssessed },
  filtered,
  clear,
  ofDistrict,
}: {
  read: EventListPage;
  filtered: boolean;
  clear: () => void;
  /** A unit is told only of its own people, so it is never told that nobody lives there. */
  ofDistrict: boolean;
}) {
  const notAssessed = dwellingsNotAssessed > 0 && (
    <DataQualityTag>บ้านที่ยังไม่ประเมิน {countFormat.format(dwellingsNotAssessed)} หลัง</DataQualityTag>
  );
  if (filtered) {
    return (
      <EmptyList title="ไม่มีคนตรงกับตัวกรองนี้">
        <p className="text-pretty">การไม่มีรายชื่อไม่ได้แปลว่าทุกคนปลอดภัย</p>
        {/* With anybody counted, the counts above say it. */}
        {totalOf(statusCounts) === 0 && notAssessed && (
          <p className="tabular-nums">{notAssessed}</p>
        )}
        <button type="button" className={`${secondaryButtonClass} mt-1.5`} onClick={clear}>
          ล้างตัวกรอง
        </button>
      </EmptyList>
    );
  }
  return (
    <EmptyList title="ยังไม่มีคนในรายชื่อนี้">
      <p className="text-pretty">ไม่ได้แปลว่าไม่มีคนเสี่ยง</p>
      <p className="text-pretty tabular-nums">
        {notAssessed || (
          <>
            <NotRecorded>
              {ofDistrict ? 'ยังไม่มีคนในทะเบียนที่อยู่ในพื้นที่นี้' : 'ไม่พบคนในความดูแลของหน่วยคุณในพื้นที่นี้'}
            </NotRecorded>{' '}
            จึงยังไม่รู้ว่ามีบ้านที่ยังไม่ประเมินกี่หลัง
          </>
        )}
      </p>
    </EmptyList>
  );
}

function EmptyList({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="max-w-xl space-y-1.5 rounded-xl border border-line bg-card p-6"
    >
      <h3 id={id} className="text-title font-bold">
        {title}
      </h3>
      {children}
    </section>
  );
}
