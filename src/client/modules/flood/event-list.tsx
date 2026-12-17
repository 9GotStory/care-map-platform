import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { DataQualityTag, NotRecorded } from '@/components/shell/data-quality-tag';
import { focusRing, linkClass, secondaryButtonClass } from '@/components/shell/form-controls';
import { LOADING } from '@/components/shell/loading-placeholder';
import { RereadButton } from '@/components/shell/page-read-state';
import { pageTitleClass } from '@/components/shell/page-style';
import { ListPages, listBodyClass, PeopleTable } from '@/components/shell/people-list';
import { RereadPage } from '@/components/shell/reread-page';
import { sessionQueryOptions } from '@/features/session/queries';
import { failureCode, isRefused } from '@/lib/failure-code';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageInAddress } from '@/lib/use-page-in-address';
import { usePageTurn } from '@/lib/use-page-turn';
import { FLOOD_SECTION_PATH } from '@shared/modules/flood';
import { UNASSIGNED_QUEUE_PATH } from '@shared/modules/registry';
import type { EvacuationStatusView } from '@shared/schemas/evacuation-status';
import { EventCounts } from './event-counts';
import { EventFilters } from './event-filters';
import { EventListRow } from './event-list-row';
import { EventOverview } from './event-overview';
import { LIST_COLUMNS, LIST_REFUSAL } from './flood-labels';
import {
  eventListKey,
  eventListQueryOptions,
  isFiltered,
  totalOf,
  useEventListAddress,
  type EventListPage,
  type ListedPerson,
  type RecordedStatus,
} from './flood-queries';
import { withStatus } from './recorded-in-list';
import { savedText } from './status-labels';
import { savedStatusClass } from './status-style';
import { UpdatePanel } from './update-panel';

