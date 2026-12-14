import type { DeviceFix, DwellingChoice } from '@shared/schemas/person';

/** Whether the Person lives at a new Dwelling or one someone in scope already lives at (#17). */
export type DwellingKind = 'new' | 'existing';

/** Where a Person lives, as a registration or Relocation form holds it. */
export interface DwellingDraft {
  subdistrictCode: string;
  villageCode: string;
  dwellingKind: DwellingKind;
  /** The chosen existing Dwelling's session-bound handle. */
  dwellingHandle: string;
  houseNumber: string;
  /** The position taken from this device at the house, if one was (#17). */
  deviceLocation: DeviceFix | null;
}

export const EMPTY_DWELLING: DwellingDraft = {
  subdistrictCode: '',
  villageCode: '',
  dwellingKind: 'new',
  dwellingHandle: '',
  houseNumber: '',
  deviceLocation: null,
};

/** The Dwelling fields a problem can point to, with the label the form and its error summary share. */
export const DWELLING_FIELD_LABEL = {
  villageCode: 'หมู่บ้าน',
  houseNumber: 'บ้านเลขที่',
  dwellingHandle: 'บ้านที่มีคนในความดูแลอยู่แล้ว',
} as const;

export type DwellingField = keyof typeof DWELLING_FIELD_LABEL;

/**
 * The Dwelling a draft names: a new one with its address and any location taken
 * at the house, or an existing one by its handle. Each missing field is reported
 * through `problem`, which answers undefined.
 */
export function dwellingChoiceOf(
  draft: DwellingDraft,
  problem: (field: DwellingField, message: string) => undefined,
): DwellingChoice | undefined {
  const villageCode = draft.villageCode || problem('villageCode', 'ยังไม่ได้เลือก');
  if (draft.dwellingKind === 'existing') {
    // The houses are those of the chosen village: without one there is nothing to choose yet.
    if (!villageCode) return undefined;
    const handle = draft.dwellingHandle || problem('dwellingHandle', 'ยังไม่ได้เลือกบ้าน');
    return handle ? { handle } : undefined;
  }
  const houseNumber = draft.houseNumber.trim() || problem('houseNumber', 'ยังไม่ได้กรอก');
  if (!villageCode || !houseNumber) return undefined;
  return {
    houseNumber,
    villageCode,
    ...(draft.deviceLocation && {
      location: { state: 'verified' as const, ...draft.deviceLocation },
    }),
  };
}
