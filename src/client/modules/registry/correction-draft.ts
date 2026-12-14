import type { DeviceFix, DwellingCorrection } from '@shared/schemas/person';
import { DWELLING_FIELD_LABEL } from './dwelling-draft';

/** A Dwelling Correction as typed: the address as it should be, and any location taken now. */
export interface CorrectionDraft {
  subdistrictCode: string;
  villageCode: string;
  houseNumber: string;
  /** A location taken at the house now; none keeps the one recorded. */
  deviceLocation: DeviceFix | null;
  /** The recorded location is wrong and no new one is taken: it is removed. */
  removeLocation: boolean;
}

export const CORRECTION_FIELD_LABEL = {
  villageCode: DWELLING_FIELD_LABEL.villageCode,
  houseNumber: DWELLING_FIELD_LABEL.houseNumber,
} as const;

export type CorrectionField = keyof typeof CORRECTION_FIELD_LABEL;

/**
 * The correction a draft makes for the residents shown, or what stops each field
 * from being saved; the server decides again, against who lives there now.
 */
export function correctionOf(
  draft: CorrectionDraft,
  residentsSeen: string,
):
  { correction: DwellingCorrection } | { problems: { field: CorrectionField; message: string }[] } {
  const problems: { field: CorrectionField; message: string }[] = [];
  if (!draft.villageCode) problems.push({ field: 'villageCode', message: 'ยังไม่ได้เลือก' });
  const houseNumber = draft.houseNumber.trim();
  if (!houseNumber) problems.push({ field: 'houseNumber', message: 'ยังไม่ได้กรอก' });
  if (problems.length > 0) return { problems };
  return {
    correction: {
      houseNumber,
      villageCode: draft.villageCode,
      ...locationOf(draft),
      residentsSeen,
    },
  };
}

/** The location a correction states: a new one taken at the house, none for a wrong one, or left out to keep it. */
function locationOf(draft: CorrectionDraft): Pick<DwellingCorrection, 'location'> {
  if (draft.deviceLocation) return { location: { state: 'verified', ...draft.deviceLocation } };
  if (draft.removeLocation) return { location: { state: 'none' } };
  return {};
}
