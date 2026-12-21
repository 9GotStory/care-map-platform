import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { DataQualityTag, NotRecorded } from '@/components/shell/data-quality-tag';
import { focusRing } from '@/components/shell/form-controls';
import { LocationText } from '@/components/shell/location-text';
import {
  CaregiverContact,
  cellClass,
  Devices,
  LabelledCell,
  listRowClass,
  PersonLink,
} from '@/components/shell/people-list';
import { ReviewFlags } from '@/components/shell/review-flags';
import { selectedMarkClass } from '@/components/shell/selection-mark';
import { LIST_COLUMNS, NO_UNIT } from './flood-labels';
import type { WayBack } from '@/lib/way-back';
import type { ListedPerson } from './flood-queries';
import { PriorityCell } from './priority-mark';
import { StatusStamp } from './status-stamp';
import { savedStatusClass } from './status-style';
import type { Reveal } from './use-map-selection';

/** What every row of one list is shown with. */
export interface RowContext {
  showsUnit: boolean;
  /** Ordered by priority, so each person carries their order number. */
  ordered: boolean;
  /** Where the person page leads back to. */
  wayBack: WayBack;
  /** When the list was read. */
  readAt: string;
  /** The stamp was pressed: their status is to be recorded. */
  onUpdate: (person: ListedPerson) => void;
  /** They were chosen to be shown on the map, or let go. */
  onSelect: (person: ListedPerson, button: HTMLElement) => void;
  /** They are in view, as asked. */
  onRevealed: () => void;
  /** Their priority is to be overridden; absent for whoever may not (story 59). */
  onOverride: ((person: ListedPerson) => void) | undefined;
}

/**
 * One person on a Flood Event's list: what is needed to act, and each gap named as a gap
 * (Spec #2 stories 19–25). The whole row opens the person page; a number is called in place.
 */
export function EventListRow({
  person,
  saved,
  showsUnit,
  ordered,
  wayBack,
  readAt,
  selected,
  reveal,
  onUpdate,
  onSelect,
  onRevealed,
  onOverride,
}: RowContext & {
  person: ListedPerson;
  /** Chosen, here or on the map. */
  selected: boolean;
  /** Chosen on the map, their row comes into view. */
  reveal: Reveal | undefined;
  /** What the save just made of their status did. */
  saved: string | undefined;
}) {
  const row = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (reveal === undefined) return;
    row.current?.scrollIntoView({ block: 'nearest' });
    if (reveal === 'focus') row.current?.querySelector('a')?.focus({ preventScroll: true });
    onRevealed();
  }, [reveal, onRevealed]);
  return (
    <tr
      ref={row}
      aria-current={selected || undefined}
      className={cn(
        listRowClass,
        'scroll-my-4',
        ordered && 'max-lg:pl-[50px]',
        selected && 'bg-flood-tint hover:bg-flood-tint max-lg:border-flood max-lg:bg-flood-tint',
      )}
    >
      {ordered && (
        <td className={`${cellClass} max-lg:absolute max-lg:top-3 max-lg:left-3.5`}>
          <OrderPin
            number={person.orderNumber}
            selected={selected}
            placed={person.location.state !== 'none'}
          />
        </td>
      )}
      {/* Where there is room, wide enough for coordinates and the way to the map on one line. */}
      <td className={`${cellClass} lg:w-[218px]`}>
        <NameAndPlace
          person={person}
          showsUnit={showsUnit}
          wayBack={wayBack}
          selected={selected}
          onSelect={onSelect}
        />
      </td>
      <LabelledCell label={LIST_COLUMNS.priority}>
        <PriorityCell priority={person.priority} override={person.priorityOverride}>
          {onOverride && (
            <button
              type="button"
              onClick={() => onOverride(person)}
              aria-haspopup="dialog"
              aria-label={`ปรับความสำคัญของ ${person.fullName}`}
              // Above the row's own link to the person page.
              className={`relative z-10 mt-1 flex h-11 w-fit items-center rounded-lg border border-ctl bg-card px-2.5 text-sm font-semibold text-ink hover:bg-soft sm:h-8 ${focusRing}`}
            >
              ปรับ…
            </button>
          )}
        </PriorityCell>
      </LabelledCell>
      <LabelledCell label={LIST_COLUMNS.devices}>
        <Devices dependency={person.medicalDeviceDependency} />
      </LabelledCell>
      <LabelledCell label={LIST_COLUMNS.caregiver}>
        <CaregiverContact caregiver={person.caregiver} of={person.fullName} />
      </LabelledCell>
      <LabelledCell label={LIST_COLUMNS.plan}>
        {/* No Evacuation Plan can be recorded yet (#40). */}
        <NotRecorded>จุดอพยพยังไม่บันทึก</NotRecorded>
      </LabelledCell>
      <td className={cellClass}>
        <StatusStamp person={person} readAt={readAt} onPress={() => onUpdate(person)} />
        {saved && <SavedStatusNotice>{saved}</SavedStatusNotice>}
      </td>
    </tr>
  );
}

