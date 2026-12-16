import type { ResponsibleUnit } from '@shared/schemas/person';
import type { SignedInAccount } from './account-repository';

/** The unit an account records for: its own when it answers for the Person, else the District Health Office. */
export function recordingUnit(
  { roles }: Pick<SignedInAccount, 'roles'>,
  unit: ResponsibleUnit,
): string | null {
  if (unit.kind !== 'unit') return null;
  return roles.some((role) => 'serviceUnitId' in role && role.serviceUnitId === unit.serviceUnitId)
    ? unit.serviceUnitId
    : null;
}
