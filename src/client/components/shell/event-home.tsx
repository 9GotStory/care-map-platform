import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { OpenEvents } from '@/features/open-events/queries';
import type { FrontendModuleManifest } from '@/modules/manifest';
import { DataQualityTag } from './data-quality-tag';
import { linkClass } from './form-controls';
import { LoadingPlaceholder } from './loading-placeholder';

/**
 * A unit's home: an open event's list, or else the unit's own (information
 * architecture §2). The server marks the events whose list becomes this user's home,
 * and of those whose Module draws one, the event declared first does.
 */
export function EventHome({
  openEvents,
  modules,
  unitList,
  otherwise,
}: {
  openEvents: OpenEvents;
  /** Activated Modules only. */
  modules: readonly FrontendModuleManifest[];
  /** The unit's people list from its Module, while no event's list becomes the home. */
  unitList: ReactNode | undefined;
  /** The home when no Module draws the unit's list either. */
  otherwise: ReactNode;
}) {
  const drawsEventLists = modules.some((manifest) => manifest.eventHome !== undefined);
  // Until the open events are known, either list could be the home: show neither (#122).
  if (drawsEventLists && !openEvents.settled) return <LoadingPlaceholder />;
  const chosen = openEvents.entries
    .flatMap((entry) => {
      const renderList = modules.find(({ moduleId }) => moduleId === entry.moduleId)?.eventHome;
      // An open event only: the server never marks a proposed one, and only an open one has a declaration time.
      return entry.becomesHome && entry.state === 'open' && renderList
        ? [{ entry, renderList }]
        : [];
    })
    .sort((a, b) => a.entry.declaredAt.localeCompare(b.entry.declaredAt))[0];
  if (!chosen) {
    if (unitList === undefined) return otherwise;
    if (!drawsEventLists || openEvents.knowledge === 'all') return unitList;
    // An event's list might have been the home: say so, and why the unit's own is shown (#122).
    return (
      <div className="space-y-4">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line pb-2 text-mute">
          <DataQualityTag>ไม่ทราบว่ามีรายชื่อของเหตุการณ์หรือไม่</DataQualityTag>{' '}
          <span>จึงแสดงรายชื่อคนในความดูแล</span>
        </p>
        {unitList}
      </div>
    );
  }
  const { entry: event, renderList } = chosen;
  // The event's list from its Module, under a line that says why, with the ordinary list one tap away.
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 border-b border-line pb-2">
        <p className="text-mute">
          หน้าแรกแสดงรายชื่อของ{' '}
          <b className="font-bold text-ink">
            {event.name} {event.area}
          </b>
        </p>
        <Link
          to="/people"
          className={`inline-flex min-h-11 items-center gap-1 sm:ml-auto sm:min-h-0 ${linkClass}`}
        >
          ดูรายชื่อคนในความดูแลทั้งหมด
          <span aria-hidden="true">→</span>
        </Link>
      </div>
      {renderList({ key: event.key })}
    </div>
  );
}
