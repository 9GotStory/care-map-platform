import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, type Ref } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { DataQualityTag, NotRecorded } from '@/components/shell/data-quality-tag';
import { focusRing, secondaryButtonClass } from '@/components/shell/form-controls';
import { RetryLabel } from '@/components/shell/page-read-state';
import { pageTitleClass } from '@/components/shell/page-style';
import { RereadPage } from '@/components/shell/reread-page';
import { sessionQueryOptions } from '@/features/session/queries';
import { isRefused } from '@/lib/failure-code';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { useDocumentTitle } from '@/lib/use-document-title';
import { EventListRow } from './event-list-row';
import { LIST_COLUMNS, LIST_REFUSAL } from './flood-labels';
import { eventListQueryOptions, type EventListPage } from './flood-queries';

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

/** A unit's own people in the event's area, or everyone there for the district (Spec #2 stories 13–25). */
function EventList({ eventId, atHome = false }: { eventId: string; atHome?: boolean }) {
  useDocumentTitle('เหตุการณ์น้ำท่วม');
  const session = useQuery(sessionQueryOptions);
  // District Health Office Staff see many units' people, so each row says whose they are.
  const ofDistrict =
    session.data?.kind === 'signed-in' &&
    session.data.roles.some((role) => role.role === 'district_health_office_staff');
  // The page is kept in the address, so coming back from a person returns to it.
  const [search, setSearch] = useSearchParams();
  const page = Math.max(1, Number.parseInt(search.get('page') ?? '1', 10) || 1);
  const list = useQuery({
    ...eventListQueryOptions(eventId, page),
    // The page before stands in while the next one is read.
    placeholderData: (previous) => previous,
  });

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
    setSearch(next === 1 ? {} : { page: String(next) });
  };

  // Once refused, not even the event's name stays.
  const event = isRefused(list.error, LIST_REFUSAL) ? undefined : list.data?.event;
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
            {read.total === 0 ? (
              <NobodyListed dwellingsNotAssessed={read.dwellingsNotAssessed} />
            ) : read.people.length === 0 ? (
              <div className="max-w-xl space-y-3 rounded-xl border border-line bg-card p-6">
                <p className="font-semibold">หน้านี้ไม่มีรายชื่อแล้ว</p>
                <button type="button" className={secondaryButtonClass} onClick={() => turnTo(1)}>
                  ไปหน้าแรกของรายชื่อ
                </button>
              </div>
            ) : (
              <>
                <PeopleTable ref={table} people={read.people} showsUnit={ofDistrict} />
                <Pages read={read} turnTo={turnTo} />
              </>
            )}
          </>
        )}
      </RereadPage>
    </section>
  );
}

/** How the list is ordered, what is not known about its area, and how current it is. */
function AboutList({
  read: { total, dwellingsNotAssessed, loadedAt },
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
          <p className="text-sm text-pretty text-mute">
            เรียงตามหมู่บ้านและบ้านเลขที่ ยังไม่ได้เรียงตามความเร่งด่วน เพราะยังไม่มีเกณฑ์
          </p>
        )}
        {total > 0 && dwellingsNotAssessed > 0 && (
          <p className="text-sm tabular-nums">
            <NotRecorded>บ้านที่ยังไม่ประเมิน {countFormat.format(dwellingsNotAssessed)} หลัง</NotRecorded>
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 max-sm:w-full max-sm:justify-between">
        {/* Read out when it changes, so a reader who asked for it hears that it was read again. */}
        <p role="status" className="text-sm text-mute tabular-nums">
          ข้อมูลเมื่อ {thaiDateTimeOfInstant(loadedAt)}
        </p>
        <button
          type="button"
          // Not `disabled` while it reads: that would take the focus of whoever pressed it.
          onClick={reading ? undefined : readAgain}
          aria-disabled={reading}
          aria-busy={reading}
          className={`${secondaryButtonClass} aria-disabled:cursor-not-allowed aria-disabled:text-mute aria-disabled:hover:bg-card`}
        >
          <RetryLabel retrying={reading}>โหลดใหม่</RetryLabel>
        </button>
      </div>
    </div>
  );
}

/** An empty list, said so that it never reads as "nobody at risk" (Spec #2 story 28). */
function NobodyListed({ dwellingsNotAssessed }: { dwellingsNotAssessed: number }) {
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
            <NotRecorded>ยังไม่มีคนในทะเบียนที่อยู่ในพื้นที่นี้</NotRecorded> จึงยังไม่รู้ว่ามีบ้านที่ยังไม่ประเมินกี่หลัง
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
  showsUnit,
}: {
  ref: Ref<HTMLTableElement>;
  people: EventListPage['people'];
  showsUnit: boolean;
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
          {LIST_COLUMNS.map((column) => (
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
          <EventListRow key={person.handle} person={person} showsUnit={showsUnit} />
        ))}
      </tbody>
    </table>
  );
}

/** Which of how many are shown, and the way to the others (Spec #2 story 31). */
function Pages({
  read: { people, page, pageSize, total },
  turnTo,
}: {
  read: EventListPage;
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
      {pages > 1 && (
        <nav aria-label="หน้ารายชื่อ" className="flex items-center gap-3 max-sm:w-full">
          <span className="max-sm:mr-auto">
            หน้า {page} / {pages}
          </span>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={page === 1}
            onClick={() => turnTo(page - 1)}
          >
            หน้าก่อน
          </button>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={page >= pages}
            onClick={() => turnTo(page + 1)}
          >
            หน้าถัดไป
          </button>
        </nav>
      )}
    </div>
  );
}
