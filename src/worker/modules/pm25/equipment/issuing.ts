import type { Context } from 'hono';
import type { AppEnv } from '../../../platform/http/app-env';
import { registryContractOf, type PersonDwelling } from '../../registry/public-contract';
import type { Enrollment } from '../enrollment/enrollment-repository';
import type { PersonMonitoring } from '../enrollment/person-monitoring';

/** Whether equipment can be issued for the Person now, and to which Dwelling; if not, why. */
export type IssuingStanding =
  | { open: true; enrollment: Enrollment; dwelling: PersonDwelling }
  | {
      open: false;
      because: 'person_not_active' | 'person_deceased' | 'not_enrolled' | 'no_primary_residence';
    };

/** Where the Person lives now, if anywhere is recorded. */
export async function currentDwellingOf(
  c: Context<AppEnv>,
  { personId }: PersonMonitoring,
): Promise<PersonDwelling | undefined> {
  const [dwelling] = await registryContractOf(c).dwellings(c.var.authorization, {
    personIds: [personId],
  });
  return dwelling;
}

/** Equipment goes to where someone under Individual Monitoring lives now (Spec #3 story 71). */
export function issuingStanding(
  { state, current }: PersonMonitoring,
  dwelling: PersonDwelling | undefined,
): IssuingStanding {
  // The registry's word comes first: its news may not have ended the enrollment yet (BEH-014).
  if (state.registrationStatus !== 'active') return { open: false, because: 'person_not_active' };
  if (state.vitalStatus === 'deceased') return { open: false, because: 'person_deceased' };
  if (current === null) return { open: false, because: 'not_enrolled' };
  if (!dwelling) return { open: false, because: 'no_primary_residence' };
  return { open: true, enrollment: current, dwelling };
}
