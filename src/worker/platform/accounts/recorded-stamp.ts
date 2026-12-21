import type { RecordedStamp } from '@shared/schemas/recorded-stamp';

/** What a Module keeps of who recorded something, when, and for whom. */
export interface RecordedMoment {
  effectiveAt: string;
  enteredAt: string;
  enteredBy: string;
  /** None when the District Health Office recorded it. */
  serviceUnitId: string | null;
}

/** An organisation that records, by the name it has now; none given is the District Health Office. */
export const organizationOf = (
  serviceUnitId: string | null,
  units: readonly { serviceUnitId: string; name: string }[],
): RecordedStamp['organization'] =>
  serviceUnitId === null
    ? { kind: 'district_health_office' }
    : {
        kind: 'unit',
        name: units.find((unit) => unit.serviceUnitId === serviceUnitId)?.name ?? null,
      };

/** A moment as staff read it: names as they are now, null for one no longer held. */
export function recordedStampOf(
  { effectiveAt, enteredAt, enteredBy, serviceUnitId }: RecordedMoment,
  names: ReadonlyMap<string, string>,
  units: readonly { serviceUnitId: string; name: string }[],
): RecordedStamp {
  return {
    effectiveAt,
    enteredAt,
    by: names.get(enteredBy) ?? null,
    organization: organizationOf(serviceUnitId, units),
  };
}
