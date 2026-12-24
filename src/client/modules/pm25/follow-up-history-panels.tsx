import { MAX_CORRECTION_REASON_LENGTH } from '@shared/schemas/pm25-follow-up';
import { useMutation, type UseQueryResult } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { controlClass } from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import { LOADING } from '@/components/shell/loading-placeholder';
import { MomentFields } from '@/components/shell/moment-fields';
import { RadioRows } from '@/components/shell/radio-rows';
import { SaveFailure } from '@/components/shell/save-failure';
import { NOT_ENTERED } from '@/lib/date-draft';
import { momentNow, type MomentDraft } from '@/lib/moment-draft';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { effectiveOf, NOT_CHOSEN } from './effective-draft';
import {
  followUpOf,
  type FollowUpDraft,
  type FollowUpProblems,
  type ScreeningInForce,
} from './follow-up-draft';
import { destinationText, type FollowUpEntry } from './follow-up-entry';
import { FollowUpFields, Note, type FollowUpFieldId } from './follow-up-fields';
import { CORRECTION_REFUSAL, howText, OUTCOME_REFUSAL, SAVE_AGAIN } from './follow-up-labels';
import {
  correctFollowUp,
  recordReferralOutcome,
  type FollowUpOptions,
} from './follow-up-record-queries';
import { Pm25Sheet } from './pm25-sheet';
import { useFirstProblem } from '@/components/shell/use-first-problem';
import { savedText } from './pm25-labels';
import { legendClass } from './pm25-style';

const About = ({ children }: { children: string }) => (
  <p className="text-sm break-words text-mute">{children}</p>
);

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
  /** Saved, with what is said of it. */
  onSaved: (text: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const stopped = useFirstProblem();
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
    onSuccess: (_answer, { outcome: chosen, effectiveAt }) => {
      const label = options.data?.referralOutcomes.find(({ code }) => code === chosen)?.label;
      const now = Date.now();
      // Left as it was, the time is when it was saved.
      onSaved(
        savedText(
          `บันทึกผลการส่งต่อแล้ว: ${label ?? chosen}`,
          effectiveAt ?? new Date(now).toISOString(),
          now,
        ),
      );
    },
  });
  // Each try at saving with no outcomes to choose from, said anew each time.
  const [triesWithoutList, setTriesWithoutList] = useState(0);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (options.data?.lists === null) {
      setTriesWithoutList((count) => count + 1);
      return;
    }
    const effective = effectiveOf(
      at,
      { instant: entry.recorded.effectiveAt, what: 'การส่งต่อ' },
      Date.now(),
    );
    const stopping = {
      ...(outcome === '' && { outcome: NOT_CHOSEN }),
      ...('problems' in effective && effective.problems),
    };
    if (Object.keys(stopping).length > 0 || 'problems' in effective) {
      setProblems(stopping);
      stopped(event);
      return;
    }
    setProblems({});
    save.mutate({ referral: entry.handle, outcome, ...effective });
  };
  const referral = entry.referral;
  return (
    <Pm25Sheet
      title="บันทึกผลการส่งต่อ"
      about={
        referral && (
          <About>{`ส่งต่อไป ${destinationText(referral)} เมื่อ ${thaiDateTimeOfInstant(entry.recorded.effectiveAt)}`}</About>
        )
      }
      saving={save.isPending}
      onClose={onClose}
      onSubmit={onSubmit}
    >
      {options.data ? (
        options.data.lists === null ? (
          <Note>ยังไม่มีรายการผลการส่งต่อที่อนุมัติ จึงยังบันทึกผลไม่ได้</Note>
        ) : (
          <RadioRows
            id={`${id}-outcome`}
            legend="ผลการส่งต่อ"
            legendClass={legendClass}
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
      {triesWithoutList > 0 && (
        <SaveFailure
          key={triesWithoutList}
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
    </Pm25Sheet>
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
 * The screening a correction is checked against: the one in force, or while the lists are not
 * loaded the one the follow-up holds, so that answers it was not shown are kept as they were.
 */
function screeningFor(
  entry: FollowUpEntry,
  options: FollowUpOptions | undefined,
): ScreeningInForce | null {
  if (options) return options.screening;
  const held = entry.screening;
  return held && { version: held.version, items: held.answers.map(({ item }) => ({ code: item })) };
}

/**
 * Putting a mistaken follow-up right with a reason (Spec #3 story 52): every value as it should
 * have been, starting from what stands. The original is kept. A referral whose outcome is
 * recorded keeps its destination, which the outcome belongs to, so the Person stays reached.
 */
export function CorrectionPanel({
  entry,
  options,
  onSaved,
  onClose,
}: {
  entry: FollowUpEntry;
  options: UseQueryResult<FollowUpOptions>;
  /** Saved, with what is said of it. */
  onSaved: (text: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const idOf = (field: FollowUpFieldId | 'reason') => `${id}-${field}`;
  const stopped = useFirstProblem();
  // Named once for the panel: sent again after no answer, it is recorded once.
  const [correction] = useState(() => crypto.randomUUID());
  const [draft, setDraft] = useState(() => draftOf(entry));
  const [reason, setReason] = useState('');
  const [problems, setProblems] = useState<FollowUpProblems & { reason?: string }>({});
  const kept = entry.referral?.outcome ? entry.referral : null;
  const save = useMutation({
    networkMode: 'always',
    mutationFn: correctFollowUp,
    onSuccess: (_answer, values) =>
      onSaved(
        savedText(
          `แก้ไขบันทึกการติดตามแล้ว: ${howText(values)}`,
          // Left as it was, the time is the follow-up's own.
          values.effectiveAt ?? entry.recorded.effectiveAt,
          Date.now(),
        ),
      ),
  });
  const change = (changed: Partial<FollowUpDraft>) => {
    setDraft((before) => ({ ...before, ...changed }));
    setProblems({});
  };
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const followUp = followUpOf(draft, {
      screening: screeningFor(entry, options.data),
      now: Date.now(),
    });
    const why = reason.trim();
    const stopping = {
      ...('problems' in followUp && followUp.problems),
      ...(kept &&
        draft.result === 'unreachable' && {
          result: `ส่งต่อไป ${destinationText(kept)} และบันทึกผลแล้ว จึงต้องเป็นติดต่อได้`,
        }),
      ...(why === '' && { reason: NOT_ENTERED }),
    };
    if ('problems' in followUp || Object.keys(stopping).length > 0) {
      setProblems(stopping);
      stopped(event);
      return;
    }
    setProblems({});
    save.mutate({ correction, record: entry.handle, reason: why, ...followUp.values });
  };
  return (
    <Pm25Sheet
      title="แก้ไขบันทึกการติดตาม"
      about={<About>{`บันทึกที่มีผล ${thaiDateTimeOfInstant(entry.recorded.effectiveAt)}`}</About>}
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
        referralKept={
          kept && <Note>ส่งต่อ: {destinationText(kept)} — บันทึกผลแล้ว จึงเปลี่ยนหรือเอาออกไม่ได้</Note>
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
    </Pm25Sheet>
  );
}
