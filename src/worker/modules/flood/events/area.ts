import type { FloodArea } from '@shared/schemas/flood-event';
import type { Refusal } from '../../../platform/http/refusal';
import type { SubdistrictArea } from '../../registry/public-contract';

/** An area as an event keeps it: its villages, and how it is described to everyone. */
export interface ExpandedArea {
  villageCodes: string[];
  description: string;
}

/** A chosen area settled into one an event may hold, or why it may not. */
export type SettledArea = { area: ExpandedArea } | { refusal: Refusal };

const PLACE_NOT_FOUND: Refusal = {
  code: 'PLACE_NOT_FOUND',
  message: 'A chosen place is not in master data',
  status: 422,
};

/** Chosen whole, it would add no village while its name said it was covered. */
const SUBDISTRICT_WITHOUT_VILLAGES: Refusal = {
  code: 'SUBDISTRICT_WITHOUT_VILLAGES',
  message: 'A chosen subdistrict has no villages in master data',
  status: 422,
};

/**
 * The villages an area covers, from the registry's master data: a subdistrict chosen
 * whole stands for all its villages (Spec #2, Domain model). The description names the
 * places as they are named now.
 */
export function expandArea(
  subdistricts: readonly SubdistrictArea[],
  { subdistrictCodes, villageCodes }: FloodArea,
): SettledArea {
  const chosenWhole = subdistrictCodes.map((code) => subdistricts.find((s) => s.code === code));
  const known = new Set(subdistricts.flatMap(({ villages }) => villages.map(({ code }) => code)));
  if (chosenWhole.includes(undefined) || villageCodes.some((code) => !known.has(code))) {
    return { refusal: PLACE_NOT_FOUND };
  }
  if (chosenWhole.some((subdistrict) => subdistrict?.villages.length === 0)) {
    return { refusal: SUBDISTRICT_WITHOUT_VILLAGES };
  }
  const covered = subdistricts.flatMap((subdistrict) => {
    const villages = subdistrict.villages.filter(
      ({ code }) => subdistrictCodes.includes(subdistrict.code) || villageCodes.includes(code),
    );
    return villages.length === 0 ? [] : [{ subdistrict, villages }];
  });
  const area = {
    villageCodes: covered.flatMap(({ villages }) => villages.map(({ code }) => code)),
    description: covered
      .map(({ subdistrict, villages }) => {
        const named = villages
          .map(({ villageNumber, name }) => `ม.${villageNumber} ${name}`)
          .join(', ');
        const whole = villages.length === subdistrict.villages.length;
        return `ต.${subdistrict.name} ${whole ? 'ทั้งตำบล' : named}`;
      })
      .join(' · '),
  };
  return { area };
}
