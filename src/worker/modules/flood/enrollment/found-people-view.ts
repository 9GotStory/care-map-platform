import type { PossibleDuplicates } from '@shared/schemas/person';
import type { Handles } from '../../../platform/handles/handles';
import { byPerson, type ListReader } from '../../registry/public-contract';

/**
 * The Persons in reach who may be the one found, as the registry's own search shows them: who
 * they are, so that whoever registers can tell them from another of the same name.
 */
export async function foundPeopleView(
  { registry, context }: ListReader,
  handles: Handles,
  personIds: readonly string[],
): Promise<PossibleDuplicates['people']> {
  const batch = { personIds };
  const [summaries, dwellings, units] = await Promise.all([
    registry.personSummaries(context, batch).then(byPerson),
    registry.dwellings(context, batch).then(byPerson),
    registry.responsibleUnits(context, batch).then(byPerson),
  ]);
  const people = personIds.map(async (personId) => {
    const summary = summaries.get(personId);
    const responsibleUnit = units.get(personId)?.responsibleUnit;
    // Someone who left the reader's reach between two reads is left out whole.
    if (!summary || !responsibleUnit) return [];
    const { fullName, age, village, registrationStatus, vitalStatus } = summary;
    return [
      {
        handle: await handles.issue('person', personId),
        fullName,
        age,
        houseNumber: dwellings.get(personId)?.houseNumber ?? null,
        village,
        responsibleUnit,
        registrationStatus,
        vitalStatus,
      },
    ];
  });
  return (await Promise.all(people)).flat();
}
