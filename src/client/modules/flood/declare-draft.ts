import type { DeclareFloodEvent, FloodArea } from '@shared/schemas/flood-event';
import { NOT_ENTERED } from '@/lib/date-draft';
import type { AreaSubdistrict } from './flood-queries';
import { momentNow, momentOf, type MomentDraft } from '@/lib/moment-draft';

/** The declare form as typed. The area is the villages ticked: a whole subdistrict is all of its. */
export interface DeclareDraft {
  name: string;
  started: MomentDraft;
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

/** An event starts now unless someone says earlier. */
export const emptyDeclaration = (now: number): DeclareDraft => ({
  name: '',
  started: momentNow(now),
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
  const started = momentOf(draft.started, now);
  if ('problems' in started) {
    for (const { part, message } of started.problems) {
      problems.push({ field: part === 'on' ? 'startedOn' : 'startedTime', message });
    }
  }
  if (area === undefined) problems.push({ field: 'area', message: 'ยังไม่ได้เลือก' });
  if (problems.length > 0 || 'problems' in started || !area) return { problems };
  return { declaration: { name, startedAt: started.instant, area } };
}
