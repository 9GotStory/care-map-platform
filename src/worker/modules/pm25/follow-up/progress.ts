import { FOLLOW_UP_STATES, type FollowUpState } from '@shared/schemas/pm25-follow-up';
import { byUnitName, unitKeyOf, type PrimaryResponsibleUnit } from '../../registry/public-contract';
import type { ListMember } from './follow-up-list';

/** How far one unit has come with its people, or the district with those Unassigned. */
export interface UnitProgress {
  unit: PrimaryResponsibleUnit;
  /** Its people in the area by state. "Not yet followed up" is never folded into another figure (story 30). */
  inArea: Record<FollowUpState, number>;
  /** Its people who may be there, since their Primary Residence is not recorded: in no count above. */
  withoutResidence: number;
}

/** Progress by unit (Spec #3 story 29): each unit by name, then those Unassigned. */
export function progressOf(members: readonly ListMember[]): UnitProgress[] {
  const byUnit = new Map<string, UnitProgress>();
  for (const { responsibleUnit: unit, dwelling, followUp } of members) {
    const key = unitKeyOf(unit);
    const progress = byUnit.get(key) ?? {
      unit,
      inArea: Object.fromEntries(FOLLOW_UP_STATES.map((state) => [state, 0])) as Record<
        FollowUpState,
        number
      >,
      withoutResidence: 0,
    };
    if (dwelling === null) progress.withoutResidence += 1;
    else progress.inArea[followUp.state] += 1;
    byUnit.set(key, progress);
  }
  return [...byUnit.values()].sort((a, b) => byUnitName(a.unit, b.unit));
}