/** DESIGN.md's order pin: a 28px ring holding the person's place in the priority order. */
function OrderPin({
  number,
  selected,
  placed,
}: {
  number: number | null;
  selected: boolean;
  /** With no coordinates it is dotted and violet: the map has no pin like it. */
  placed: boolean;
}) {
  const look = placed ? 'border-ink bg-card text-ink' : 'border-dotted border-dq bg-card text-dq';
  return (
    <span
      className={`inline-flex size-7 items-center justify-center rounded-full border-[1.5px] text-sm font-bold ${selected ? selectedMarkClass : look}`}
    >
      <span className="sr-only">ลำดับ </span>
      {number ?? <span className="text-faint">–</span>}
    </span>
  );
}

/** What the save did, beside the stamp it changed. The keyboard is on the stamp, so this only comes into view. */
function SavedStatusNotice({ children }: { children: string }) {
  const notice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    notice.current?.scrollIntoView({ block: 'nearest' });
  }, [children]);
  return (
    <p ref={notice} className={`mt-1.5 scroll-my-4 sm:w-[188px] ${savedStatusClass}`}>
      {children}
    </p>
  );
}

function NameAndPlace({
  person,
  showsUnit,
  wayBack,
  selected,
  onSelect,
}: Pick<RowContext, 'showsUnit' | 'wayBack' | 'onSelect'> & {
  person: ListedPerson;
  selected: boolean;
}) {
  const { village, location } = person;
  return (
    <div className="space-y-0.5">
      <PersonLink person={person} wayBack={wayBack} />
      <p className="text-sm text-pretty break-words text-mute">
        {person.houseNumber} ม.{village.villageNumber} {village.name} ต.{person.subdistrictName}
      </p>
      {location.state !== 'none' && (
        // Text only: no link sends a position to a service outside (Spec #2 story 25).
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-mute">
          {/* Above the row's own link, so it can be selected and copied. */}
          <span className="relative z-10 whitespace-nowrap select-text">
            {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}
          </span>{' '}
          <button
            type="button"
            aria-pressed={selected}
            aria-label={`ดูบนแผนที่ ${person.fullName}`}
            onClick={(event) => onSelect(person, event.currentTarget)}
            className={`relative z-10 h-11 rounded-lg border border-ctl bg-card px-2.5 font-semibold text-ink hover:bg-soft aria-pressed:border-flood aria-pressed:bg-flood aria-pressed:text-white sm:h-8 ${focusRing}`}
          >
            ดูบนแผนที่
          </button>
          <LocationText
            location={{
              state: location.state,
              accuracyMeters: location.state === 'verified' ? location.accuracyMeters : null,
            }}
          />
        </div>
      )}
      {showsUnit && person.responsibleUnit.kind === 'unit' && (
        <p className="text-sm break-words text-mute">{person.responsibleUnit.name}</p>
      )}
      <p className="flex flex-wrap gap-1 pt-0.5">
        {person.responsibleUnit.kind === 'unassigned' && <DataQualityTag>{NO_UNIT}</DataQualityTag>}
        {person.dwellingAssessment === 'not_assessed' && (
          <DataQualityTag>บ้านยังไม่ประเมิน</DataQualityTag>
        )}
        {location.state === 'none' && (
          <LocationText location={{ state: 'none', accuracyMeters: null }} />
        )}
        <ReviewFlags reviews={person.dataQualityReviews} />
      </p>
    </div>
  );
}
