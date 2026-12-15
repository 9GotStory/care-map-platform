import { FLOOD_MODULE } from '@shared/modules/flood';
import { useQuery } from '@tanstack/react-query';
import { useId, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { NotRecorded } from '@/components/shell/data-quality-tag';
import { primaryButtonClass } from '@/components/shell/form-controls';
import { LoadFailure, PageReadState } from '@/components/shell/page-read-state';
import { pageTitleClass } from '@/components/shell/page-style';
import { SavedNotice } from '@/components/shell/saved-notice';
import { failureCode } from '@/lib/failure-code';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageRead } from '@/lib/use-page-read';
import { DECLARE_PATH, PAGE_REFUSAL } from './flood-labels';
import { floodEventsQueryOptions, type FloodEvent, type FloodEvents } from './flood-queries';

/** What the declare page says through navigation state: the name of the event just declared. */
export interface DeclaredState {
  declared?: string;
}

/** The Flood section (information architecture §6): the open events, then the closed ones. */
export function FloodPage() {
  useDocumentTitle(FLOOD_MODULE.displayName);
  const events = useQuery(floodEventsQueryOptions);
  const read = usePageRead(events);
  const declared = (useLocation().state as DeclaredState | null)?.declared;
  // A role or the Module taken away while the page is open takes the events with it.
  const refused = PAGE_REFUSAL[failureCode(events.error) ?? ''] !== undefined;
  return (
    <section className="max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <h1 className={`flex items-center gap-2.5 ${pageTitleClass}`}>
          {/* The Module's cover colour as its swatch; its own shell waits for one (Cover Colour Rule). */}
          <span aria-hidden="true" className="h-[18px] w-[9px] shrink-0 bg-flood" />
          {FLOOD_MODULE.displayName}
        </h1>
        {events.data?.mayDeclare === true && !refused && (
          <Link
            to={DECLARE_PATH}
            className={`${primaryButtonClass} inline-flex items-center justify-center hover:bg-flood-deep max-sm:w-full`}
          >
            ประกาศเหตุการณ์น้ำท่วม
          </Link>
        )}
      </div>
      {declared !== undefined && <SavedNotice>ประกาศ “{declared}” แล้ว</SavedNotice>}
      {read.status === 'ready' && events.data && !refused ? (
        <>
          {events.isRefetchError && (
            <LoadFailure
              title="อ่านข้อมูลใหม่ไม่สำเร็จ"
              reason={`รายการนี้อ่านเมื่อ ${thaiDateTimeOfInstant(new Date(events.dataUpdatedAt).toISOString())} อาจมีเหตุการณ์เปลี่ยนไปแล้ว`}
              read={read}
            />
          )}
          <EventLists events={events.data} />
        </>
      ) : (
        <PageReadState
          read={refused ? { ...read, status: 'failed' } : read}
          title="โหลดเหตุการณ์น้ำท่วมไม่สำเร็จ"
          refusals={PAGE_REFUSAL}
        />
      )}
    </section>
  );
}

function EventLists({ events: { open, closed } }: { events: FloodEvents }) {
  return (
    <>
      <EventGroup title="เปิดอยู่" none="ไม่มีเหตุการณ์น้ำท่วมที่เปิดอยู่" events={open} />
      <EventGroup title="ปิดแล้ว" none="ยังไม่มีเหตุการณ์ที่ปิดแล้ว" events={closed} />
    </>
  );
}

function EventGroup({
  title,
  none,
  events,
}: {
  title: string;
  none: string;
  events: readonly FloodEvent[];
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h2 id={id} className="text-title font-bold">
        {title}
      </h2>
      {events.length === 0 ? (
        <p className="text-mute">{none}</p>
      ) : (
        <ul className="divide-y divide-rule overflow-hidden rounded-xl border border-line bg-card">
          {events.map((event) => (
            <EventRow key={event.eventId} event={event} />
          ))}
        </ul>
      )}
    </section>
  );
}

function EventRow({ event }: { event: FloodEvent }) {
  return (
    <li className="flex gap-3 px-4 py-3">
      {/* DESIGN.md's live dot, with its halo, beside an open event only. */}
      {event.closedAt === undefined && (
        <span
          aria-hidden="true"
          className="mt-[7px] size-[9px] shrink-0 rounded-full bg-flood shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-flood)_20%,transparent)]"
        />
      )}
      <div className="min-w-0 space-y-0.5">
        <h3 className="text-title font-bold break-words">{event.name}</h3>
        <p className="text-pretty break-words">{event.area}</p>
        <ul className="flex flex-wrap gap-x-4 text-sm text-mute tabular-nums">
          <Moment>เริ่ม {thaiDateTimeOfInstant(event.startedAt)}</Moment>
          <Moment>
            ประกาศ {thaiDateTimeOfInstant(event.declaredAt)} โดย{' '}
            {event.declaredBy ?? <NotRecorded>ไม่ทราบชื่อผู้ประกาศ</NotRecorded>}
          </Moment>
          {event.closedAt !== undefined && (
            <Moment>ปิด {thaiDateTimeOfInstant(event.closedAt)}</Moment>
          )}
        </ul>
      </div>
    </li>
  );
}

const Moment = ({ children }: { children: ReactNode }) => <li>{children}</li>;
