import type {
  EvacuationStatus,
  RecordEvacuationStatus,
  StayingReason,
} from '@shared/schemas/evacuation-status';
import { effectiveText } from '@/lib/recorded-by';
import { NOT_ENTERED } from '@/lib/date-draft';
import { thaiCalendarDateAt } from '@/lib/thai-date';
import type { ListedPerson } from './flood-queries';
import { momentNow, momentOf, type MomentDraft } from '@/lib/moment-draft';

/** The choice of a place that is on no list; no Evacuation Location has this for an ID. */
export const ELSEWHERE = '*elsewhere*';

/** The update panel as filled in. What another status would need is kept, in case it is chosen again. */
export interface StatusDraft {
  status: EvacuationStatus | '';
  /** An Evacuation Location's ID, ELSEWHERE, or nothing chosen. */
  place: string;
  where: string;
  reason: StayingReason | '';
  tried: string;
  at: MomentDraft;
  /** Whether the time was changed: if not, it is the server's, as the status is saved. */
  timed: boolean;
}

export const emptyStatusDraft = (
  planned: ListedPerson['plannedEvacuationLocation'],
  now: number,
): StatusDraft => ({
  status: '',
  place: planned?.locationId ?? '',
  where: '',
  reason: '',
  tried: '',
  at: momentNow(now),
  timed: false,
});

export type StatusField = 'status' | 'place' | 'where' | 'reason' | 'tried' | 'on' | 'time';
export type StatusProblems = Partial<Record<StatusField, string>>;

const NOT_CHOSEN = 'ยังไม่ได้เลือก';

/** A union's members, each without what every update carries. */
type Detailed<U = RecordEvacuationStatus> = U extends unknown
  ? Omit<U, 'person' | 'seenVersion' | 'effectiveAt'>
  : never;

/** The status with what it needs, or what is still missing. */
function detailsOf(draft: StatusDraft): { details: Detailed } | { problems: StatusProblems } {
  const { status, place, reason } = draft;
  switch (status) {
    case '':
      return { problems: { status: NOT_CHOSEN } };
    case 'evacuated': {
      if (place === '') return { problems: { place: NOT_CHOSEN } };
      if (place !== ELSEWHERE) {
        return { details: { status, destination: { kind: 'location', locationId: place } } };
      }
      const note = draft.where.trim();
      if (note === '') return { problems: { where: NOT_ENTERED } };
      return { details: { status, destination: { kind: 'elsewhere', note } } };
    }
    case 'staying_in_place':
      if (reason === '') return { problems: { reason: NOT_CHOSEN } };
      return { details: { status, reason } };
    case 'unreachable': {
      const note = draft.tried.trim();
      return { details: note === '' ? { status } : { status, note } };
    }
    default:
      return { details: { status } };
  }
}

/** The Effective Time as typed, never after now nor before the event; the server decides again. */
function effectiveOf(
  { at, timed }: StatusDraft,
  startedAt: string,
  now: number,
): { effectiveAt?: string } | { problems: StatusProblems } {
  if (!timed) return {};
  const moment = momentOf(at, now);
  if ('problems' in moment) {
    return {
      problems: Object.fromEntries(moment.problems.map(({ part, message }) => [part, message])),
    };
  }
  const { instant } = moment;
  const [on, start] = [Date.parse(instant), Date.parse(startedAt)];
  if (on >= start) return { effectiveAt: instant };
  const part = thaiCalendarDateAt(on) < thaiCalendarDateAt(start) ? 'on' : 'time';
  return { problems: { [part]: beforeStart(startedAt, now) } };
}

/** Why a time is too early, with the earliest there is. */
export const beforeStart = (startedAt: string, now: number) =>
  `ต้องไม่ก่อนเหตุการณ์เริ่ม ${effectiveText(startedAt, now)}\u00a0น.`;

/** The update a draft makes, or what stops each field. */
export function updateOf(
  draft: StatusDraft,
  about: Pick<RecordEvacuationStatus, 'person' | 'seenVersion'>,
  startedAt: string,
  now: number,
): { update: RecordEvacuationStatus } | { problems: StatusProblems } {
  const detailed = detailsOf(draft);
  const effective = effectiveOf(draft, startedAt, now);
  if ('problems' in detailed || 'problems' in effective) {
    return {
      problems: {
        ...('problems' in detailed && detailed.problems),
        ...('problems' in effective && effective.problems),
      },
    };
  }
  return { update: { ...about, ...detailed.details, ...effective } };
}
