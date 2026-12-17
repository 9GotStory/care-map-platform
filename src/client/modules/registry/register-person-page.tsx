import { Link, useNavigate } from 'react-router';
import { registryPrimaryButtonClass } from '@/components/shell/form-controls';
import { pageTitleClass, smallLinkClass } from '@/components/shell/page-style';
import { useDocumentTitle } from '@/lib/use-document-title';
import { REGISTRATION_REFUSAL } from './people-labels';
import { registerPerson } from './people-queries';
import { registrationOf } from './registration-draft';
import { RegistrationFlow } from './registration-flow';
import { savedState } from './saved-state';

/** Registering a Person (#12), who is in the registry for their ADL Assessment. */
export function RegisterPersonPage() {
  useDocumentTitle('ลงทะเบียนคนใหม่');
  const navigate = useNavigate();
  return (
    <section className="max-w-2xl space-y-5">
      <div className="space-y-1">
        <Link to="/people" className={smallLinkClass}>
          ‹ คนในความดูแล
        </Link>
        <h1 className={pageTitleClass}>ลงทะเบียนคนใหม่</h1>
      </div>
      <RegistrationFlow
        path="/people/new"
        cancelTo="/people"
        registrationOf={registrationOf}
        register={registerPerson}
        // Replace the form in history, so going back never offers a second registration.
        onRegistered={({ handle }) =>
          navigate(`/person#${handle}`, {
            replace: true,
            state: savedState({ kind: 'registered' }),
          })
        }
        reasons={REGISTRATION_REFUSAL}
        saveLabel="บันทึกการลงทะเบียน"
        primaryButton={registryPrimaryButtonClass}
      />
    </section>
  );
}
