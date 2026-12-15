import type { DeviceFix, DwellingCorrection } from '@shared/schemas/person';
import { DWELLING_FIELD_LABEL } from './dwelling-draft';
import type { DwellingView, RegistrationOptions } from './people-queries';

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
  /** Only where the correction is also a decision (#55). */
  reason: 'เหตุผล',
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

const villageName = (options: RegistrationOptions, code: string) => {
  const village = options.subdistricts
    .flatMap((subdistrict) => subdistrict.villages)
    .find((candidate) => candidate.code === code);
  return village ? `ม.${village.villageNumber} ${village.name}` : '';
};

/**
 * What saving the draft changes, one line each, as the corrector checks it before
 * confirming: the house number and village from what is recorded to what it becomes,
 * and what happens to the location. None when the draft is the record as it stands.
 */
export function changesOf(
  draft: CorrectionDraft,
  recorded: DwellingView,
  options: RegistrationOptions,
): string[] {
  const changes: string[] = [];
  const houseNumber = draft.houseNumber.trim();
  if (houseNumber && houseNumber !== recorded.houseNumber) {
    changes.push(`บ้านเลขที่ ${recorded.houseNumber} → ${houseNumber}`);
  }
  if (draft.villageCode && draft.villageCode !== recorded.village.code) {
    changes.push(
      `หมู่บ้าน ${villageName(options, recorded.village.code)} → ${villageName(options, draft.villageCode)}`,
    );
  }
  if (draft.deviceLocation) {
    changes.push(
      recorded.location.state === 'none'
        ? 'พิกัด: เพิ่มพิกัดจากเครื่องนี้'
        : 'พิกัด: ใช้พิกัดใหม่จากเครื่องนี้แทนพิกัดที่บันทึกไว้',
    );
  } else if (draft.removeLocation) {
    changes.push('พิกัด: ลบพิกัดที่บันทึกไว้ หลังบันทึกบ้านหลังนี้จะไม่มีพิกัด');
  }
  return changes;
}
