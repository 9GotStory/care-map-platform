import { LEVEL_FILTERS, type PeopleListQuery } from '@shared/schemas/person';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import {
  CheckboxFilter,
  ClearFilters,
  FilterSelect,
  NamedFilter,
  SearchFilter,
} from '@/components/shell/filter-controls';
import { secondaryButtonClass } from '@/components/shell/form-controls';
import { smallLinkClass } from '@/components/shell/page-style';
import { usePageRead } from '@/lib/use-page-read';
import { LEVEL_FILTER_LABEL, NO_UNIT } from './people-labels';
import { filtersIn, type PeopleChoice } from './people-list-address';
import { registrationOptionsQueryOptions, type RegistrationOptions } from './people-queries';

/** What each checkbox keeps the list to. */
const CHECKED = {
  device: 'dependent',
  caregiver: 'none',
  incomplete: 'yes',
  review: 'due',
} as const satisfies Partial<PeopleListQuery>;

/** The name looked for in the list: no address holds it (Spec #1). */
interface NameLookedFor {
  typed: string;
  type: (typed: string) => void;
  /** What the list is kept to now. */
  name: string | undefined;
  lookFor: (name: string) => void;
}

/**
 * What the list is kept to: a name, and what the address holds (#1 stories 65 and 66). On a
 * phone all but the name wait behind a button, so that the list is not pushed out of sight.
 */
export function PeopleFilters({
  query,
  looked: { typed, type, name, lookFor },
  ofDistrict,
  choose,
  clear,
}: {
  query: PeopleListQuery;
  looked: NameLookedFor;
  ofDistrict: boolean;
  choose: (choice: PeopleChoice) => void;
  clear: () => void;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const inUse = filtersIn(query);
  const checkboxFor = (key: keyof typeof CHECKED) => ({
    checked: query[key] !== undefined,
    onChange: (checked: boolean) => choose({ [key]: checked ? CHECKED[key] : '' }),
  });
  return (
    <div role="group" aria-label="ตัวกรองรายชื่อ" className="flex flex-wrap items-center gap-2">
      <SearchFilter label="ค้นชื่อ" value={typed} onChange={type} onSearch={lookFor} />
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className={`${secondaryButtonClass} sm:hidden`}
      >
        ตัวกรอง{inUse > 0 && ` ใช้อยู่ ${inUse}`}
      </button>
      <div
        id={id}
        className={`flex w-full flex-wrap items-center gap-2 sm:contents ${open ? '' : 'max-sm:hidden'}`}
      >
        <PlaceFilters query={query} ofDistrict={ofDistrict} choose={choose} />
        <FilterSelect
          label="ระดับพึ่งพิง"
          value={query.level ?? ''}
          onChange={(level) => choose({ level })}
          all="ทุกระดับ"
        >
          {LEVEL_FILTERS.map((level) => (
            <option key={level} value={level}>
              {LEVEL_FILTER_LABEL[level]}
            </option>
          ))}
        </FilterSelect>
        <CheckboxFilter {...checkboxFor('device')}>พึ่งอุปกรณ์การแพทย์</CheckboxFilter>
        <CheckboxFilter {...checkboxFor('caregiver')}>ไม่มีผู้ดูแล</CheckboxFilter>
        <CheckboxFilter {...checkboxFor('incomplete')}>ข้อมูลไม่ครบ</CheckboxFilter>
        <CheckboxFilter {...checkboxFor('review')}>ถึงรอบทบทวน</CheckboxFilter>
      </div>
      {(inUse > 0 || name !== undefined) && <ClearFilters onClear={clear} />}
    </div>
  );
}

/** The unit, for the district, and where they live: chosen from the master data. */
function PlaceFilters({
  query: { unit, subdistrict, village },
  ofDistrict,
  choose,
}: {
  query: PeopleListQuery;
  ofDistrict: boolean;
  choose: (choice: PeopleChoice) => void;
}) {
  const options = useQuery(registrationOptionsQueryOptions);
  const read = usePageRead(options);
  if (read.status === 'failed') {
    return (
      <p className="flex flex-wrap items-center gap-x-2 text-sm text-mute">
        โหลดตัวเลือก{ofDistrict && 'หน่วย '}ตำบลและหมู่บ้านไม่สำเร็จ{' '}
        <button
          type="button"
          aria-disabled={read.retrying}
          onClick={read.retrying ? undefined : read.retry}
          className={smallLinkClass}
        >
          โหลดตัวเลือกอีกครั้ง
        </button>
      </p>
    );
  }
  const { serviceUnits = [], subdistricts = [] } = options.data ?? {};
  return (
    <>
      {ofDistrict && (
        <NamedFilter
          label="หน่วย"
          value={unit}
          onChange={(chosen) => choose({ unit: chosen })}
          all="ทุกหน่วย"
          named={[
            ...serviceUnits.map(({ serviceUnitId, name }) => ({ key: serviceUnitId, name })),
            { key: 'unassigned', name: NO_UNIT },
          ]}
          gone="หน่วยที่เลือกไว้"
        />
      )}
      <NamedFilter
        label="ตำบล"
        value={subdistrict}
        // A village belongs to its subdistrict: one chosen in another is let go.
        onChange={(chosen) => choose({ subdistrict: chosen, village: '' })}
        all="ทุกตำบล"
        named={subdistricts.map(({ code, name }) => ({ key: code, name }))}
        gone="ตำบลที่เลือกไว้"
      />
      <NamedFilter
        label="หมู่บ้าน"
        value={village}
        onChange={(chosen) => choose({ village: chosen })}
        all="ทุกหมู่บ้าน"
        named={villagesIn(subdistricts, subdistrict)}
        gone="หมู่บ้านที่เลือกไว้"
      />
    </>
  );
}

/** The villages of the subdistrict chosen, or every one by its subdistrict: their names repeat. */
const villagesIn = (
  subdistricts: RegistrationOptions['subdistricts'],
  chosen: string | undefined,
) =>
  subdistricts
    .filter(({ code }) => chosen === undefined || code === chosen)
    .flatMap(({ name: subdistrict, villages }) =>
      villages.map(({ code, villageNumber, name }) => ({
        key: code,
        name: `ม.${villageNumber} ${name}${chosen === undefined ? ` ต.${subdistrict}` : ''}`,
      })),
    );
