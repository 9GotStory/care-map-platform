import type { DistrictHealthOffice } from '@shared/schemas/district-health-office';
import type { RecordedStamp } from '@shared/schemas/recorded-stamp';
import { createContext, useContext } from 'react';

/** The office this deployment serves, provided by the shell, so that no screen writes its name (DEC-020). */
export const DistrictHealthOfficeContext = createContext<DistrictHealthOffice | undefined>(
  undefined,
);

type OrganizationText = (organization: RecordedStamp['organization']) => string;

/**
 * Whom a stamp names: the Service Unit it was recorded for, or the District Health Office, by its
 * kind alone where the shell was told no name, as its load failure does.
 */
export function useOrganizationText(): OrganizationText {
  const office = useContext(DistrictHealthOfficeContext);
  return (organization) =>
    organization.kind === 'unit'
      ? (organization.name ?? 'ไม่ทราบชื่อหน่วย')
      : (office?.shortName ?? 'สสอ.');
}
