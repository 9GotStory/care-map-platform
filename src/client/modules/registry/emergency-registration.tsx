import { REGISTRATION_REFUSAL } from './people-labels';
import { registrationInEmergencyOf } from './registration-draft';
import { RegistrationFlow, type RegistrationFlowProps } from './registration-flow';
import type { RegisterInEmergency } from '@shared/schemas/person';

/** No number is at hand when someone is found, so the form begins with that answer. */
const FOUND_WITHOUT_A_NUMBER = { noNumberReason: 'not_yet_known' } as const;

/**
 * Looking for a Person found during a Module's event and, when nobody is the one, registering
 * them with the minimum facts (#34; #1 story 91). The Module sends the registration to its own
 * route, where the event stands as the reason for being in the registry, so no ADL Assessment
 * is asked for; and it says what can be done about someone already registered.
 */
export function EmergencyRegistration({
  reasons,
  ...flow
}: Omit<
  RegistrationFlowProps<RegisterInEmergency>,
  'registrationOf' | 'startingWith' | 'adlWaits'
>) {
  return (
    <RegistrationFlow
      {...flow}
      registrationOf={registrationInEmergencyOf}
      reasons={{ ...REGISTRATION_REFUSAL, ...reasons }}
      startingWith={FOUND_WITHOUT_A_NUMBER}
      adlWaits
    />
  );
}
