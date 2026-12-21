import { MAX_CORRECTION_REASON_LENGTH } from '@shared/schemas/pm25-follow-up';
import { useMutation, useQuery, type UseQueryResult } from '@tanstack/react-query';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { controlClass, pm25PrimaryButtonClass } from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import { LOADING } from '@/components/shell/loading-placeholder';
import { MomentFields } from '@/components/shell/moment-fields';
import { PanelActions, PanelCancel, PanelDialog } from '@/components/shell/panel-dialog';
import { RadioRows } from '@/components/shell/radio-rows';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { SyntheticDataLabel } from '@/components/shell/synthetic-data-label';
import { sessionQueryOptions, showsSyntheticDataLabel } from '@/features/session/queries';
import { NOT_ENTERED } from '@/lib/date-draft';
import { momentNow, type MomentDraft } from '@/lib/moment-draft';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import {
  effectiveOf,
  followUpOf,
  NOT_CHOSEN,
  type FollowUpDraft,
  type FollowUpField,
  type FollowUpProblems,
} from './follow-up-draft';
import { FollowUpFields, LEGEND } from './follow-up-fields';
import { destinationText, type FollowUpEntry } from './follow-up-entry';
import { CORRECTION_REFUSAL, OUTCOME_REFUSAL, SAVE_AGAIN } from './follow-up-labels';
import {
  correctFollowUp,
  recordReferralOutcome,
  type FollowUpOptions,
} from './follow-up-record-queries';

/** A panel of the history, as the list's is: its title, the Synthetic Data label, and what it is about. */
function HistoryPanel({
  title,
  about,
  held,
  onClose,
  onSubmit,
  formRef,
  children,
}: {
  title: string;
  about: ReactNode;
  held: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent) => void;
  formRef: Ref<HTMLFormElement>;
  children: ReactNode;
}) {
  const id = useId();
  const session = useQuery(sessionQueryOptions);
  return (
    <PanelDialog labelledBy={`${id}-title`} held={held} onClose={onClose}>
      <form ref={formRef} noValidate onSubmit={onSubmit}>
        <div className="flex items-start justify-between gap-3">
          <h2 id={`${id}-title`} className="text-title font-bold">
            {title}
          </h2>
          {/* The sheet covers the one in the event strip, and this is about a person. */}
          {showsSyntheticDataLabel(session.data) && <SyntheticDataLabel />}
        </div>
        <p className="text-sm break-words text-mute">{about}</p>
        <div className="mt-4 space-y-3">{children}</div>
        <PanelActions>
          <PanelCancel held={held} onClose={onClose} />
          <SaveButton
            label="บันทึก"
            saving={held}
            className={`${pm25PrimaryButtonClass} h-[46px] flex-1 sm:h-[46px]`}
          />
        </PanelActions>
      </form>
    </PanelDialog>
  );
}

/** A save stopped before sending: the keyboard goes to the first thing to correct. */
function useFirstProblem() {
  const form = useRef<HTMLFormElement>(null);
  const [attempts, setAttempts] = useState(0);
  useEffect(() => {
    if (attempts === 0) return;
    form.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"], fieldset[aria-describedby] input')
      ?.focus();
  }, [attempts]);
  return { form, stopped: () => setAttempts((count) => count + 1) };
}

/**
 * Recording what became of a referral, later in the same history (Spec #3 story 49): chosen
 * from the declared list, with when it happened, never before the referral.
 */
export function OutcomePanel({
  entry,
  options,
  onSaved,
  onClose,
}: {
  entry: FollowUpEntry;
  options: UseQueryResult<FollowUpOptions>;
  onSaved: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const { form, stopped } = useFirstProblem();
  const [openedAt] = useState(() => Date.now());
  const [outcome, setOutcome] = useState('');
  const [at, setAt] = useState<{ at: MomentDraft; timed: boolean }>(() => ({
    at: momentNow(openedAt),
    timed: false,
  }));
  const [problems, setProblems] = useState<Partial<Record<'outcome' | 'on' | 'time', string>>>({});
  const save = useMutation({
    networkMode: 'always',
    mutationFn: recordReferralOutcome,
    onSuccess: onSaved,
  });
  const [noList, setNoList] = useState(0);
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    // With no outcomes to choose from, there is nothing to correct: it is said, not left silent.
    if (options.data?.lists === null) {
      setNoList((count) => count + 1);
      return;
    }
    const effective = effectiveOf(
      at,
      { instant: entry.recorded.effectiveAt, what: 'การส่งต่อ' },
      Date.now(),
    );
    const found = {
      ...(outcome === '' && { outcome: NOT_CHOSEN }),
      ...('problems' in effective && effective.problems),
    };
    if (Object.keys(found).length > 0 || 'problems' in effective) {
      setProblems(found);
      stopped();
      return;
    }
    setProblems({});
    save.mutate({ referral: entry.handle, outcome, ...effective });
  };
  const referral = entry.referral;
  return (
    <HistoryPanel
      title="บันทึกผลการส่งต่อ"
      about={
        referral &&
        `ส่งต่อไป ${destinationText(referral)} เมื่อ ${thaiDateTimeOfInstant(entry.recorded.effectiveAt)}`
      }
      held={save.isPending}
      onClose={onClose}
      onSubmit={onSubmit}
      formRef={form}
    >
      {options.data ? (
        options.data.lists === null ? (
          <p className="rounded-lg border border-line bg-paper px-3 py-2 text-sm text-pretty">
            ยังไม่มีรายการผลการส่งต่อที่อนุมัติ จึงยังบันทึกผลไม่ได้
          </p>
        ) : (
          <RadioRows
            id={`${id}-outcome`}
            legend="ผลการส่งต่อ"
            legendClass={LEGEND}
            value={outcome}
            options={options.data.referralOutcomes.map(({ code, label }) => ({
              value: code,
              label,
            }))}
            error={problems.outcome}
            onChange={(chosen) => {
              setOutcome(chosen);
              setProblems({});
            }}
            tone="haze"
          />
        )
      ) : (
        <p className="text-mute">{options.isError ? 'โหลดรายการผลไม่สำเร็จ' : LOADING}</p>
      )}
      <MomentFields
        ids={{ on: `${id}-on`, time: `${id}-time` }}
        labels={{ on: 'วันที่ได้ผล', time: 'เวลา' }}
        value={at.at}
        errors={problems}
        onChange={(moment) => {
          setAt({ at: moment, timed: true });
          setProblems({});
        }}
      />
      {noList > 0 && (
        <SaveFailure
          key={noList}
          reason="ยังไม่มีรายการผลการส่งต่อที่อนุมัติ"
          whenNotSaved="บันทึกผลได้เมื่อมีรายการที่อนุมัติแล้ว"
        />
      )}
      {save.isError && (
        <SaveFailure
          key={save.submittedAt}
          failure={save.error}
          reasons={OUTCOME_REFUSAL}
          whenUnsure="ดูในประวัติก่อนบันทึกอีกครั้ง"
        />
      )}
    </HistoryPanel>
  );
}

