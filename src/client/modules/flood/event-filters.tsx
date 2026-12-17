import { EVACUATION_STATUSES } from '@shared/schemas/evacuation-status';
import type { EventListQuery } from '@shared/schemas/flood-event';
import {
  CheckboxFilter,
  ClearFilters,
  FilterSelect,
  NamedFilter,
} from '@/components/shell/filter-controls';
import { isFiltered, type EventListChoice } from './event-list-address';
import { unitName, villageName } from './flood-labels';
import { unitKeyOf, type EventListPage } from './flood-queries';
import { STATUS_WORD } from './status-labels';

/** What the list is kept to, kept in the address (Spec #2 story 26). */
export function EventFilters({
  query,
  overview,
  choose,
  clear,
}: {
  query: EventListQuery;
  /** The units and villages to choose from; a unit is given none. */
  overview: EventListPage['overview'];
  choose: (choice: EventListChoice) => void;
  clear: () => void;
}) {
  return (
    <div role="group" aria-label="ตัวกรองรายชื่อ" className="flex flex-wrap items-center gap-2">
      {overview && (
        <>
          <NamedFilter
            label="หน่วย"
            value={query.unit}
            onChange={(unit) => choose({ unit })}
            all="ทุกหน่วย"
            named={overview.units.map(({ unit }) => ({
              key: unitKeyOf(unit),
              name: unitName(unit),
            }))}
            gone="หน่วยที่เลือกไว้"
          />
          <NamedFilter
            label="หมู่บ้าน"
            value={query.village}
            onChange={(village) => choose({ village })}
            all="ทุกหมู่บ้าน"
            named={overview.villages.map(({ village }) => ({
              key: village.code,
              name: villageName(village),
            }))}
            gone="หมู่บ้านที่เลือกไว้"
          />
        </>
      )}
      <FilterSelect
        label="สถานะ"
        value={query.status ?? ''}
        onChange={(status) => choose({ status })}
        all="ทุกสถานะ"
      >
        {EVACUATION_STATUSES.map((status) => (
          <option key={status} value={status}>
            {STATUS_WORD[status]}
          </option>
        ))}
      </FilterSelect>
      <CheckboxFilter
        checked={query.device !== undefined}
        onChange={(checked) => choose({ device: checked ? 'dependent' : '' })}
      >
        พึ่งอุปกรณ์การแพทย์
      </CheckboxFilter>
      {isFiltered(query) && <ClearFilters onClear={clear} />}
    </div>
  );
}
