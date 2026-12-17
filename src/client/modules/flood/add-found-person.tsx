import type { UseMutationResult } from '@tanstack/react-query';
import { useId } from 'react';
import { FailureMessage } from '@/components/shell/failure-message';
import { secondaryButtonClass } from '@/components/shell/form-controls';
import { SaveButton } from '@/components/shell/save-button';
import { failureCode, saveOutcomeOf } from '@/lib/failure-code';
import type { FoundPerson } from '../registry/public-screens';
import { ADD_REFUSAL } from './flood-labels';

/** Why there is nobody to add under this record, when its own status says so already. */
function nobodyToAdd({ vitalStatus, registrationStatus }: FoundPerson): string | undefined {
  if (vitalStatus === 'deceased') return ADD_REFUSAL.PERSON_DECEASED;
  return registrationStatus === 'registered_in_error' ? ADD_REFUSAL.REGISTERED_IN_ERROR : undefined;
}

/** Adds one of the Persons found to the event's list, or says beside them why not. */
export function AddFoundPerson({
  person,
  enrol,
}: {
  person: FoundPerson;
  /** One at a time, whoever's button was pressed. */
  enrol: UseMutationResult<unknown, Error, FoundPerson>;
}) {
  const nameId = useId();
  const nobody = nobodyToAdd(person);
  if (nobody) return <p className="text-sm text-pretty">{nobody}</p>;
  const asked = enrol.variables?.handle === person.handle;
  return (
    <div className="space-y-2 pt-1">
      <SaveButton
        label="เพิ่มเข้ารายชื่อ"
        describedBy={nameId}
        saving={asked && enrol.isPending}
        blocked={enrol.isPending}
        onPress={() => enrol.mutate(person)}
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
  const outcome = saveOutcomeOf(failure, ADD_REFUSAL);
  return outcome.saved === 'no' ? (
    <FailureMessage tone="critical" what="ยังไม่ได้เพิ่ม" details={[outcome.reason]} />
  ) : (
    <FailureMessage
      tone="critical"
      what="ยังไม่แน่ใจว่าเพิ่มแล้ว"
      details={['ไม่ได้รับคำตอบจากระบบ', 'ดูในรายชื่อของเหตุการณ์ก่อนเพิ่มอีกครั้ง']}
    />
  );
}
