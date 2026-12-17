import { EVACUATION_STATUSES } from '@shared/schemas/evacuation-status';
import { CountCell, CountGroup } from '@/components/shell/count-group';
import { NotRecorded } from '@/components/shell/data-quality-tag';
import type { ListLink } from './event-list-address';
import { NO_UNIT } from './flood-labels';
import { totalOf, type EventListPage } from './flood-queries';
import { StatusGlyph } from './status-glyph';
import { STATUS_WORD } from './status-labels';

/**
 * How everyone in view stands (Spec #2 stories 33–36): not yet contacted first and on its
 * own, never folded into another figure or a share of the whole. The counts follow the
 * chosen unit and no other filter.
 */
export function EventCounts({
  read,
  unassignedList,
}: {
  /** None while another unit's figures are being read. */
  read: EventListPage | undefined;
  unassignedList: ListLink;
}) {
  return (
    <div className="space-y-3">
      <CountGroup label="จำนวนคนตามสถานะการอพยพ" leading>
        {EVACUATION_STATUSES.map((status) => (
          <CountCell key={status} count={read?.statusCounts[status] ?? null}>
            <StatusGlyph status={status} />
            {STATUS_WORD[status]}
          </CountCell>
        ))}
        <CountCell count={read ? totalOf(read.statusCounts) : null} total>
          รวม
        </CountCell>
      </CountGroup>
      <CountGroup label="จำนวนที่ยังไม่รู้" missing>
        <CountCell count={read?.peopleNotAssessed ?? null}>
          <NotRecorded>คนที่บ้านยังไม่ประเมิน</NotRecorded>
        </CountCell>
        <CountCell count={read?.dwellingsNotAssessed ?? null} unit="หลัง">
          <NotRecorded>บ้านยังไม่ประเมิน</NotRecorded>
        </CountCell>
        {/* A unit sees none of them, so it is told of none: nought would read as a fact. */}
        {read && read.unassigned !== null && (
          <CountCell count={read.unassigned} opens={unassignedList}>
            <NotRecorded>{NO_UNIT}</NotRecorded>
          </CountCell>
        )}
      </CountGroup>
    </div>
  );
}