const COLUMNS = Object.values(LIST_COLUMNS).map((label) => ({ label }));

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
  const { query: asked, choose, only, clear } = useEventListAddress();
  // A unit has only its own people to list, whatever an address it was given names.
  const query = showsUnit ? asked : { ...asked, unit: undefined, village: undefined };
  const { page } = query;
  const [, setPage] = usePageInAddress();
  const [updating, setUpdating] = useState<ListedPerson>();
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
  const link = { to: only, onOpen: () => heading.current?.focus() };
  const { table, turnTo } = usePageTurn(page, list.data?.page, setPage);

  const openUpdate = (person: ListedPerson) => {
    setSaved(undefined);
    setUpdating(person);
  };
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

  // Once refused, not even the event's name stays.
  const event = refused ? undefined : list.data?.event;
  const code = failureCode(list.error);
  const toFirstPage = (
    <button type="button" className={secondaryButtonClass} onClick={() => turnTo(1)}>
      ไปหน้าแรกของรายชื่อ
    </button>
  );
  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h1 className={`${pageTitleClass} break-words`}>
          {atHome ? 'รายชื่อในเหตุการณ์น้ำท่วม' : (event?.name ?? 'เหตุการณ์น้ำท่วม')}
        </h1>
        {!atHome && event && <p className="text-pretty break-words">{event.area}</p>}
      </div>
      <RereadPage
        query={list}
        title="โหลดรายชื่อของเหตุการณ์ไม่สำเร็จ"
        refusals={LIST_REFUSAL}
        outdated={(readAt) => `รายชื่อนี้อ่านเมื่อ ${readAt} อาจมีคนหรือข้อมูลเปลี่ยนไปแล้ว`}
      >
        {(read) => {
          const everyone = totalOf(read.statusCounts);
          return (
            <>
              {everyone > 0 && <EventCounts read={read} link={link} />}
              {read.unassignedNotListed !== null && read.unassignedNotListed > 0 && (
                <p className="text-pretty tabular-nums">
                  <NotRecorded>
                    อีก {countFormat.format(read.unassignedNotListed)}{' '}
                    คนในพื้นที่ไม่มีหน่วยรับผิดชอบและไม่อยู่ในรายชื่อนี้
                  </NotRecorded>{' '}
                  <Link
                    to={UNASSIGNED_QUEUE_PATH}
                    className={`inline-flex min-h-11 items-center sm:min-h-0 ${linkClass}`}
                  >
                    ดูคิวที่ยังไม่มีหน่วย
                  </Link>
                </p>
              )}
              {read.overview?.units.some(({ statusCounts }) => totalOf(statusCounts) > 0) && (
                <EventOverview overview={read.overview} readAt={read.loadedAt} link={link} />
              )}
              <h2
                ref={heading}
                tabIndex={-1}
                className={`w-fit scroll-mt-4 pt-1 text-title font-bold ${focusRing}`}
              >
                รายชื่อ
              </h2>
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
                  <Link
                    to={UNASSIGNED_QUEUE_PATH}
                    className={`inline-flex min-h-11 items-center sm:min-h-0 ${linkClass}`}
                  >
                    ไปกำหนดหน่วยให้คนเหล่านี้
                  </Link>
                </p>
              )}
              {query.device !== undefined &&
                !list.isPlaceholderData &&
                read.devicesNotRecorded > 0 && (
                  <p>
                    <NotRecorded>
                      อีก {countFormat.format(read.devicesNotRecorded)} คนยังไม่บันทึกอุปกรณ์
                      จึงไม่อยู่ในรายชื่อนี้
                    </NotRecorded>
                  </p>
                )}
              <AboutList
                read={read}
                filtered={isFiltered(query)}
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
              {read.total === 0 && list.isPlaceholderData ? (
                // The list before, standing in for this one, says nothing of who is on it.
                <p>{LOADING}</p>
              ) : read.total === 0 && isFiltered(query) && (everyone > 0 || query.unit) ? (
                <NobodyMatches clear={clearFilters} />
              ) : read.total === 0 ? (
                <NobodyListed
                  dwellingsNotAssessed={read.dwellingsNotAssessed}
                  ofDistrict={showsUnit}
                />
              ) : read.people.length === 0 ? (
                <div className="max-w-xl space-y-3 rounded-xl border border-line bg-card p-6">
                  <p className="font-semibold">หน้านี้ไม่มีรายชื่อแล้ว</p>
                  {toFirstPage}
                </div>
              ) : (
                <>
                  <PeopleTable ref={table} label="รายชื่อคนในเหตุการณ์" columns={COLUMNS}>
                    <tbody className={listBodyClass}>
                      {read.people.map((person) => (
                        <EventListRow
                          key={person.handle}
                          person={person}
                          saved={saved?.handle === person.handle ? saved.text : undefined}
                          showsUnit={showsUnit}
                          wayBack={{ path: pathname + search, label: 'รายชื่อในเหตุการณ์น้ำท่วม' }}
                          readAt={read.loadedAt}
                          onUpdate={openUpdate}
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
                </>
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
      {list.isError && !list.data && !refused && page > 1 && toFirstPage}
      {(code === 'EVENT_CLOSED' || code === 'EVENT_NOT_FOUND') && (
        <Link to={FLOOD_SECTION_PATH} className={`inline-flex min-h-11 items-center ${linkClass}`}>
          ดูเหตุการณ์น้ำท่วมทั้งหมด
        </Link>
      )}
    </section>
  );
}

/** How many it holds, in what order, and how current it is. */
function AboutList({
  read: { total, page, loadedAt },
  filtered,
  reading,
  readAgain,
}: {
  read: EventListPage;
  filtered: boolean;
  reading: boolean;
  readAgain: () => void;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 space-y-1">
        {total > 0 && (
          <>
            <p className="font-semibold tabular-nums">
              {filtered ? 'ตรงกับตัวกรอง' : 'ทั้งหมด'} {countFormat.format(total)} คน
            </p>
            <p className="text-sm text-pretty text-mute">
              เรียงตามหมู่บ้านและบ้านเลขที่ ยังไม่ได้เรียงตามความเร่งด่วน เพราะยังไม่มีเกณฑ์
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

/** A filter that keeps the list to nobody never reads as "all safe" (Spec #2 story 27). */
function NobodyMatches({ clear }: { clear: () => void }) {
  return (
    <EmptyList title="ไม่มีคนตรงกับตัวกรองนี้">
      <p className="text-pretty">การไม่มีรายชื่อไม่ได้แปลว่าทุกคนปลอดภัย</p>
      <button type="button" className={`${secondaryButtonClass} mt-1.5`} onClick={clear}>
        ล้างตัวกรอง
      </button>
    </EmptyList>
  );
}

/** An empty list, said so that it never reads as "nobody at risk" (Spec #2 story 28). */
function NobodyListed({
  dwellingsNotAssessed,
  ofDistrict,
}: {
  dwellingsNotAssessed: number;
  /** A unit is told only of its own people, so it is never told that nobody lives there. */
  ofDistrict: boolean;
}) {
  return (
    <EmptyList title="ยังไม่มีคนในรายชื่อนี้">
      <p className="text-pretty">ไม่ได้แปลว่าไม่มีคนเสี่ยง</p>
      <p className="text-pretty tabular-nums">
        {dwellingsNotAssessed > 0 ? (
          <DataQualityTag>
            บ้านที่ยังไม่ประเมิน {countFormat.format(dwellingsNotAssessed)} หลัง
          </DataQualityTag>
        ) : (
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
