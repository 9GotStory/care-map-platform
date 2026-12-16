import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type Ref } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { DataQualityTag, NotRecorded } from '@/components/shell/data-quality-tag';
import { focusRing, linkClass, secondaryButtonClass } from '@/components/shell/form-controls';
import { RereadButton } from '@/components/shell/page-read-state';
import { Pager } from '@/components/shell/pager';
import { pageTitleClass } from '@/components/shell/page-style';
import { RereadPage } from '@/components/shell/reread-page';
import { sessionQueryOptions } from '@/features/session/queries';
import { failureCode, isRefused } from '@/lib/failure-code';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageInAddress } from '@/lib/use-page-in-address';
import { FLOOD_SECTION_PATH } from '@shared/modules/flood';
import type { EvacuationStatusView } from '@shared/schemas/evacuation-status';
import { EventListRow, type RowContext } from './event-list-row';
import { LIST_COLUMNS, LIST_REFUSAL } from './flood-labels';
import {
  eventListKey,
  eventListQueryOptions,
  type EventListPage,
  type ListedPerson,
  type RecordedStatus,
} from './flood-queries';
import { savedText } from './status-labels';
import { savedStatusClass } from './status-style';
import { UpdatePanel } from './update-panel';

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
  const [page, setPage] = usePageInAddress();
  const [updating, setUpdating] = useState<ListedPerson>();
  const [saved, setSaved] = useState<SavedStatus>();
  const open = updating !== undefined;
  const list = useQuery({
    ...eventListQueryOptions(eventId, page),
    // Every reading names people by new handles, so none is made of itself while one is updated.
    refetchOnWindowFocus: !open,
    refetchOnReconnect: !open,
    // The page before stands in while the next one is read, unless it was refused since.
    placeholderData: (previous, query) =>
      isRefused(query?.state.error, LIST_REFUSAL) ? undefined : previous,
  });
  const refused = isRefused(list.error, LIST_REFUSAL);
  // A refusal is of the whole list, so the pages read before it go too.
  const queryClient = useQueryClient();
  useEffect(() => {
    if (refused) queryClient.removeQueries({ queryKey: eventListKey(eventId), type: 'inactive' });
  }, [refused, queryClient, eventId]);

  // A page turned starts from its top: on a phone its end is fifty cards further down.
  const table = useRef<HTMLTableElement>(null);
  const turning = useRef(false);
  const shown = list.data?.page;
  useEffect(() => {
    if (!turning.current || shown !== page) return;
    turning.current = false;
    table.current?.focus({ preventScroll: true });
    table.current?.scrollIntoView({ block: 'start' });
  }, [shown, page]);
  const turnTo = (next: number) => {
    turning.current = true;
    setPage(next);
  };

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
      const people = read.people.map((row) =>
        row.handle === handle ? { ...row, evacuationStatus: current } : row,
      );
      return { ...read, people };
    });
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
  }, [open]);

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
        {(read) => (
          <>
            <AboutList
              read={read}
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
            {read.total === 0 ? (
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
                <PeopleTable
                  ref={table}
                  people={read.people}
                  saved={saved}
                  row={{
                    showsUnit,
                    wayBack: { path: pathname + search, label: 'รายชื่อในเหตุการณ์น้ำท่วม' },
                    readAt: read.loadedAt,
                    onUpdate: openUpdate,
                  }}
                />
                <Pages read={read} turning={list.isPlaceholderData} turnTo={turnTo} />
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
        )}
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
  reading,
  readAgain,
}: {
  read: EventListPage;
  reading: boolean;
  readAgain: () => void;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 space-y-1">
        {total > 0 && (
          <>
            <p className="font-semibold tabular-nums">ทั้งหมด {countFormat.format(total)} คน</p>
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

/** An empty list, said so that it never reads as "nobody at risk" (Spec #2 story 28). */
function NobodyListed({
  dwellingsNotAssessed,
  ofDistrict,
}: {
  dwellingsNotAssessed: number;
  /** A unit is told only of its own people, so it is never told that nobody lives there. */
  ofDistrict: boolean;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="max-w-xl space-y-1.5 rounded-xl border border-line bg-card p-6"
    >
      <h2 id={id} className="text-title font-bold">
        ยังไม่มีคนในรายชื่อนี้
      </h2>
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
    </section>
  );
}

/** A table where its six columns fit, the same rows as cards on a phone or a tablet. */
function PeopleTable({
  ref,
  people,
  saved,
  row,
}: {
  ref: Ref<HTMLTableElement>;
  people: EventListPage['people'];
  saved: SavedStatus | undefined;
  row: RowContext;
}) {
  return (
    <table
      ref={ref}
      tabIndex={-1}
      aria-label="รายชื่อคนในเหตุการณ์"
      className={`w-full scroll-mt-4 border-collapse tabular-nums max-lg:block lg:overflow-hidden lg:rounded-xl lg:border lg:border-line lg:bg-card ${focusRing}`}
    >
      <thead className="bg-soft max-lg:sr-only">
        <tr className="text-left text-label font-semibold text-mute">
          {Object.values(LIST_COLUMNS).map((column) => (
            <th
              key={column}
              scope="col"
              className="h-10 px-2 whitespace-nowrap first:pl-4 last:pr-3.5"
            >
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="max-lg:block max-lg:space-y-2.5">
        {people.map((person) => (
          <EventListRow
            key={person.handle}
            person={person}
            saved={saved?.handle === person.handle ? saved.text : undefined}
            {...row}
          />
        ))}
      </tbody>
    </table>
  );
}

/** Which of how many are shown, and the way to the others (Spec #2 story 31). */
function Pages({
  read: { people, page, pageSize, total },
  turning,
  turnTo,
}: {
  read: EventListPage;
  turning: boolean;
  turnTo: (page: number) => void;
}) {
  const before = (page - 1) * pageSize;
  const pages = Math.ceil(total / pageSize);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-mute tabular-nums">
      <p>
        แสดง {countFormat.format(before + 1)}–{countFormat.format(before + people.length)} จาก{' '}
        {countFormat.format(total)} คน
      </p>
      <Pager page={page} pages={pages} hasMore={page < pages} turning={turning} turnTo={turnTo} />
    </div>
  );
}
