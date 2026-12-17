import { EVACUATION_STATUSES } from '@shared/schemas/evacuation-status';
import { CountCell, CountGroup } from '@/components/shell/count-group';
import { NotRecorded } from '@/components/shell/data-quality-tag';
import type { FigureLink } from './event-overview';
import { totalOf, type EventListPage } from './flood-queries';
import { StatusGlyph } from './status-glyph';
import { STATUS_WORD } from './status-labels';

/**
 * How everyone in view stands (Spec #2 stories 33–36): not yet contacted first and on its
 * own, never folded into another figure or a share of the whole. The counts follow the
 * chosen unit and no other filter.
 */
export function EventCounts({ read, link }: { read: EventListPage; link: FigureLink }) {
  const { statusCounts, peopleNotAssessed, dwellingsNotAssessed, unassigned } = read;
  return (
    <div className="flex flex-wrap gap-3 max-sm:flex-col">
      <CountGroup label="จำนวนคนตามสถานะการอพยพ" leading>
        {EVACUATION_STATUSES.map((status) => (
          <CountCell key={status} count={statusCounts[status]}>
            <StatusGlyph status={status} />
            {STATUS_WORD[status]}
          </CountCell>
        ))}
        <CountCell count={totalOf(statusCounts)} total>
          รวม
        </CountCell>
      </CountGroup>
      <CountGroup label="จำนวนที่ยังไม่รู้" missing>
        <CountCell count={peopleNotAssessed}>
          <NotRecorded>คนที่บ้านยังไม่ประเมิน</NotRecorded>
        </CountCell>
        <CountCell count={dwellingsNotAssessed} unit="หลัง">
          <NotRecorded>บ้านยังไม่ประเมิน</NotRecorded>
        </CountCell>
        {/* A unit sees none of them, so it is told of none: nought would read as a fact. */}
        {unassigned !== null && (
          <CountCell
            count={unassigned}
            opens={{ to: link.to({ unit: 'unassigned' }), onOpen: link.onOpen }}
          >
            <NotRecorded>ไม่มีหน่วยรับผิดชอบ</NotRecorded>
          </CountCell>
        )}
      </CountGroup>
    </div>
  );
}
