import { momentOf, type MomentDraft, type MomentPart } from '@/lib/moment-draft';
import { effectiveText } from '@/lib/recorded-by';
import { thaiCalendarDateAt } from '@/lib/thai-date';

/** What a choice left unmade is told. */
export const NOT_CHOSEN = 'ยังไม่ได้เลือก';

/** The earliest something in an episode may take effect, and what that moment was. */
export interface NotBefore {
  instant: string;
  /** What happened then, as "ต้องไม่ก่อน…" ends: "ยืนยันเหตุการณ์". */
  what: string;
}

/** The Effective Time as typed, never after now nor before it may be; the server decides again. */
export function effectiveOf(
  { at, timed }: { at: MomentDraft; timed: boolean },
  notBefore: NotBefore | undefined,
  now: number,
): { effectiveAt?: string } | { problems: Partial<Record<MomentPart, string>> } {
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
