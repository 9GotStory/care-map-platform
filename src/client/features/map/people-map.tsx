import type { ReactNode } from 'react';
import { focusRing, secondaryButtonClass } from '@/components/shell/form-controls';
import { selectedRingClass } from '@/components/shell/selection-mark';
import { useBoundaryBasemap } from './boundary-basemap';
import { CompanionMap } from './companion-map';
import type { PeoplePlace } from './people-places';
import type { MapSelection, PersonOnMap } from './use-map-selection';

/** How one person's place in their Dwelling's pin looks, and what it says. */
export interface PinMark {
  /** Where they stand, by the same glyph as on their stamp. */
  glyph: ReactNode;
  /** The same in words. */
  state: string;
  /** Only on a list ordered by priority. */
  orderNumber?: number | null;
}

/**
 * The map beside a list of people: every Dwelling on it that has coordinates (Spec #2 stories
 * 60–66; Spec #3 story 37). What is chosen here is marked in the list and never keeps the list
 * to anything.
 */
export function PeopleMap<Mapped extends PersonOnMap>({
  places,
  unplacedDwellings,
  unplaced,
  people,
  markOf,
  selection: { panel, selected, selectOnMap, showInList },
}: {
  places: readonly PeoplePlace<Mapped>[];
  /** How many Dwellings on the list have no coordinates. */
  unplacedDwellings: number;
  /** What is said of those the map could not place, if anyone: an `Unplaced`. */
  unplaced: ReactNode;
  /** The page of the list on screen: whom it names, the map can name. */
  people: readonly { personKey: string; fullName: string }[];
  markOf: (person: Mapped) => PinMark;
  selection: MapSelection;
}) {
  const nameOf = (key: string) => people.find(({ personKey }) => personKey === key)?.fullName;
  const place = places.find((each) =>
    each.people.some(({ personKey }) => personKey === selected?.personKey),
  );
  const name = selected && nameOf(selected.personKey);
  return (
    <CompanionMap
      ref={panel}
      basemap={useBoundaryBasemap()}
      places={places.map(({ placeKey, latitude, longitude, people }) => {
        const marked = people.map((person) => ({ person, mark: markOf(person) }));
        return {
          key: placeKey,
          position: { latitude, longitude },
          room: roomOf(marked.map(({ mark }) => mark)),
          pin: (
            <DwellingPin
              people={marked}
              nameOf={nameOf}
              selected={selected?.personKey}
              onSelect={selectOnMap}
            />
          ),
        };
      })}
      dwellings={places.length + unplacedDwellings}
      selected={selected && place && { who: selected.personKey, placeKey: place.placeKey, name }}
    >
      {unplaced}
      {selected !== undefined && (
        // Beside the map, their row says it by itself, while it is on the page shown.
        <div className={`border-t border-line p-3.5 ${name === undefined ? '' : 'beside:hidden'}`}>
          <button
            type="button"
            onClick={showInList}
            className={`${secondaryButtonClass} h-auto min-h-11 w-full py-2 break-words sm:h-auto`}
          >
            ดู {name ?? 'คนที่เลือก'} ในรายชื่อ
          </button>
        </div>
      )}
    </CompanionMap>
  );
}

/** Under the map: who is still on the list though the map has nowhere to put them. */
export const Unplaced = ({ children }: { children: ReactNode }) => (
  <div className="border-t border-line px-3.5 py-2.5 text-sm text-pretty text-dq tabular-nums">
    {children}
    <p>ยังอยู่ในรายชื่อ แต่วางบนแผนที่ไม่ได้</p>
  </div>
);

/** One Dwelling: where each on the list who lives there stands, with their order number if they have one. */
function DwellingPin({
  people,
  nameOf,
  selected,
  onSelect,
}: {
  people: readonly { person: PersonOnMap; mark: PinMark }[];
  nameOf: (personKey: string) => string | undefined;
  selected: string | undefined;
  onSelect: (person: PersonOnMap) => void;
}) {
  const holdsSelected = people.some(({ person }) => person.personKey === selected);
  return (
    <div
      {...(people.length > 1 ? { role: 'group', 'aria-label': `บ้านที่มี ${people.length} คน` } : {})}
      style={{ gridTemplateColumns: `repeat(${Math.min(people.length, PIN_COLUMNS)}, auto)` }}
      className={`grid w-max rounded-2xl border-[1.5px] bg-card p-px max-sm:gap-y-5 ${holdsSelected ? selectedRingClass : 'border-ink'}`}
    >
      {people.map(({ person, mark: { glyph, state, orderNumber = null } }) => {
        const { personKey } = person;
        return (
          <button
            key={personKey}
            type="button"
            aria-pressed={personKey === selected}
            aria-label={[orderNumber !== null && `ลำดับ ${orderNumber}`, nameOf(personKey), state]
              .filter(Boolean)
              .join(' ')}
            onClick={() => onSelect(person)}
            // On a phone it takes a press 44px tall, though the pin is drawn no larger.
            className={`relative flex h-6 min-w-6 items-center justify-center gap-1 rounded-full px-[5px] text-label font-bold text-ink tabular-nums hover:bg-soft max-sm:min-w-11 max-sm:before:absolute max-sm:before:inset-x-0 max-sm:before:-inset-y-2.5 aria-pressed:bg-module aria-pressed:text-white aria-pressed:[&_svg]:text-white ${focusRing}`}
          >
            {glyph}
            {orderNumber}
          </button>
        );
      })}
    </div>
  );
}
/** How many people a pin holds side by side before it goes on in a new row. */
const PIN_COLUMNS = 3;

/** The room a pin takes, by the sizes its classes above give it at a phone's 44px targets, so that no two can be pressed for each other. */
const roomOf = (marks: readonly PinMark[]) => {
  const digits = Math.max(...marks.map(({ orderNumber }) => String(orderNumber ?? '').length));
  return {
    width: Math.min(marks.length, PIN_COLUMNS) * Math.max(44, 30 + 8 * digits) + 6,
    height: Math.ceil(marks.length / PIN_COLUMNS) * 44,
  };
};
