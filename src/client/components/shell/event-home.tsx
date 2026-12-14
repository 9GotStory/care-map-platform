import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { OpenEventEntry } from '@/features/open-events/queries';
import type { FrontendModuleManifest } from '@/modules/manifest';
import { linkClass } from './form-controls';

/**
 * The home an open event's list becomes, or else the role's own (information
 * architecture §2): the server marks the events whose list becomes this user's home,
 * and of those whose Module draws one, the event declared first does.
 */
export function EventHome({
  entries,
  modules,
  otherwise,
}: {
  entries: readonly OpenEventEntry[];
  /** Activated Modules only. */
  modules: readonly FrontendModuleManifest[];
  /** The role's own home, while no event's list becomes it. */
  otherwise: ReactNode;
}) {
  const chosen = entries
    .flatMap((entry) => {
      const renderList = modules.find(({ moduleId }) => moduleId === entry.moduleId)?.eventHome;
      // An open event only: the server never marks a proposed one, and only an open one has a declaration time.
      return entry.becomesHome && entry.state === 'open' && renderList
        ? [{ entry, renderList }]
        : [];
    })
    .sort((a, b) => a.entry.declaredAt.localeCompare(b.entry.declaredAt))[0];
  if (!chosen) return otherwise;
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
