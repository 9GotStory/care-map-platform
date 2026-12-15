import type { DeclareFloodEvent, FloodArea } from '@shared/schemas/flood-event';
import { dateOf, NOT_ENTERED, todayDraft, type DateDraft } from '@/lib/date-draft';
import { instantOf, thaiCalendarDateAt, thaiTimeAt } from '@/lib/thai-date';
import type { AreaSubdistrict } from './flood-queries';

/** The declare form as typed. The area is the villages ticked: a whole subdistrict is all of its. */
export interface DeclareDraft {
  name: string;
  startedOn: DateDraft;
  startedTime: string;
  villages: ReadonlySet<string>;
}

export const DECLARE_FIELD_LABEL = {
  name: 'ชื่อเหตุการณ์',
  startedOn: 'วันที่เริ่ม',
  startedTime: 'เวลา',
  area: 'พื้นที่',
} as const;

export type DeclareField = keyof typeof DECLARE_FIELD_LABEL;
export interface DeclareProblem {
  field: DeclareField;
  message: string;
}

/**
 * A time as Thai staff write it, on the 24-hour clock: 20:30, 20.30, or 2030 from a number
 * pad. Typed rather than picked, because a browser's own time field follows its language
 * and may show AM and PM.
 */
function timeOf(text: string): string | undefined {
  const [, hour, minute] = /^(\d{1,2})[:.]?(\d{2})$/.exec(text.trim()) ?? [];
  if (hour === undefined || Number(hour) > 23 || Number(minute) > 59) return undefined;
  return `${hour.padStart(2, '0')}:${minute}`;
}

/** An event starts now unless someone says earlier. */
export const emptyDeclaration = (now: number): DeclareDraft => ({
  name: '',
  startedOn: todayDraft(now),
  startedTime: thaiTimeAt(now),
  villages: new Set(),
});

export const isWhole = ({ villages }: AreaSubdistrict, chosen: ReadonlySet<string>) =>
  villages.length > 0 && villages.every(({ code }) => chosen.has(code));

/** The area as the server takes it, or nothing while no village is chosen. */
export function areaOf(
  subdistricts: readonly AreaSubdistrict[],
  chosen: ReadonlySet<string>,
): FloodArea | undefined {
  const area = {
    subdistrictCodes: subdistricts
      .filter((subdistrict) => isWhole(subdistrict, chosen))
      .map(({ code }) => code),
    villageCodes: subdistricts
      .filter((subdistrict) => !isWhole(subdistrict, chosen))
      .flatMap(({ villages }) => villages.map(({ code }) => code))
      .filter((code) => chosen.has(code)),
  };
  return area.subdistrictCodes.length + area.villageCodes.length > 0 ? area : undefined;
}

/** The declaration a draft makes, or what stops each field; the server decides again. */
export function declarationOf(
  draft: DeclareDraft,
  area: FloodArea | undefined,
  now: number,
): { declaration: DeclareFloodEvent } | { problems: DeclareProblem[] } {
  const problems: DeclareProblem[] = [];
  const name = draft.name.trim();
  if (name === '') problems.push({ field: 'name', message: NOT_ENTERED });
  const day = dateOf(draft.startedOn);
  if ('problem' in day) problems.push({ field: 'startedOn', message: day.problem });
  const time = timeOf(draft.startedTime);
  if (time === undefined) {
    const message =
      draft.startedTime.trim() === '' ? NOT_ENTERED : 'กรอกเป็นเวลา 24 ชั่วโมง เช่น 20:30';
    problems.push({ field: 'startedTime', message });
  }
  const startedAt = 'date' in day && time ? instantOf(day.date, time) : undefined;
  if ('date' in day && startedAt && Date.parse(startedAt) > now) {
    // Today, only the time can be too late; on a later day, the date is.
    problems.push(
      day.date > thaiCalendarDateAt(now)
        ? { field: 'startedOn', message: 'ต้องไม่เลยวันนี้' }
        : { field: 'startedTime', message: 'ต้องไม่เลยเวลานี้' },
    );
  }
  if (area === undefined) problems.push({ field: 'area', message: 'ยังไม่ได้เลือก' });
  if (problems.length > 0 || !startedAt || !area) return { problems };
  return { declaration: { name, startedAt, area } };
}
