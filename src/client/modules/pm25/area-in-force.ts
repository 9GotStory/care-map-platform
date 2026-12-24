import type { Episode } from './episode-queries';
import { subdistrictText } from './protection-labels';
import type { Subdistrict } from './subdistrict-choices';

/** What an area is adjusted from: the one in force as it was read, and what it may hold. */
export interface AreaInForce {
  version: number;
  /** The area in words, as the page says it. */
  area: string;
  codes: readonly string[];
  subdistricts: readonly Subdistrict[];
}

/** The area of an episode that this reader may adjust, or nothing. */
export const areaInForce = ({
  adjustment,
  area,
  subdistrictCodes,
}: Episode): AreaInForce | undefined =>
  adjustment ? { ...adjustment, area, codes: subdistrictCodes } : undefined;

/** Whether two areas are the same subdistricts, in whatever order. */
export const sameArea = (codes: readonly string[], others: readonly string[]) =>
  codes.length === others.length && codes.every((code) => others.includes(code));

/** What moves between two areas, in words: "เพิ่ม ต.… · นำออก ต.…"; empty when nothing does. */
export function movedText(
  { codes, subdistricts }: AreaInForce,
  chosen: ReadonlySet<string>,
): string {
  const added = subdistricts.filter(({ code }) => chosen.has(code) && !codes.includes(code));
  const removed = subdistricts.filter(({ code }) => !chosen.has(code) && codes.includes(code));
  return [
    ...(added.length > 0 ? [`เพิ่ม ${added.map(subdistrictText).join(', ')}`] : []),
    ...(removed.length > 0 ? [`นำออก ${removed.map(subdistrictText).join(', ')}`] : []),
  ].join(' · ');
}
