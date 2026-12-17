import {
  EVACUATION_STATUSES,
  type EvacuationStatusView,
  type RecordEvacuationStatus,
} from '@shared/schemas/evacuation-status';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { primaryButtonClass, secondaryButtonClass } from '@/components/shell/form-controls';
import { SaveButton } from '@/components/shell/save-button';
import { SyntheticDataLabel } from '@/components/shell/synthetic-data-label';
import { sessionQueryOptions, showsSyntheticDataLabel } from '@/features/session/queries';
import {
  FloodError,
  recordEvacuationStatus,
  type EventListPage,
  type ListedPerson,
  type RecordedStatus,
} from './flood-queries';
import { MomentFields } from './moment-fields';
import { PanelDialog } from './panel-dialog';
import { RadioRows } from './radio-rows';
import { StatusDetails } from './status-details';
import { StatusFailure } from './status-failure';
import { StatusGlyph } from './status-glyph';
import { recorderText, stampLine, STATUS_WORD, statusText } from './status-labels';
import {
  emptyStatusDraft,
  updateOf,
  type StatusDraft,
  type StatusField,
  type StatusProblems,
} from './status-draft';

/**
 * Recording how far one person's evacuation has come (Spec #2 stories 39–52): DESIGN.md's
 * Update Panel, a bottom sheet on a phone and a centred panel on a desktop.
 */
export function UpdatePanel({
  event: { eventId, startedAt },
  locations,
  person,
  onSaved,
  onNewer,
  onClose,
}: {
  event: EventListPage['event'];
  locations: EventListPage['evacuationLocations'];
  person: ListedPerson;
  onSaved: (update: RecordEvacuationStatus, answer: RecordedStatus) => void;
  /** Someone recorded a newer status since: it is what the next save is made on. */
  onNewer: (status: EvacuationStatusView) => void;
  onClose: () => void;
}) {
  const id = useId();
  const idOf = (field: StatusField) => `${id}-${field}`;
  const session = useQuery(sessionQueryOptions);
  const form = useRef<HTMLFormElement>(null);
  // Today, for the panel: the list behind it may have been read before midnight.
  const [openedAt] = useState(() => Date.now());
  const [draft, setDraft] = useState(() =>
    emptyStatusDraft(person.plannedEvacuationLocation, openedAt),
  );
  const [problems, setProblems] = useState<StatusProblems>({});
  const [attempts, setAttempts] = useState(0);
  // A save stopped before sending: the keyboard goes to the first thing to correct.
  useEffect(() => {
    if (attempts === 0) return;
    form.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"], fieldset[aria-describedby] input')
      ?.focus();
  }, [attempts]);
  const change = (changed: Partial<StatusDraft>) => {
    setDraft((before) => ({ ...before, ...changed }));
    // What was wrong is said again on the next try, never of what is being corrected.
    setProblems({});
  };
  const save = useMutation({
    // Without a signal it fails at once and says so, rather than waiting to be sent unseen.
    networkMode: 'always',
    mutationFn: ({ update }: { update: RecordEvacuationStatus; before: EvacuationStatusView }) =>
      recordEvacuationStatus(eventId, update),
    onSuccess: (answer, { update }) => onSaved(update, answer),
    onError: (failure) => {
      if (failure instanceof FloodError && failure.newerStatus) onNewer(failure.newerStatus);
    },
  });
  const current = person.evacuationStatus;
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const about = { person: person.handle, seenVersion: current.version };
    const made = updateOf(draft, about, startedAt, Date.now());
    if ('problems' in made) {
      setProblems(made.problems);
      setAttempts((count) => count + 1);
      return;
    }
    setProblems({});
    save.mutate({ update: made.update, before: current });
  };
  return (
    <PanelDialog labelledBy={`${id}-title`} held={save.isPending} onClose={onClose}>
      <form ref={form} noValidate onSubmit={onSubmit}>
        <div className="flex items-start justify-between gap-3">
          <h2 id={`${id}-title`} className="text-title font-bold">
            อัปเดตสถานะการอพยพ
          </h2>
          {/* The sheet covers the one in the event strip, and this names a person. */}
          {showsSyntheticDataLabel(session.data) && <SyntheticDataLabel />}
        </div>
        <p className="text-sm break-words text-mute">
          {person.fullName} · ม.{person.village.villageNumber} {person.village.name}
        </p>
        <p className="mt-1 text-sm break-words">
          ตอนนี้: <b className="font-semibold">{statusText(current)}</b>{' '}
          <span className="text-mute">
            {stampLine(current, openedAt)}
            {current.recorded && ` ${recorderText(current.recorded)}`}
          </span>
        </p>
        <div className="mt-3 space-y-3">
          <RadioRows
            id={idOf('status')}
            legend="สถานะใหม่"
            legendClass="sr-only"
            value={draft.status}
            options={EVACUATION_STATUSES.map((value) => ({
              value,
              label: STATUS_WORD[value],
              glyph: <StatusGlyph status={value} />,
            }))}
            error={problems.status}
            onChange={(status) => change({ status })}
          />
          <StatusDetails
            idOf={idOf}
            draft={draft}
            locations={locations}
            problems={problems}
            onChange={change}
          />
          <MomentFields
            ids={{ on: idOf('on'), time: idOf('time') }}
            labels={{ on: 'วันที่เกิดขึ้นจริง', time: 'เวลา' }}
            value={draft.at}
            errors={problems}
            onChange={(at) => change({ at, timed: true })}
          />
          {save.isError && (
            <StatusFailure
              key={save.submittedAt}
              failure={save.error}
              before={save.variables.before}
              asOf={openedAt}
            />
          )}
        </div>
        {/* Always in reach: on a short phone the fields scroll behind it. */}
        <div className="sticky bottom-0 -mx-4 mt-4 flex gap-2 border-t border-rule bg-card px-4 pt-3 pb-4 max-sm:pb-[22px]">
          <button
            type="button"
            aria-disabled={save.isPending}
            onClick={() => {
              if (!save.isPending) onClose();
            }}
            className={`${secondaryButtonClass} h-[46px] flex-1 sm:h-[46px] aria-disabled:cursor-not-allowed aria-disabled:border-rule aria-disabled:text-faint aria-disabled:hover:bg-card`}
          >
            ยกเลิก
          </button>
          <SaveButton
            label="บันทึก"
            saving={save.isPending}
            className={`${primaryButtonClass} h-[46px] flex-1 sm:h-[46px]`}
          />
        </div>
      </form>
    </PanelDialog>
  );
}
