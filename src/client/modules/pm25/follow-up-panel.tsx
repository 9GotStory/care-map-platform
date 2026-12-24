import { useMutation, useQuery } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { SaveFailure } from '@/components/shell/save-failure';
import { useOrganizationText } from '@/features/session/district-health-office';
import { effectiveText } from '@/lib/recorded-by';
import {
  emptyFollowUpDraft,
  followUpOf,
  type FollowUpDraft,
  type FollowUpProblems,
  type FollowUpValues,
} from './follow-up-draft';
import { FollowUpFields, type FollowUpFieldId } from './follow-up-fields';
import { FOLLOW_UP_WORD, howText, RECORD_REFUSAL, SAVE_AGAIN } from './follow-up-labels';
import type { FollowedPerson } from './follow-up-queries';
import {
  followUpOptionsQueryOptions,
  recordFollowUp,
  type RecordedFollowUp,
} from './follow-up-record-queries';
import { Pm25Sheet } from './pm25-sheet';
import { useFirstProblem } from '@/components/shell/use-first-problem';

/**
 * Recording one follow-up of one Person on an episode's list (Spec #3 stories 40 and 44–50), in
 * a Pm25Sheet.
 */
export function FollowUpPanel({
  episodeId,
  confirmedAt,
  person,
  onSaved,
  onClose,
}: {
  episodeId: string;
  /** When the episode was confirmed: nothing in it took effect before then. */
  confirmedAt: string;
  person: FollowedPerson;
  onSaved: (answer: RecordedFollowUp) => void;
  onClose: () => void;
}) {
  const id = useId();
  const idOf = (field: FollowUpFieldId) => `${id}-${field}`;
  const options = useQuery(followUpOptionsQueryOptions);
  const stopped = useFirstProblem();
  const [openedAt] = useState(() => Date.now());
  // Named once for the panel: sent again after no answer, it is recorded once.
  const [record] = useState(() => crypto.randomUUID());
  const [draft, setDraft] = useState(() => emptyFollowUpDraft(openedAt));
  const [problems, setProblems] = useState<FollowUpProblems>({});
  const change = (changed: Partial<FollowUpDraft>) => {
    setDraft((before) => ({ ...before, ...changed }));
    setProblems({});
  };
  const save = useMutation({
    // Without a signal it fails at once and says so, rather than waiting to be sent unseen.
    networkMode: 'always',
    mutationFn: (values: FollowUpValues) =>
      recordFollowUp(episodeId, { record, person: person.handle, ...values }),
    onSuccess: onSaved,
  });
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const followUp = followUpOf(draft, {
      screening: options.data?.screening ?? null,
      notBefore: { instant: confirmedAt, what: 'ยืนยันเหตุการณ์' },
      now: Date.now(),
    });
    if ('problems' in followUp) {
      setProblems(followUp.problems);
      stopped(event);
      return;
    }
    setProblems({});
    save.mutate(followUp.values);
  };
  const organizationText = useOrganizationText();
  const { state, last } = person.followUp;
  return (
    <Pm25Sheet
      title="บันทึกการติดตาม"
      about={
        <>
          <p className="text-sm break-words text-mute">
            {person.fullName}
            {person.residence &&
              ` · ม.${person.residence.village.villageNumber} ${person.residence.village.name}`}
          </p>
          <p className="mt-1 text-sm break-words">
            ตอนนี้: <b className="font-semibold">{FOLLOW_UP_WORD[state]}</b>{' '}
            {last && (
              <span className="text-mute">
                {howText(last)} {effectiveText(last.recorded.effectiveAt, openedAt)}{' '}
                {organizationText(last.recorded.organization)}
              </span>
            )}
          </p>
          {state === 'referral_pending' && (
            <p className="mt-1 text-sm text-pretty text-mute">
              ผลการส่งต่อบันทึกได้ที่ประวัติการติดตามในหน้าบุคคล
            </p>
          )}
        </>
      }
      saving={save.isPending}
      onClose={onClose}
      onSubmit={onSubmit}
    >
      <FollowUpFields
        idOf={idOf}
        draft={draft}
        options={options}
        problems={problems}
        onChange={change}
      />
      {save.isError && (
        <SaveFailure
          key={save.submittedAt}
          failure={save.error}
          reasons={RECORD_REFUSAL}
          whenUnsure={SAVE_AGAIN}
        />
      )}
    </Pm25Sheet>
  );
}
