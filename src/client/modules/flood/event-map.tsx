import { NotRecorded } from '@/components/shell/data-quality-tag';
import { PeopleMap, Unplaced } from '@/features/map/people-map';
import type { MapSelection } from '@/features/map/use-map-selection';
import type { EventListPage } from './flood-queries';
import { StatusGlyph } from './status-glyph';
import { STATUS_WORD } from './status-labels';

const countFormat = new Intl.NumberFormat('th-TH');

/** The map beside a Flood Event's list: the same people, order numbers and statuses (Spec #2 stories 60–66). */
export function EventMap({
  map: { places, unplaced },
  people,
  selection,
}: {
  map: EventListPage['map'];
  people: EventListPage['people'];
  selection: MapSelection;
}) {
  return (
    <PeopleMap
      places={places}
      people={people}
      selection={selection}
      markOf={({ orderNumber, status }) => ({
        orderNumber,
        state: STATUS_WORD[status],
        glyph: <StatusGlyph status={status} />,
      })}
      unplacedDwellings={unplaced.dwellings}
      unplaced={
        unplaced.dwellings > 0 && (
          <Unplaced>
            <p>
              <NotRecorded>{countFormat.format(unplaced.dwellings)} หลังไม่มีพิกัด</NotRecorded>
              {unplaced.orderNumbers.length > 0 && ` (ลำดับ ${runsOf(unplaced.orderNumbers)})`}
            </p>
          </Unplaced>
        )
      }
    />
  );
}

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