/** A follow-up as its panel starts from when it is corrected: every value as it stands. */
function draftOf(entry: FollowUpEntry): FollowUpDraft {
  const destination = entry.referral?.destination;
  return {
    channel: entry.channel,
    result: entry.result,
    advice: [...entry.advice],
    measures: [...entry.measures],
    answers: Object.fromEntries(
      (entry.screening?.answers ?? []).map(({ item, answer }) => [item, answer]),
    ),
    referral: destination ? destination.kind : 'none',
    destination: destination?.kind === 'service_unit' ? destination.serviceUnitId : '',
    description: destination?.kind === 'other' ? (destination.description ?? '') : '',
    at: momentNow(Date.parse(entry.recorded.effectiveAt)),
    timed: false,
  };
}

/**
 * Putting a mistaken follow-up right with a reason (Spec #3 story 52): every value as it should
 * have been, starting from what stands. The original is kept. A referral whose outcome is
 * recorded keeps its destination, which the outcome belongs to.
 */
export function CorrectionPanel({
  entry,
  options,
  onSaved,
  onClose,
}: {
  entry: FollowUpEntry;
  options: UseQueryResult<FollowUpOptions>;
  onSaved: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const idOf = (field: FollowUpField | 'advice' | 'measures' | 'referral' | 'reason') =>
    `${id}-${field}`;
  const { form, stopped } = useFirstProblem();
  // Named once for the panel: sent again after no answer, it is recorded once.
  const [correction] = useState(() => crypto.randomUUID());
  const [draft, setDraft] = useState(() => draftOf(entry));
  const [reason, setReason] = useState('');
  const [problems, setProblems] = useState<FollowUpProblems & { reason?: string }>({});
  const save = useMutation({
    networkMode: 'always',
    mutationFn: correctFollowUp,
    onSuccess: onSaved,
  });
  const change = (changed: Partial<FollowUpDraft>) => {
    setDraft((before) => ({ ...before, ...changed }));
    setProblems({});
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const made = followUpOf(draft, { screening: options.data?.screening ?? null, now: Date.now() });
    const why = reason.trim();
    const found = {
      ...('problems' in made && made.problems),
      ...(why === '' && { reason: NOT_ENTERED }),
    };
    if ('problems' in made || why === '') {
      setProblems(found);
      stopped();
      return;
    }
    setProblems({});
    save.mutate({ correction, record: entry.handle, reason: why, ...made.values });
  };
  const kept = entry.referral?.outcome ? entry.referral : null;
  return (
    <HistoryPanel
      title="แก้ไขบันทึกการติดตาม"
      about={`บันทึกที่มีผล ${thaiDateTimeOfInstant(entry.recorded.effectiveAt)}`}
      held={save.isPending}
      onClose={onClose}
      onSubmit={onSubmit}
      formRef={form}
    >
      <FollowUpFields
        idOf={idOf}
        draft={draft}
        options={options}
        problems={problems}
        onChange={change}
        referralKept={
          kept && (
            <p className="rounded-lg border border-line bg-paper px-3 py-2 text-sm text-pretty">
              ส่งต่อ: {destinationText(kept)} — บันทึกผลแล้ว จึงเปลี่ยนหรือเอาออกไม่ได้
            </p>
          )
        }
      />
      <Field id={idOf('reason')} label="เหตุผลที่แก้ไข" error={problems.reason}>
        {(control) => (
          <input
            {...control}
            autoComplete="off"
            maxLength={MAX_CORRECTION_REASON_LENGTH}
            className={`${controlClass} ${invalidControl}`}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              setProblems({});
            }}
          />
        )}
      </Field>
      <p className="text-sm text-mute">บันทึกเดิมจะถูกเก็บไว้ในประวัติ</p>
      {save.isError && (
        <SaveFailure
          key={save.submittedAt}
          failure={save.error}
          reasons={CORRECTION_REFUSAL}
          whenUnsure={SAVE_AGAIN}
        />
      )}
    </HistoryPanel>
  );
}
