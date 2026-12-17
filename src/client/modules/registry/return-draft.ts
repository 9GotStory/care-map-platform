import { dateOf } from '@/lib/date-draft';
import {
  VULNERABILITY_GROUPS,
  type DependencyLevel,
  type VulnerabilityGroup,
} from '@shared/modules/adl-criteria';
import type { ReturnToActive } from '@shared/schemas/registration-status';
import {
  ADL_FIELD_LABEL,
  adlAssessmentOf,
  emptyAdlDraft,
  groupChangesOf,
  levelOfDraft,
  type AdlDraft,
  type AdlField,
} from './adl-draft';
import {
  DWELLING_FIELD_LABEL,
  dwellingChoiceOf,
  EMPTY_DWELLING,
  type DwellingDraft,
  type DwellingField,
} from './dwelling-draft';
import type { PersonView } from './people-queries';
import { FIELD_LABEL, NOT_CHOSEN, responsibleUnitOf } from './registration-draft';
import {
  emptyStatusDraft,
  statusChangeOf,
  type StatusDraft,
  type StatusField,
} from './status-draft';

/** The form as typed: when and why, then whatever of a registration's conditions ended. */
export interface ReturnDraft extends StatusDraft {
  home: 'last' | 'other' | '';
  dwelling: DwellingDraft;
  responsibleUnit: string;
  /** Whether a new ADL Assessment comes with it, where the last one would do. */
  assessment: 'last' | 'new';
  adl: AdlDraft;
}

export const RETURN_FIELD_LABEL = {
  on: 'วันที่กลับเข้าทะเบียน',
  reason: 'เหตุผล',
  home: 'ที่อยู่ตอนนี้',
  ...DWELLING_FIELD_LABEL,
  responsibleUnit: FIELD_LABEL.responsibleUnit,
  ...ADL_FIELD_LABEL,
} as const satisfies Record<
  StatusField | 'home' | DwellingField | 'responsibleUnit' | AdlField,
  string
>;

export type ReturnField = keyof typeof RETURN_FIELD_LABEL;

/** What the return still needs, read off the Person: what never ended is not asked for. */
export interface ReturnNeeds {
  home: boolean;
  /** The address they last lived at, when there is one to return to. */
  lastAddress: PersonView['residenceHistory']['earlier'][number]['address'] | undefined;
  unit: boolean;
  /** Whether the last assessment, or a Module's temporary reason, explains the registration. */
  explained: boolean;
}

const placesInGroup = (level: DependencyLevel) =>
  VULNERABILITY_GROUPS.some((group) => group === level);

export const returnNeedsOf = (person: PersonView): ReturnNeeds => ({
  home: person.dwelling === null,
  lastAddress: person.residenceHistory.earlier[0]?.address,
  unit: person.responsibleUnit.kind !== 'unit',
  explained:
    person.temporaryReasonStands ||
    (person.adl.state === 'assessed' && placesInGroup(person.adl.level)),
});

export const emptyReturn = (now: number, needs: ReturnNeeds): ReturnDraft => ({
  ...emptyStatusDraft(now),
  // Without one to return to, only another address is left to state.
  home: needs.lastAddress ? '' : 'other',
  dwelling: EMPTY_DWELLING,
  responsibleUnit: '',
  assessment: needs.explained ? 'last' : 'new',
  adl: emptyAdlDraft(now),
});

/** The return a draft makes, or what stops each field from being saved; the server decides again. */
export function returnOf(
  draft: ReturnDraft,
  needs: ReturnNeeds,
  today: string,
  inactiveSince: string | undefined,
): { returning: ReturnToActive } | { problems: { field: ReturnField; message: string }[] } {
  const problems: { field: ReturnField; message: string }[] = [];
  const problem = (field: ReturnField, message: string) => {
    problems.push({ field, message });
    return undefined;
  };
  const change = statusChangeOf(draft, {
    today,
    notBefore: inactiveSince ? { day: inactiveSince, what: 'สถานะปัจจุบันเริ่มมีผล' } : undefined,
  });
  if ('problems' in change) problems.push(...change.problems);

  let dwelling: ReturnToActive['dwelling'];
  if (needs.home) {
    if (draft.home === '') problem('home', NOT_CHOSEN);
    else if (draft.home === 'last') dwelling = { lastLivedAt: true };
    else dwelling = dwellingChoiceOf(draft.dwelling, problem);
  }
  if (needs.unit && draft.responsibleUnit === '') problem('responsibleUnit', NOT_CHOSEN);
  const recorded = draft.assessment === 'new' ? adlAssessmentOf(draft.adl, today) : undefined;
  if (recorded && 'problems' in recorded) problems.push(...recorded.problems);

  if (problems.length > 0 || 'problems' in change) return { problems };
  return {
    returning: {
      returnedOn: change.on,
      reason: change.reason,
      ...(dwelling && { dwelling }),
      ...(needs.unit && { responsibleUnit: responsibleUnitOf(draft.responsibleUnit) }),
      ...(recorded && 'assessment' in recorded && { adl: recorded.assessment }),
    },
  };
}

/** What the return does to the memberships, and whether anything then explains the registration. */
export interface ReturnOutcome {
  explained: boolean;
  begins: VulnerabilityGroup[];
  ends: VulnerabilityGroup[];
}

/** That outcome as the draft stands, said before it is saved; undefined while no score is typed. */
export function returnOutcomeOf(draft: ReturnDraft, person: PersonView): ReturnOutcome | undefined {
  const last = person.adl.state === 'assessed' ? person.adl : undefined;
  let level = last?.level;
  if (draft.assessment === 'new') {
    const typed = levelOfDraft(draft.adl);
    if (typed === undefined) return undefined;
    const carried = dateOf(draft.adl.carriedOutOn);
    // One carried out before the last one only joins the history.
    if (!last || !('date' in carried) || carried.date >= last.carriedOutOn) level = typed;
  }
  const { begins, ends } = level
    ? groupChangesOf(
        level,
        person.memberships.current.map(({ vulnerabilityGroup }) => vulnerabilityGroup),
      )
    : { begins: [], ends: [] };
  return {
    explained: person.temporaryReasonStands || (level !== undefined && placesInGroup(level)),
    begins,
    ends,
  };
}
