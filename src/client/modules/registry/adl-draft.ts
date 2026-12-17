import { type DateDraft, dateOf, NOT_ENTERED, todayDraft } from '@/lib/date-draft';
import {
  CURRENT_ADL_CRITERIA,
  VULNERABILITY_GROUPS,
  type DependencyLevel,
  type VulnerabilityGroup,
} from '@shared/modules/adl-criteria';
import type { AdlDataSource, RecordAdlAssessment } from '@shared/schemas/adl';
import { DEPENDENCY_LEVEL_LABEL } from './people-labels';
import { adlScoreOf } from './registration-draft';

/** The record form as typed: the score, the day, who assessed and where it came from. */
export interface AdlDraft {
  score: string;
  carriedOutOn: DateDraft;
  assessorKind: 'account' | 'named';
  assessorName: string;
  dataSource: AdlDataSource | '';
}

export const ADL_FIELD_LABEL = {
  score: 'คะแนน ADL รวม',
  carriedOutOn: 'วันที่ประเมิน',
  assessorKind: 'ผู้ประเมิน',
  assessorName: 'ชื่อผู้ประเมิน',
  dataSource: 'แหล่งข้อมูล',
} as const;

export type AdlField = keyof typeof ADL_FIELD_LABEL;

/** A new form: carried out today by the one recording it, which they change when it was not. */
export const emptyAdlDraft = (now: number): AdlDraft => ({
  score: '',
  carriedOutOn: todayDraft(now),
  assessorKind: 'account',
  assessorName: '',
  dataSource: '',
});

/** The Dependency Level the typed score gives under the criteria in force, when it is a score. */
export function levelOfDraft(draft: AdlDraft): DependencyLevel | undefined {
  const score = adlScoreOf(draft.score);
  return score === undefined ? undefined : CURRENT_ADL_CRITERIA.levelOf(score);
}

/** The assessment a draft makes, or what stops each field from being saved; the server decides again. */
export function adlAssessmentOf(
  draft: AdlDraft,
  today: string,
): { assessment: RecordAdlAssessment } | { problems: { field: AdlField; message: string }[] } {
  const problems: { field: AdlField; message: string }[] = [];
  const problem = (field: AdlField, message: string) => {
    problems.push({ field, message });
    return undefined;
  };
  const totalScore =
    adlScoreOf(draft.score) ??
    problem('score', draft.score.trim() === '' ? NOT_ENTERED : 'ต้องเป็นตัวเลข 0–20');
  const carried = dateOf(draft.carriedOutOn);
  let carriedOutOn = 'date' in carried ? carried.date : problem('carriedOutOn', carried.problem);
  if (carriedOutOn && carriedOutOn > today) {
    carriedOutOn = problem('carriedOutOn', 'ต้องไม่เลยวันนี้');
  }
  const name = draft.assessorName.trim();
  if (draft.assessorKind === 'named' && name === '') problem('assessorName', NOT_ENTERED);
  if (draft.dataSource === '') problem('dataSource', 'ยังไม่ได้เลือก');
  if (problems.length > 0 || totalScore === undefined || !carriedOutOn || draft.dataSource === '') {
    return { problems };
  }
  return {
    assessment: {
      totalScore,
      carriedOutOn,
      assessor: draft.assessorKind === 'named' ? { kind: 'named', name } : { kind: 'account' },
      dataSource: draft.dataSource,
      criteriaVersion: CURRENT_ADL_CRITERIA.version,
    },
  };
}

/** The groups a level begins and ends, from those in effect (ADR-0005). */
export const groupChangesOf = (
  level: DependencyLevel,
  inEffect: readonly VulnerabilityGroup[],
): { begins: VulnerabilityGroup[]; ends: VulnerabilityGroup[] } => ({
  begins: VULNERABILITY_GROUPS.filter((group) => group === level && !inEffect.includes(group)),
  ends: VULNERABILITY_GROUPS.filter((group) => group !== level && inEffect.includes(group)),
});

/** The same changes in words, joined as one line; empty when nothing changes. */
export const groupChangesText = ({
  begins,
  ends,
}: {
  begins: readonly VulnerabilityGroup[];
  ends: readonly VulnerabilityGroup[];
}): string =>
  [
    ...begins.map((group) => `เริ่มกลุ่ม${DEPENDENCY_LEVEL_LABEL[group]}`),
    ...ends.map((group) => `สิ้นสุดกลุ่ม${DEPENDENCY_LEVEL_LABEL[group]}`),
  ].join(' · ');

/** What saving would do to the Bed-bound and Home-bound memberships. */
export type AdlConsequence =
  | { kind: 'joins-history'; currentOn: string }
  | { kind: 'changes'; begins: VulnerabilityGroup[]; ends: VulnerabilityGroup[] };

/**
 * What a new assessment would change, said before it is saved (brief §3): one
 * carried out before the Current Assessment only joins the history; otherwise the
 * memberships follow its level. The server works it out again when it saves.
 */
export function adlConsequenceOf(
  level: DependencyLevel,
  carriedOutOn: string | undefined,
  current: { carriedOutOn: string } | null,
  inEffect: readonly VulnerabilityGroup[],
): AdlConsequence {
  if (current && carriedOutOn && carriedOutOn < current.carriedOutOn) {
    return { kind: 'joins-history', currentOn: current.carriedOutOn };
  }
  return { kind: 'changes', ...groupChangesOf(level, inEffect) };
}
