import type { UseMutationResult } from '@tanstack/react-query';
import { useId } from 'react';
import { FailureMessage } from '@/components/shell/failure-message';
import { secondaryButtonClass } from '@/components/shell/form-controls';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { failureCode } from '@/lib/failure-code';
import type { FoundPerson } from '../registry/public-screens';
import { ADD_REFUSAL } from './flood-labels';

/** Why there is nobody to add under this record, when its own status says so already. */
function whyNotAddable({ vitalStatus, registrationStatus }: FoundPerson): string | undefined {
  if (vitalStatus === 'deceased') return ADD_REFUSAL.PERSON_DECEASED;
  return registrationStatus === 'registered_in_error' ? ADD_REFUSAL.REGISTERED_IN_ERROR : undefined;
}

/** Adds one of the Persons found to the event's list, or says beside them why not. */
export function AddFoundPerson({
  person,
  registering,
  enrol,
  onAdded,
}: {
  person: FoundPerson;
  /** Someone is being registered, who may be this very Person: nobody is added meanwhile. */
  registering: boolean;
  /** One at a time, whoever's button was pressed. */
  enrol: UseMutationResult<unknown, Error, FoundPerson>;
  onAdded: () => void;
}) {
  const nameId = useId();
  const whyNot = whyNotAddable(person);
  if (whyNot) return <p className="text-sm text-pretty">{whyNot}</p>;
  const asked = enrol.variables?.handle === person.handle;
  return (
    <div className="space-y-2 pt-1">
      <SaveButton
        label="เพิ่มเข้ารายชื่อ"
        describedBy={nameId}
        saving={asked && enrol.isPending}
        blocked={enrol.isPending || registering}
        // Told here, not to the mutation: whoever has gone to another page is left there.
        onPress={() => enrol.mutate(person, { onSuccess: onAdded })}
        className={`${secondaryButtonClass} max-sm:w-full`}
      />
      <span id={nameId} hidden>
        {person.fullName}
      </span>
      {asked && enrol.isError && <NotAdded key={enrol.submittedAt} failure={enrol.error} />}
    </div>
  );
}

function NotAdded({ failure }: { failure: unknown }) {
  // Nothing failed: what was wanted is so already, whoever did it. Red is for a lost save.
  if (failureCode(failure) === 'ALREADY_ON_LIST') {
    return <FailureMessage tone="ink" what="อยู่ในรายชื่อนี้แล้ว" details={['ไม่ต้องเพิ่มอีก']} />;
  }
  return (
    <SaveFailure
      failure={failure}
      reasons={ADD_REFUSAL}
      doing="เพิ่ม"
      // Nothing was entered, and the reason says what stands in the way.
      whenNotSaved={null}
      whenUnsure="ดูในรายชื่อของเหตุการณ์ก่อนเพิ่มอีกครั้ง"
    />
  );
}
