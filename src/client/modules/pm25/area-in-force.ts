import type { Episode } from './episode-queries';
import { subdistrictText } from './protection-labels';
import type { Subdistrict } from './subdistrict-choices';

/** Said where the account that changed an area has no name to show. */
export const UNKNOWN_CHANGER = 'ไม่ทราบชื่อผู้ปรับ';

/** What an area is adjusted from: the one in force as it was read, and what it may hold. */
export interface AreaInForce {
  version: number;
  /** The area in words, as the page says it. */
  area: string;
  /** Who made it so and why, in words; empty for the area it was confirmed with. */
  changed: string;
  codes: readonly string[];
  subdistricts: readonly Subdistrict[];
}

const changedText = ([latest]: Episode['areaHistory']) =>
  latest && latest.reason !== null
    ? `ปรับโดย ${latest.changedBy ?? UNKNOWN_CHANGER} เหตุผล: ${latest.reason}`
    : '';

/** The area of an episode that this reader may adjust, or nothing. */
export const areaInForce = ({
  adjustment,
  area,
  subdistrictCodes,
  areaHistory,
}: Episode): AreaInForce | undefined =>
  adjustment
    ? { ...adjustment, area, codes: subdistrictCodes, changed: changedText(areaHistory) }
    : undefined;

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
