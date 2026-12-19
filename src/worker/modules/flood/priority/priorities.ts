import type { CalculatedPriority } from '@shared/schemas/evacuation-priority';
import { batchesOf, byPerson, type ListReader } from '../../registry/public-contract';
import type { PriorityCriteria } from './criteria';
import { calculatePriority } from './evacuation-priority';

/**
 * The Evacuation Priority of each of these Persons, worked out afresh from what the registry
 * holds now, so that it follows every change of its inputs (Spec #2, Domain model). Someone
 * the registry no longer answers for is left out, as the list leaves them out.
 */
export async function prioritiesOf(
  { registry, context }: ListReader,
  personIds: readonly string[],
  criteria: PriorityCriteria | undefined,
): Promise<Map<string, CalculatedPriority>> {
  const priorities = new Map<string, CalculatedPriority>();
  if (!criteria) {
    for (const personId of personIds) priorities.set(personId, calculatePriority(undefined, NONE));
    return priorities;
  }
  for (const batch of batchesOf(personIds)) {
    const query = { personIds: batch };
    const [summaries, contacts] = await Promise.all([
      registry.personSummaries(context, query).then(byPerson),
      registry.careNetworkContact(context, query).then(byPerson),
    ]);
    for (const personId of batch) {
      const summary = summaries.get(personId);
      const contact = contacts.get(personId);
      if (!summary || !contact) continue;
      const { medicalDeviceDependency, adl } = summary;
      priorities.set(
        personId,
        calculatePriority(criteria, { medicalDeviceDependency, adl, caregiver: contact.caregiver }),
      );
    }
  }
  return priorities;
}

/** With no criteria, no fact is read: none is weighed. */
const NONE = {
  medicalDeviceDependency: { state: 'not_recorded' },
  adl: { state: 'not_assessed' },
  caregiver: { state: 'not_recorded' },
} as const;
