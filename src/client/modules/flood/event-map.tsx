import { NotRecorded } from '@/components/shell/data-quality-tag';
import { focusRing, secondaryButtonClass } from '@/components/shell/form-controls';
import { selectedRingClass } from '@/components/shell/selection-mark';
import { useBoundaryBasemap } from '@/features/map/boundary-basemap';
import { CompanionMap } from '@/features/map/companion-map';
import type { EventListPage, MappedPerson } from './flood-queries';
import { StatusGlyph } from './status-glyph';
import { STATUS_WORD } from './status-labels';
import type { MapSelection } from './use-map-selection';

const countFormat = new Intl.NumberFormat('th-TH');

/**
 * The map beside a Flood Event's list: every Dwelling on it that has coordinates (Spec #2
 * stories 60–66). What is chosen here is marked in the list and never keeps the list to anything.
 */
export function EventMap({
  map: { places, unplaced },
  people,
  selection: { panel, selected, selectOnMap, showInList },
}: {
  map: EventListPage['map'];
  /** The page of the list on screen: whom it names, the map can name (story 66). */
  people: EventListPage['people'];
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
      places={places.map(({ placeKey, latitude, longitude, people }) => ({
        key: placeKey,
        position: { latitude, longitude },
        room: roomOf(people),
        pin: (
          <DwellingPin
            people={people}
            nameOf={nameOf}
            selected={selected?.personKey}
            onSelect={selectOnMap}
          />
        ),
      }))}
      dwellings={places.length + unplaced.dwellings}
      selected={selected && place && { who: selected.personKey, placeKey: place.placeKey, name }}
    >
      {unplaced.dwellings > 0 && (
        <div className="border-t border-line px-3.5 py-2.5 text-sm text-pretty text-mute tabular-nums">
          <p>
            <NotRecorded>{countFormat.format(unplaced.dwellings)} หลังไม่มีพิกัด</NotRecorded>
            {unplaced.orderNumbers.length > 0 && ` (ลำดับ ${runsOf(unplaced.orderNumbers)})`}
          </p>
          <p>ยังอยู่ในรายชื่อ แต่วางบนแผนที่ไม่ได้</p>
        </div>
      )}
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

/** One Dwelling: the status and order number of each on the list who lives there (story 62). */
function DwellingPin({
  people,
  nameOf,
  selected,
  onSelect,
}: {
  people: readonly MappedPerson[];
  nameOf: (personKey: string) => string | undefined;
  selected: string | undefined;
  onSelect: (person: MappedPerson) => void;
}) {
  const holdsSelected = people.some(({ personKey }) => personKey === selected);
  return (
    <div
      {...(people.length > 1 ? { role: 'group', 'aria-label': `บ้านที่มี ${people.length} คน` } : {})}
      style={{ gridTemplateColumns: `repeat(${Math.min(people.length, PIN_COLUMNS)}, auto)` }}
      className={`grid w-max rounded-2xl border-[1.5px] bg-card p-px max-sm:gap-y-5 ${holdsSelected ? selectedRingClass : 'border-ink'}`}
    >
      {people.map((person) => {
        const { personKey, orderNumber, status } = person;
        return (
          <button
            key={personKey}
            type="button"
            aria-pressed={personKey === selected}
            aria-label={[
              orderNumber !== null && `ลำดับ ${orderNumber}`,
              nameOf(personKey),
              STATUS_WORD[status],
            ]
              .filter(Boolean)
              .join(' ')}
            onClick={() => onSelect(person)}
            // On a phone it takes a press 44px tall, though the pin is drawn no larger.
            className={`relative flex h-6 min-w-6 items-center justify-center gap-1 rounded-full px-[5px] text-label font-bold text-ink tabular-nums hover:bg-soft max-sm:min-w-11 max-sm:before:absolute max-sm:before:inset-x-0 max-sm:before:-inset-y-2.5 aria-pressed:bg-flood aria-pressed:text-white aria-pressed:[&_svg]:text-white ${focusRing}`}
          >
            <StatusGlyph status={status} />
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
const roomOf = (people: readonly MappedPerson[]) => {
  const digits = Math.max(...people.map(({ orderNumber }) => String(orderNumber ?? '').length));
  return {
    width: Math.min(people.length, PIN_COLUMNS) * Math.max(44, 30 + 8 * digits) + 6,
    height: Math.ceil(people.length / PIN_COLUMNS) * 44,
  };
};

/** Order numbers in words short enough to read: three or more in a row as one run, "4, 18–27". */
function runsOf(numbers: readonly number[]): string {
  const runs: number[][] = [];
  for (const number of numbers) {
    const run = runs.at(-1);
    if (run?.at(-1) === number - 1) run.push(number);
    else runs.push([number]);
  }
  return runs
    .flatMap((run) => (run.length > 2 ? [`${run[0]}–${run.at(-1)}`] : run.map(String)))
    .join(', ');
}
