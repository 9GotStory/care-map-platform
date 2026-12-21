import type {
  FollowUpChannel,
  FollowUpResult,
  RecordFollowUp,
  ScreeningAnswer,
} from '@shared/schemas/pm25-follow-up';
import { NOT_ENTERED } from '@/lib/date-draft';
import { momentNow, momentOf, type MomentDraft } from '@/lib/moment-draft';
import { effectiveText } from '@/lib/recorded-by';
import { thaiCalendarDateAt } from '@/lib/thai-date';

/** Where a follow-up sent the Person, as chosen: nowhere, a unit of master data, or elsewhere. */
export type ReferralChoice = 'none' | 'service_unit' | 'other';

/** A follow-up panel as filled in. What a reached follow-up holds is kept while unreachable is tried. */
export interface FollowUpDraft {
  channel: FollowUpChannel | '';
  result: FollowUpResult | '';
  advice: string[];
  measures: string[];
  /** Each Warning-sign Screening item answered so far, by its code. */
  answers: Record<string, ScreeningAnswer>;
  referral: ReferralChoice;
  /** The Service Unit chosen as the destination, by its ID. */
  destination: string;
  /** Where else, in words. */
  description: string;
  at: MomentDraft;
  /** Whether the time was changed: if not, the server decides it as the follow-up is saved. */
  timed: boolean;
}

export const emptyFollowUpDraft = (now: number): FollowUpDraft => ({
  channel: '',
  result: '',
  advice: [],
  measures: [],
  answers: {},
  referral: 'none',
  destination: '',
  description: '',
  at: momentNow(now),
  timed: false,
});

export type FollowUpField =
  'channel' | 'result' | 'screening' | 'destination' | 'description' | 'on' | 'time';
export type FollowUpProblems = Partial<Record<FollowUpField, string>>;

/** A follow-up's values, before what names it. */
type Distribute<U> = U extends unknown ? Omit<U, 'record' | 'person'> : never;
export type FollowUpValues = Distribute<RecordFollowUp>;

/** The Warning-sign Screening in force, as far as a draft is checked against it. */
export interface ScreeningInForce {
  version: string;
  items: readonly { code: string }[];
}

/** The earliest a follow-up may take effect, and what that moment was. */
export interface NotBefore {
  instant: string;
  /** What happened then, as "ต้องไม่ก่อน…" ends: "ยืนยันเหตุการณ์". */
  what: string;
}

export const NOT_CHOSEN = 'ยังไม่ได้เลือก';

/** The Effective Time as typed, never after now nor before it may be; the server decides again. */
export function effectiveOf(
  { at, timed }: Pick<FollowUpDraft, 'at' | 'timed'>,
  notBefore: NotBefore | undefined,
  now: number,
): { effectiveAt?: string } | { problems: FollowUpProblems } {
  if (!timed) return {};
  const moment = momentOf(at, now);
  if ('problems' in moment) {
    return {
      problems: Object.fromEntries(moment.problems.map(({ part, message }) => [part, message])),
    };
  }
  // Where the earliest is not known here, the server says.
  if (notBefore === undefined) return { effectiveAt: moment.instant };
  const [on, start] = [Date.parse(moment.instant), Date.parse(notBefore.instant)];
  if (on >= start) return { effectiveAt: moment.instant };
  const part = thaiCalendarDateAt(on) < thaiCalendarDateAt(start) ? 'on' : 'time';
  return {
    problems: {
      [part]: `ต้องไม่ก่อน${notBefore.what} ${effectiveText(notBefore.instant, now)}\u00a0น.`,
    },
  };
}

/** What a reached follow-up holds besides how and when, or what is still missing. */
function reachedOf(
  draft: FollowUpDraft,
  screening: ScreeningInForce | null,
):
  | {
      reached: Omit<
        Extract<FollowUpValues, { result: 'reached' }>,
        'channel' | 'result' | 'effectiveAt'
      >;
    }
  | { problems: FollowUpProblems } {
  const problems: FollowUpProblems = {};
  const answered = screening?.items.flatMap(({ code }) => {
    const answer = draft.answers[code];
    return answer ? [{ item: code, answer }] : [];
  });
  if (screening && answered?.length !== screening.items.length) {
    problems.screening = 'ตอบให้ครบทุกข้อ';
  }
  let referral: Extract<FollowUpValues, { result: 'reached' }>['referral'];
  if (draft.referral === 'service_unit') {
    if (draft.destination === '') problems.destination = NOT_CHOSEN;
    else referral = { kind: 'service_unit', serviceUnitId: draft.destination };
  } else if (draft.referral === 'other') {
    const description = draft.description.trim();
    if (description === '') problems.description = NOT_ENTERED;
    else referral = { kind: 'other', description };
  }
  if (Object.keys(problems).length > 0) return { problems };
  return {
    reached: {
      advice: draft.advice,
      measures: draft.measures,
      ...(screening &&
        answered && { screening: { version: screening.version, answers: answered } }),
      ...(referral && { referral }),
    },
  };
}

/** The follow-up a draft makes, or what stops each field. */
export function followUpOf(
  draft: FollowUpDraft,
  {
    screening,
    notBefore,
    now,
  }: { screening: ScreeningInForce | null; notBefore?: NotBefore; now: number },
): { values: FollowUpValues } | { problems: FollowUpProblems } {
  const problems: FollowUpProblems = {};
  if (draft.channel === '') problems.channel = NOT_CHOSEN;
  if (draft.result === '') problems.result = NOT_CHOSEN;
  const effective = effectiveOf(draft, notBefore, now);
  if ('problems' in effective) Object.assign(problems, effective.problems);
  const reached = draft.result === 'reached' ? reachedOf(draft, screening) : undefined;
  if (reached && 'problems' in reached) Object.assign(problems, reached.problems);
  if (Object.keys(problems).length > 0 || draft.channel === '' || 'problems' in effective) {
    return { problems };
  }
  const { channel } = draft;
  const { effectiveAt } = effective;
  const when = effectiveAt === undefined ? {} : { effectiveAt };
  if (reached && 'reached' in reached) {
    return { values: { channel, result: 'reached', ...reached.reached, ...when } };
  }
  return { values: { channel, result: 'unreachable', ...when } };
}
