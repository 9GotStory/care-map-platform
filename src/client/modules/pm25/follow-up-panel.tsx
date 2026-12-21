import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { pm25PrimaryButtonClass } from '@/components/shell/form-controls';
import { PanelActions, PanelCancel, PanelDialog } from '@/components/shell/panel-dialog';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { SyntheticDataLabel } from '@/components/shell/synthetic-data-label';
import { sessionQueryOptions, showsSyntheticDataLabel } from '@/features/session/queries';
import { effectiveText, organizationText } from '@/lib/recorded-by';
import {
  emptyFollowUpDraft,
  followUpOf,
  type FollowUpDraft,
  type FollowUpField,
  type FollowUpProblems,
  type FollowUpValues,
} from './follow-up-draft';
import { FollowUpFields } from './follow-up-fields';
import {
  CHANNEL_WORD,
  FOLLOW_UP_WORD,
  RECORD_REFUSAL,
  RESULT_WORD,
  SAVE_AGAIN,
} from './follow-up-labels';
import type { FollowedPerson } from './follow-up-queries';
import {
  followUpOptionsQueryOptions,
  recordFollowUp,
  type RecordedFollowUp,
} from './follow-up-record-queries';

/**
 * Recording one follow-up of one Person on an episode's list (Spec #3 stories 40 and 44–50):
 * DESIGN.md's Update Panel, a bottom sheet on a phone and a centred panel on a desktop, in the
 * PM2.5 cover colour.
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
  onSaved: (values: FollowUpValues, answer: RecordedFollowUp) => void;
  onClose: () => void;
}) {
  const id = useId();
  const idOf = (field: FollowUpField | 'advice' | 'measures' | 'referral') => `${id}-${field}`;
  const session = useQuery(sessionQueryOptions);
  const options = useQuery(followUpOptionsQueryOptions);
  const form = useRef<HTMLFormElement>(null);
  const [openedAt] = useState(() => Date.now());
  // Named once for the panel: sent again after no answer, it is recorded once.
  const [record] = useState(() => crypto.randomUUID());
  const [draft, setDraft] = useState(() => emptyFollowUpDraft(openedAt));
  const [problems, setProblems] = useState<FollowUpProblems>({});
  const [attempts, setAttempts] = useState(0);
  // A save stopped before sending: the keyboard goes to the first thing to correct.
  useEffect(() => {
    if (attempts === 0) return;
    form.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"], fieldset[aria-describedby] input')
      ?.focus();
  }, [attempts]);
  const change = (changed: Partial<FollowUpDraft>) => {
    setDraft((before) => ({ ...before, ...changed }));
    setProblems({});
  };
  const save = useMutation({
    // Without a signal it fails at once and says so, rather than waiting to be sent unseen.
    networkMode: 'always',
    mutationFn: (values: FollowUpValues) =>
      recordFollowUp(episodeId, { record, person: person.handle, ...values }),
    onSuccess: (answer, values) => onSaved(values, answer),
  });
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const made = followUpOf(draft, {
      screening: options.data?.screening ?? null,
      notBefore: { instant: confirmedAt, what: 'ยืนยันเหตุการณ์' },
      now: Date.now(),
    });
    if ('problems' in made) {
      setProblems(made.problems);
      setAttempts((count) => count + 1);
      return;
    }
    setProblems({});
    save.mutate(made.values);
  };
  const { state, last } = person.followUp;
  return (
    <PanelDialog labelledBy={`${id}-title`} held={save.isPending} onClose={onClose}>
      <form ref={form} noValidate onSubmit={onSubmit}>
        <div className="flex items-start justify-between gap-3">
          <h2 id={`${id}-title`} className="text-title font-bold">
            บันทึกการติดตาม
          </h2>
          {/* The sheet covers the one in the event strip, and this names a person. */}
          {showsSyntheticDataLabel(session.data) && <SyntheticDataLabel />}
        </div>
        <p className="text-sm break-words text-mute">
          {person.fullName}
          {person.residence &&
            ` · ม.${person.residence.village.villageNumber} ${person.residence.village.name}`}
        </p>
        <p className="mt-1 text-sm break-words">
          ตอนนี้: <b className="font-semibold">{FOLLOW_UP_WORD[state]}</b>{' '}
          {last && (
            <span className="text-mute">
              {CHANNEL_WORD[last.channel]} {RESULT_WORD[last.result]}{' '}
              {effectiveText(last.recorded.effectiveAt, openedAt)}{' '}
              {organizationText(last.recorded.organization)}
            </span>
          )}
        </p>
        {state === 'referral_pending' && (
          <p className="mt-1 text-sm text-pretty text-mute">
            ผลการส่งต่อบันทึกได้ที่ประวัติการติดตามในหน้าบุคคล
          </p>
        )}
        <div className="mt-4 space-y-3">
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
        </div>
        <PanelActions>
          <PanelCancel held={save.isPending} onClose={onClose} />
          <SaveButton
            label="บันทึก"
            saving={save.isPending}
            className={`${pm25PrimaryButtonClass} h-[46px] flex-1 sm:h-[46px]`}
          />
        </PanelActions>
      </form>
    </PanelDialog>
  );
}
