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

/**
 * The organisation an account records for when no Person is concerned: the District Health
 * Office for its staff, whose home comes first (HOME_ORDER), else the account's own Service Unit.
 */
export function ownOrganization({ roles }: Pick<SignedInAccount, 'roles'>): string | null {
  if (roles.some(({ role }) => role === 'district_health_office_staff')) return null;
  return roles.find((role) => 'serviceUnitId' in role)?.serviceUnitId ?? null;
}
