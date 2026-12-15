import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { controlClass, secondaryButtonClass } from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import { PageReadState } from '@/components/shell/page-read-state';
import { usePageRead } from '@/lib/use-page-read';
import { Choice } from './choice';
import { DeviceLocation } from './device-location';
import {
  DWELLING_FIELD_LABEL,
  type DwellingDraft,
  type DwellingField,
  type DwellingKind,
} from './dwelling-draft';
import { choiceOutline } from './choice-style';
import {
  villageDwellingsQueryOptions,
  type RegistrationOptions,
  type VillageDwelling,
} from './people-queries';

const KINDS: readonly { value: DwellingKind; label: string }[] = [
  { value: 'new', label: 'บ้านที่ยังไม่มีในระบบ' },
  { value: 'existing', label: DWELLING_FIELD_LABEL.dwellingHandle },
];

/**
 * Where a Person lives (#17; GLOSSARY: Dwelling): the village from master data,
 * then a new house with its number and any location taken there, or a house of
 * that village someone in scope already lives at, known by who lives there. One
 * house is one place, so a second resident is never a second Dwelling.
 */
export function DwellingPicker({
  idPrefix,
  draft,
  options,
  onChange,
  errorOf,
}: {
  idPrefix: string;
  draft: DwellingDraft;
  options: RegistrationOptions;
  onChange: (change: Partial<DwellingDraft>) => void;
  errorOf: (field: DwellingField) => string | undefined;
}) {
  const idOf = (field: string) => `${idPrefix}-${field}`;
  /** Set when a house is chosen from the typed-number warning, so the keyboard lands on it. */
  const [focusChosen, setFocusChosen] = useState(false);
  const villages =
    options.subdistricts.find((subdistrict) => subdistrict.code === draft.subdistrictCode)
      ?.villages ?? [];
  const village = villages.find((candidate) => candidate.code === draft.villageCode);
  return (
    <>
      <VillageFields
        idPrefix={idPrefix}
        subdistrictCode={draft.subdistrictCode}
        villageCode={draft.villageCode}
        options={options}
        error={errorOf('villageCode')}
        // A house belongs to its village: one chosen in another village is not this one.
        onChange={(place) => onChange({ ...place, dwellingHandle: '' })}
      />
      <Choice
        id={idOf('dwellingKind')}
        legend="บ้าน"
        name={idOf('dwelling-kind')}
        value={draft.dwellingKind}
        options={KINDS}
        onChange={(dwellingKind) => onChange({ dwellingKind })}
      />
      {draft.dwellingKind === 'new' ? (
        <>
          <Field
            id={idOf('houseNumber')}
            label={DWELLING_FIELD_LABEL.houseNumber}
            error={errorOf('houseNumber')}
            narrow
          >
            {(control) => (
              <input
                {...control}
                className={`${controlClass} ${invalidControl} w-32 tabular-nums`}
                value={draft.houseNumber}
                onChange={(event) => onChange({ houseNumber: event.target.value })}
              />
            )}
          </Field>
          {draft.villageCode && (
            <SameHouseWarning
              villageCode={draft.villageCode}
              houseNumber={draft.houseNumber}
              onChoose={(dwellingHandle) => {
                setFocusChosen(true);
                onChange({ dwellingKind: 'existing', dwellingHandle });
              }}
            />
          )}
          <DeviceLocation
            value={draft.deviceLocation}
            onChange={(deviceLocation) => onChange({ deviceLocation })}
          />
        </>
      ) : village ? (
        <ExistingDwellings
          id={idOf('dwellingHandle')}
          legend={`บ้านใน ม.${village.villageNumber} ${village.name}`}
          villageCode={village.code}
          value={draft.dwellingHandle}
          focusChosen={focusChosen}
          error={errorOf('dwellingHandle')}
          onChange={(dwellingHandle) => onChange({ dwellingHandle })}
        />
      ) : (
        <p className="text-sm text-pretty text-mute">
          เลือกหมู่บ้านก่อน แล้วจะเห็นบ้านที่มีคนในความรับผิดชอบของคุณอยู่
        </p>
      )}
    </>
  );
}

/**
 * A typed house number that is already a house of the village someone in scope
 * lives at: said beside the field, with the house to choose instead, so one house
 * does not become two Dwellings (ADR-0004). Said only once the houses are read.
 */
function SameHouseWarning({
  villageCode,
  houseNumber,
  onChoose,
}: {
  villageCode: string;
  houseNumber: string;
  onChoose: (handle: string) => void;
}) {
  const dwellings = useQuery(villageDwellingsQueryOptions(villageCode));
  const typed = houseNumber.trim();
  const same = typed && dwellings.data?.find((dwelling) => dwelling.houseNumber === typed);
  if (!same) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border-[1.5px] border-ink bg-card p-3">
      <p role="status" className="text-pretty">
        บ้านเลขที่ {same.houseNumber} ในหมู่บ้านนี้มีคนในความดูแลอยู่แล้ว: {same.residents.join(', ')}
      </p>
      <button
        type="button"
        className={`${secondaryButtonClass} max-sm:w-full`}
        onClick={() => onChoose(same.handle)}
      >
        เลือกบ้านหลังนี้
      </button>
    </div>
  );
}

