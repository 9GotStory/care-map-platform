import { EVACUATION_STATUSES } from '@shared/schemas/evacuation-status';
import type { EventListQuery } from '@shared/schemas/flood-event';
import { CheckboxFilter, ClearFilters, FilterSelect } from '@/components/shell/filter-controls';
import {
  isFiltered,
  unitKeyOf,
  unitName,
  villageName,
  type EventListChoice,
  type EventListPage,
} from './flood-queries';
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
          <FilterSelect
            label="หน่วย"
            value={query.unit ?? ''}
            onChange={(unit) => choose({ unit })}
            all="ทุกหน่วย"
          >
            {overview.units.map(({ unit }) => (
              <option key={unitKeyOf(unit)} value={unitKeyOf(unit)}>
                {unitName(unit)}
              </option>
            ))}
            {/* Chosen by an address kept from before, and with nobody left in the area. */}
            {query.unit !== undefined &&
              !overview.units.some(({ unit }) => unitKeyOf(unit) === query.unit) && (
                <option value={query.unit}>หน่วยที่เลือกไว้</option>
              )}
          </FilterSelect>
          <FilterSelect
            label="หมู่บ้าน"
            value={query.village ?? ''}
            onChange={(village) => choose({ village })}
            all="ทุกหมู่บ้าน"
          >
            {overview.villages.map(({ village }) => (
              <option key={village.code} value={village.code}>
                {villageName(village)}
              </option>
            ))}
            {query.village !== undefined &&
              !overview.villages.some(({ village }) => village.code === query.village) && (
                <option value={query.village}>หมู่บ้านที่เลือกไว้</option>
              )}
          </FilterSelect>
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
