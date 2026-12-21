import type { FollowUpOptions } from './follow-up-record-queries';
import type { Monitoring } from './monitoring-queries';

/** One follow-up in a Person's history, as their PM2.5 section gives it. */
export type FollowUpEntry = Monitoring['followUps'][number];
/** What a follow-up holds: how it went and what was done, as a correction replaces it too. */
export type FollowUpDone = Pick<
  FollowUpEntry,
  'channel' | 'result' | 'advice' | 'measures' | 'screening'
>;

/** Words for the codes a follow-up keeps, from the lists in force; a code they no longer hold is shown as kept. */
export interface Wording {
  advice: (code: string) => string;
  measure: (code: string) => string;
  outcome: (code: string) => string;
  item: (version: string, code: string) => string;
}

export function wordingOf(options: FollowUpOptions | undefined): Wording {
  const from =
    (offered: readonly { code: string; label: string }[] | undefined) => (code: string) =>
      offered?.find((option) => option.code === code)?.label ?? code;
  return {
    advice: from(options?.advice),
    measure: from(options?.measures),
    outcome: from(options?.referralOutcomes),
    item: (version, code) =>
      (options?.screening?.version === version
        ? options.screening.items.find((item) => item.code === code)?.label
        : undefined) ?? code,
  };
}

/** Where a referral sent the Person, in words. */
export const destinationText = ({
  destination,
}: Pick<NonNullable<FollowUpEntry['referral']>, 'destination'>) =>
  destination.kind === 'other'
    ? (destination.description ?? 'ที่อื่น')
    : (destination.name ?? 'หน่วยบริการที่ไม่พบในข้อมูลหลักแล้ว');
