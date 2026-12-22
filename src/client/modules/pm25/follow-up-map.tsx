import { NotRecorded } from '@/components/shell/data-quality-tag';
import { PeopleMap, Unplaced } from '@/features/map/people-map';
import type { MapSelection } from '@/features/map/use-map-selection';
import { FOLLOW_UP_WORD } from './follow-up-labels';
import type { FollowUpList } from './follow-up-queries';
import { FollowUpGlyph } from './follow-up-stamp';

const countFormat = new Intl.NumberFormat('th-TH');

/**
 * The map beside an episode's follow-up list: the same people and states (Spec #3 story 37).
 * It gives nobody a number, as the list is in no order of urgency (The Nobody Is Due Rule).
 */
export function FollowUpMap({
  read: { map, people, withoutResidence },
  selection,
}: {
  read: FollowUpList;
  selection: MapSelection;
}) {
  return (
    <PeopleMap
      places={map.places}
      people={people}
      selection={selection}
      markOf={({ state }) => ({
        state: FOLLOW_UP_WORD[state],
        glyph: <FollowUpGlyph state={state} />,
      })}
      unplacedDwellings={map.unplacedDwellings}
      unplaced={
        (map.unplacedDwellings > 0 || withoutResidence > 0) && (
          <Unplaced>
            {map.unplacedDwellings > 0 && (
              <p>
                <NotRecorded>{countFormat.format(map.unplacedDwellings)} หลังไม่มีพิกัด</NotRecorded>
              </p>
            )}
            {/* Of them not even the Dwelling is known, so they are in no count of Dwellings. */}
            {withoutResidence > 0 && (
              <p>
                <NotRecorded>{countFormat.format(withoutResidence)} คนไม่ได้บันทึกที่อยู่หลัก</NotRecorded>
              </p>
            )}
          </Unplaced>
        )
      }
    />
  );
}
