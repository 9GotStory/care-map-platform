import type {
  AuthorizationContext,
  ProtectedField,
} from '../../../platform/authorization/authorization';
import { CONTRACT_LIMIT, type RegistryContract } from '../../registry/public-contract';
import { enrolledAmong } from '../enrollment/enrollment-repository';

/**
 * Who and what an area holds, as counts (Spec #2 story 2). What is not known has a count
 * of its own, so none of them reads as "nobody at risk".
 */
export interface AreaPreview {
  /** Everyone the registry holds as living in the area now. */
  people: number;
  enrolled: { people: number; dwellings: number };
  dwellingsNotAssessed: number;
  unassigned: number;
  medicalDevice: { dependent: number; notRecorded: number };
}

/** The protected fields the counts are read from, never who anybody is (ADR-0010). */
export const PREVIEW_FIELDS: readonly ProtectedField[] = ['residence', 'health', 'care'];

/** Counts the people living in these villages, read from the registry a page at a time. */
export async function previewArea(
  db: D1Database,
  registry: RegistryContract,
  context: AuthorizationContext,
  villageCodes: readonly string[],
): Promise<AreaPreview> {
  const dwellings = new Set<string>();
  const enrolledDwellings = new Set<string>();
  const counted = { people: 0, enrolled: 0, unassigned: 0, dependent: 0, notRecorded: 0 };
  for (let number = 1, hasMore = true; hasMore; number += 1) {
    const page = await registry.personsByArea(context, {
      villageCodes,
      page: { number, size: CONTRACT_LIMIT },
    });
    hasMore = page.hasMore;
    const batch = { personIds: page.personIds };
    const [dependencies, homes, units, enrolled] = await Promise.all([
      registry.medicalDeviceDependencies(context, batch),
      registry.dwellings(context, batch),
      registry.responsibleUnits(context, batch),
      enrolledAmong(db, page.personIds),
    ]);
    const devices = dependencies.map(
      ({ medicalDeviceDependency }) => medicalDeviceDependency.state,
    );
    counted.people += page.personIds.length;
    counted.enrolled += enrolled.size;
    counted.dependent += devices.filter((state) => state === 'recorded').length;
    counted.notRecorded += devices.filter((state) => state === 'not_recorded').length;
    counted.unassigned += units.filter((unit) => unit.responsibleUnit.kind === 'unassigned').length;
    for (const { personId, dwellingId } of homes) {
      dwellings.add(dwellingId);
      if (enrolled.has(personId)) enrolledDwellings.add(dwellingId);
    }
  }
  const { people, enrolled, unassigned, dependent, notRecorded } = counted;
  return {
    people,
    enrolled: { people: enrolled, dwellings: enrolledDwellings.size },
    // No Flood Exposure Assessment can be recorded yet (#39), so no Dwelling is assessed.
    dwellingsNotAssessed: dwellings.size,
    unassigned,
    medicalDevice: { dependent, notRecorded },
  };
}
