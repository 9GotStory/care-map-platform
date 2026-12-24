import type { EvacuationStatusView } from '@shared/schemas/evacuation-status';
import type { RecordedStamp } from '@shared/schemas/recorded-stamp';
import { displayNamesOf } from '../../../platform/accounts/account-repository';
import { recordedStampOf } from '../../../platform/accounts/recorded-stamp';
import type { ListReader } from '../../registry/public-contract';
import { recordedIdsOf } from '../recorded-ids';
import { currentOf, recordsByPerson, type StatusRecord } from './evacuation-status';
import { listEvacuationLocations, statusRecordsOf } from './status-repository';

const NOTHING_RECORDED: EvacuationStatusView = {
  status: 'not_contacted',
  version: 0,
  recorded: null,
};

/** The status a record holds, with what only that status carries. */
function viewOf(
  record: StatusRecord,
  seen: { version: number; recorded: RecordedStamp },
  locationNames: ReadonlyMap<string, string>,
): EvacuationStatusView {
  const { status, evacuationLocationId } = record;
  switch (status) {
    case 'not_contacted':
    case 'awaiting':
      return { status, ...seen };
    case 'evacuated':
      return {
        status,
        destination:
          evacuationLocationId === null
            ? { kind: 'elsewhere', note: record.elsewhereNote }
            : { kind: 'location', name: locationNames.get(evacuationLocationId) ?? null },
        ...seen,
      };
    case 'staying_in_place':
      return { status, reason: record.stayingReason, ...seen };
    case 'unreachable':
      return { status, note: record.unreachableNote, ...seen };
  }
}

/** Every record of these Persons in this event, whichever Person ID each was made under. */
export const statusHistoryOf = async (
  reader: ListReader,
  eventId: string,
  personIds: readonly string[],
) => statusRecordsOf(reader.db, eventId, await recordedIdsOf(reader, personIds));

/** How each of these Persons stands in the event now; nobody is left out. */
export const statusesOf = async (
  reader: ListReader,
  eventId: string,
  personIds: readonly string[],
) => statusesFrom(reader, await statusHistoryOf(reader, eventId, personIds));

/** How a Person stands by these records of one event, every one of theirs among them. */
export async function statusesFrom(
  { db, registry, context }: ListReader,
  records: readonly StatusRecord[],
): Promise<(personId: string) => EvacuationStatusView> {
  const [names, units, locations] = await Promise.all([
    displayNamesOf(
      db,
      records.map(({ enteredBy }) => enteredBy),
    ),
    registry.serviceUnitNames(context),
    listEvacuationLocations(db),
  ]);
  const locationNames = new Map(locations.map(({ locationId, name }) => [locationId, name]));
  const historyOf = recordsByPerson(records);
  return (personId) => {
    const history = historyOf(personId);
    const current = currentOf(history);
    if (!current) return NOTHING_RECORDED;
    const recorded = recordedStampOf(current, names, units);
    return viewOf(current, { version: history.length, recorded }, locationNames);
  };
}

/** The Evacuation Locations to choose from, each with its village as master data names it now. */
export async function evacuationLocations({ db, registry, context }: ListReader) {
  const [locations, subdistricts] = await Promise.all([
    listEvacuationLocations(db),
    registry.subdistricts(context),
  ]);
  const villages = new Map(
    subdistricts.flatMap((subdistrict) =>
      subdistrict.villages.map(({ code, villageNumber, name }) => [
        code,
        { villageNumber, name, subdistrictName: subdistrict.name },
      ]),
    ),
  );
  return locations.map(({ locationId, name, villageCode }) => ({
    locationId,
    name,
    village: villages.get(villageCode) ?? null,
  }));
}