/** The subdistrict, then the villages of that subdistrict, from master data (story 82). */
export function VillageFields({
  idPrefix,
  subdistrictCode,
  villageCode,
  options,
  error,
  onChange,
}: {
  idPrefix: string;
  subdistrictCode: string;
  villageCode: string;
  options: RegistrationOptions;
  error?: string;
  onChange: (place: { subdistrictCode?: string; villageCode: string }) => void;
}) {
  const villages =
    options.subdistricts.find((subdistrict) => subdistrict.code === subdistrictCode)?.villages ??
    [];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field id={`${idPrefix}-subdistrict`} label="ตำบล" narrow>
        {(control) => (
          <select
            {...control}
            className={controlClass}
            value={subdistrictCode}
            onChange={(event) => onChange({ subdistrictCode: event.target.value, villageCode: '' })}
          >
            <option value="">เลือกตำบล</option>
            {options.subdistricts.map((subdistrict) => (
              <option key={subdistrict.code} value={subdistrict.code}>
                {subdistrict.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field
        id={`${idPrefix}-villageCode`}
        label={DWELLING_FIELD_LABEL.villageCode}
        error={error}
        narrow
      >
        {(control) => (
          <select
            {...control}
            className={`${controlClass} ${invalidControl}`}
            disabled={villages.length === 0}
            value={villageCode}
            onChange={(event) => onChange({ villageCode: event.target.value })}
          >
            <option value="">{subdistrictCode ? 'เลือกหมู่บ้าน' : 'เลือกตำบลก่อน'}</option>
            {villages.map((candidate) => (
              <option key={candidate.code} value={candidate.code}>
                ม.{candidate.villageNumber} {candidate.name}
              </option>
            ))}
          </select>
        )}
      </Field>
    </div>
  );
}

/** The houses of a village where someone in scope lives now, each known by its number and residents. */
function ExistingDwellings({
  id,
  legend,
  villageCode,
  value,
  focusChosen,
  error,
  onChange,
}: {
  id: string;
  legend: string;
  villageCode: string;
  value: string;
  focusChosen: boolean;
  error?: string;
  onChange: (handle: string) => void;
}) {
  const dwellings = useQuery(villageDwellingsQueryOptions(villageCode));
  const read = usePageRead(dwellings);
  if (read.status !== 'ready' || dwellings.data === undefined) {
    return <PageReadState read={read} title="โหลดรายชื่อบ้านในหมู่บ้านนี้ไม่สำเร็จ" />;
  }
  if (dwellings.data.length === 0) {
    return (
      <p className="text-sm text-pretty text-mute">
        หมู่บ้านนี้ยังไม่มีบ้านที่มีคนในความดูแลของคุณอยู่ เลือก “บ้านที่ยังไม่มีในระบบ” แทน
      </p>
    );
  }
  const errorId = `${id}-error`;
  return (
    <fieldset id={id} aria-describedby={error ? errorId : undefined} className="space-y-1">
      <legend className="mb-1 text-sm text-mute">{legend}</legend>
      <div className="grid gap-2">
        {dwellings.data.map((dwelling) => (
          <DwellingOption
            key={dwelling.handle}
            dwelling={dwelling}
            name={id}
            checked={value === dwelling.handle}
            takesFocus={focusChosen && value === dwelling.handle}
            invalid={error !== undefined}
            onChange={() => onChange(dwelling.handle)}
          />
        ))}
      </div>
      {error && (
        <p id={errorId} className="text-sm font-semibold text-crit-ink">
          {error}
        </p>
      )}
      <p className="text-sm text-pretty text-mute">บ้านที่มีแต่คนของหน่วยอื่นจะไม่แสดงในรายการนี้</p>
    </fieldset>
  );
}

function DwellingOption({
  dwelling,
  name,
  checked,
  takesFocus,
  invalid,
  onChange,
}: {
  dwelling: VillageDwelling;
  name: string;
  checked: boolean;
  takesFocus: boolean;
  invalid: boolean;
  onChange: () => void;
}) {
  return (
    <label
      className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-lg bg-card px-3 py-2 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-flood ${choiceOutline(
        checked,
        invalid,
      )}`}
    >
      <input
        type="radio"
        name={name}
        value={dwelling.handle}
        checked={checked}
        // Chosen from the typed-number warning: the keyboard follows to the house it named.
        autoFocus={takesFocus}
        onChange={onChange}
        className="mt-1 size-4 shrink-0 accent-registry"
      />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <strong className="font-semibold tabular-nums">บ้านเลขที่ {dwelling.houseNumber}</strong>
          {dwelling.location === 'none' && <DataQualityTag>ไม่มีพิกัด</DataQualityTag>}
        </span>
        <span className="text-sm text-pretty text-mute">{dwelling.residents.join(', ')}</span>
      </span>
    </label>
  );
}
