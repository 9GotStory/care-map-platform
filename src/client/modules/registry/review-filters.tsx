import { useQuery } from '@tanstack/react-query';
import { useId, useState, type Ref } from 'react';
import { ClearFilters, FilterSelect } from '@/components/shell/filter-controls';
import {
  secondaryButtonClass,
  segmentClass,
  segmentedClass,
} from '@/components/shell/form-controls';
import { itemTypeName } from '@/lib/review-labels';
import { REGISTRY_MODULE } from '@shared/modules/registry';
import { itemTypeKey, VILLAGE_LOCATION_MISMATCH } from '@shared/schemas/data-quality';
import {
  ITEM_STATES,
  type DataQualityListQuery,
  type ItemState,
} from '@shared/schemas/work-queues';
import { ITEM_STATE_WORD } from './item-text';
import { registrationOptionsQueryOptions } from './people-queries';
import type { ReviewAddress } from './review-address';
import { queueCountsQueryOptions } from './work-queue-queries';

const countFormat = new Intl.NumberFormat('th-TH');

type Sort = NonNullable<DataQualityListQuery['sort']>;

/** The orders of each list, its own first: that one is left out of the address. */
const SORTS: Record<ItemState, readonly { value: Sort | ''; label: string }[]> = {
  open: [
    { value: '', label: 'รอนานที่สุดก่อน' },
    { value: 'newest', label: 'เปิดล่าสุดก่อน' },
  ],
  resolved: [
    { value: '', label: 'ตัดสินล่าสุดก่อน' },
    { value: 'newest', label: 'เปิดล่าสุดก่อน' },
    { value: 'longest_waiting', label: 'เปิดก่อนขึ้นก่อน' },
  ],
};

const OWN_TYPE = itemTypeKey({
  ownerModuleId: REGISTRY_MODULE.moduleId,
  itemType: VILLAGE_LOCATION_MISMATCH.itemType,
});

/**
 * What to list (Spec #4 stories 6, 7): the open items or the decided ones, by type, place
 * and unit, and in what order. On a phone the filters open when asked for, so that the
 * list comes first.
 */
export function ReviewFilters({
  address,
  states = ITEM_STATE_WORD,
  listedRef,
  onClear,
}: {
  address: ReviewAddress;
  states?: Record<ItemState, string>;
  /** The button of the list now shown, which stays when the filters are cleared. */
  listedRef: Ref<HTMLButtonElement>;
  onClear: () => void;
}) {
  const { query, filtered, choose } = address;
  const options = useQuery(registrationOptionsQueryOptions);
  const counts = useQuery(queueCountsQueryOptions);
  const [shown, setShown] = useState(false);
  const id = useId();

  const subdistricts = options.data?.subdistricts ?? [];
  const inSubdistrict = subdistricts.find(({ code }) => code === query.subdistrict);
  const open = new Map(
    (counts.data?.dataQuality.byType ?? []).map((type) => [itemTypeKey(type), type.open]),
  );
  const types = new Set([OWN_TYPE, ...open.keys(), ...(query.type ? [query.type] : [])]);
  // How many are open says nothing about the decided ones.
  const countOf = (type: string) =>
    query.state === 'open' && counts.data ? ` (${countFormat.format(open.get(type) ?? 0)})` : '';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="group" aria-label="สถานะรายการ" className={segmentedClass}>
          {ITEM_STATES.map((state) => (
            <button
              key={state}
              ref={query.state === state ? listedRef : undefined}
              type="button"
              aria-pressed={query.state === state}
              // Each list has its own order, so the one chosen for the other is let go.
              onClick={() => choose({ state: state === 'open' ? '' : state, sort: '' })}
              className={`${segmentClass} aria-pressed:bg-registry`}
            >
              {states[state]}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-expanded={shown}
          aria-controls={id}
          onClick={() => setShown(!shown)}
          className={`${secondaryButtonClass} w-full sm:hidden`}
        >
          {filtered ? 'ตัวกรองและการเรียง (กรองอยู่)' : 'ตัวกรองและการเรียง'}
        </button>
      </div>
      <div id={id} className={`flex-wrap items-center gap-2 sm:flex ${shown ? 'flex' : 'hidden'}`}>
        {address.byType && (
          <FilterSelect
            label="ประเภท"
            value={query.type ?? ''}
            onChange={(type) => choose({ type })}
            all="ทุกประเภท"
          >
            {[...types].map((type) => (
              <option key={type} value={type}>
                {itemTypeName(type)}
                {countOf(type)}
              </option>
            ))}
          </FilterSelect>
        )}
        <FilterSelect
          label="ตำบล"
          value={query.subdistrict ?? ''}
          // A village belongs to one subdistrict, so it is let go with it.
          onChange={(subdistrict) => choose({ subdistrict, village: '' })}
          all="ทุกตำบล"
        >
          {subdistricts.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </FilterSelect>
        {inSubdistrict && (
          <FilterSelect
            label="หมู่บ้าน"
            value={query.village ?? ''}
            onChange={(village) => choose({ village })}
            all="ทุกหมู่บ้าน"
          >
            {inSubdistrict.villages.map(({ code, villageNumber, name }) => (
              <option key={code} value={code}>
                ม.{villageNumber} {name}
              </option>
            ))}
          </FilterSelect>
        )}
        <FilterSelect
          label="หน่วย"
          value={query.unit ?? ''}
          onChange={(unit) => choose({ unit })}
          all="ทุกหน่วย"
        >
          <option value="unassigned">ยังไม่มีหน่วยรับผิดชอบ</option>
          {(options.data?.serviceUnits ?? []).map(({ serviceUnitId, name }) => (
            <option key={serviceUnitId} value={serviceUnitId}>
              {name}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect
          label="เรียง"
          value={query.sort ?? ''}
          onChange={(sort) => choose({ sort: sort as Sort | '' })}
        >
          {SORTS[query.state].map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </FilterSelect>
        {filtered && <ClearFilters onClear={onClear} />}
      </div>
    </div>
  );
}
