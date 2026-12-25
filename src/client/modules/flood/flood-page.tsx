import { FLOOD_DECLARE_PATH, FLOOD_MODULE, floodEventPath } from '@shared/modules/flood';
import { useQuery } from '@tanstack/react-query';
import { useId, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { NotRecorded } from '@/components/shell/data-quality-tag';
import { focusRing, primaryButtonClass } from '@/components/shell/form-controls';
import { LiveDot } from '@/components/shell/live-dot';
import { pageTitleClass } from '@/components/shell/page-style';
import { RereadPage } from '@/components/shell/reread-page';
import { SavedNotice } from '@/components/shell/saved-notice';
import { isRefused } from '@/lib/failure-code';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { useDocumentTitle } from '@/lib/use-document-title';
import { PAGE_REFUSAL, UNKNOWN_DECLARER } from './flood-labels';
import { floodEventsQueryOptions, type FloodEvent, type FloodEvents } from './flood-queries';

/** What the declare page says through navigation state: the name of the event just declared. */
export interface DeclaredState {
  declared?: string;
}

/** The Flood section (information architecture §6): the open events, then the closed ones. */
export function FloodPage() {
  useDocumentTitle(FLOOD_MODULE.displayName);
  const events = useQuery(floodEventsQueryOptions);
  const declared = (useLocation().state as DeclaredState | null)?.declared;
  return (
    <section className="max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <h1 className={`flex items-center gap-2.5 ${pageTitleClass}`}>
          {/* The Module's cover colour as its swatch; its own shell waits for one (Cover Colour Rule). */}
          <span aria-hidden="true" className="h-[18px] w-[9px] shrink-0 bg-flood" />
          {FLOOD_MODULE.displayName}
        </h1>
        {events.data?.mayDeclare === true && !isRefused(events.error, PAGE_REFUSAL) && (
          <Link
            to={FLOOD_DECLARE_PATH}
            className={`${primaryButtonClass} inline-flex items-center justify-center hover:bg-flood-deep max-sm:w-full`}
          >
            ประกาศเหตุการณ์น้ำท่วม
          </Link>
        )}
      </div>
      {declared !== undefined && <SavedNotice>ประกาศ “{declared}” แล้ว</SavedNotice>}
      <RereadPage
        query={events}
        title="โหลดเหตุการณ์น้ำท่วมไม่สำเร็จ"
        refusals={PAGE_REFUSAL}
        outdated={(readAt) => `รายการนี้อ่านเมื่อ ${readAt} อาจมีเหตุการณ์เปลี่ยนไปแล้ว`}
      >
        {(listed) => <EventLists events={listed} />}
      </RereadPage>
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
    <li
      className={`relative flex gap-3 px-4 py-3 ${event.closedAt === undefined ? 'hover:bg-row-hover' : ''}`}
    >
      {event.closedAt === undefined && <LiveDot className="mt-[7px]" />}
      <div className="min-w-0 space-y-0.5">
        <h3 className="text-title font-bold break-words">
          {/* A closed event has no list to open; its summary comes with #37. */}
          {event.closedAt === undefined ? (
            <Link
              to={floodEventPath(event.eventId)}
              className={`rounded-[4px] text-flood hover:underline after:absolute after:inset-0 ${focusRing}`}
            >
              {event.name}
            </Link>
          ) : (
            event.name
          )}
        </h3>
        <p className="text-pretty break-words">{event.area}</p>
        <ul className="flex flex-wrap gap-x-4 text-sm text-mute tabular-nums">
          <Moment>เริ่ม {thaiDateTimeOfInstant(event.startedAt)}</Moment>
          <Moment>
            ประกาศ {thaiDateTimeOfInstant(event.declaredAt)} โดย{' '}
            {event.declaredBy ?? <NotRecorded>{UNKNOWN_DECLARER}</NotRecorded>}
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
