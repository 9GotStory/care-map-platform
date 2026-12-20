import {
  MAX_OVERRIDE_REASON_LENGTH,
  PRIORITY_LEVELS,
  type PriorityLevel,
} from '@shared/schemas/evacuation-priority';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  irreversibleButtonClass,
  primaryButtonClass,
  textareaClass,
} from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { SyntheticDataLabel } from '@/components/shell/synthetic-data-label';
import { sessionQueryOptions, showsSyntheticDataLabel } from '@/features/session/queries';
import { effectiveText } from '@/lib/recorded-by';
import { OVERRIDE_REFUSAL } from './flood-labels';
import { overridePriority, withdrawOverride, type ListedPerson } from './flood-queries';
import { PanelActions, PanelCancel, PanelDialog } from './panel-dialog';
import { calculatedText, overriddenBy, PRIORITY_WORD } from './priority-labels';
import { PriorityBars } from './priority-mark';
import { RadioRows } from './radio-rows';
import { recorderText } from './status-labels';

/** Overriding the priority, or withdrawing the override in force: both need a reason (stories 56 and 58). */
type Mode = 'override' | 'withdrawal';

interface Problems {
  level?: string;
  reason?: string;
}

const MISSING_REASON: Record<Mode, string> = {
  override: 'ระบุเหตุผลที่ปรับ',
  withdrawal: 'ระบุเหตุผลที่ถอนการปรับ',
};

/**
 * Overriding one person's Evacuation Priority within this event, or withdrawing the override in
 * force (Spec #2 stories 56–59): the Update Panel's form, a bottom sheet on a phone. The
 * calculated value stays in view, and is never what is changed.
 */
export function OverridePanel({
  eventId,
  person,
  onSaved,
  onClose,
}: {
  eventId: string;
  person: ListedPerson;
  /** Saved: what it did, in words. */
  onSaved: (text: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const session = useQuery(sessionQueryOptions);
  const form = useRef<HTMLFormElement>(null);
  const [openedAt] = useState(() => Date.now());
  const [mode, setMode] = useState<Mode>('override');
  const [level, setLevel] = useState<PriorityLevel | ''>('');
  const [reason, setReason] = useState('');
  const [problems, setProblems] = useState<Problems>({});
  const [attempts, setAttempts] = useState(0);
  // A save stopped before sending: the keyboard goes to the first thing to correct.
  useEffect(() => {
    if (attempts === 0) return;
    form.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"], fieldset[aria-describedby] input')
      ?.focus();
  }, [attempts]);

  const { handle, fullName, priority, priorityOverride: inForce } = person;
  const save = useMutation({
    // Without a signal it fails at once and says so, rather than waiting to be sent unseen.
    networkMode: 'always',
    mutationFn: (change: { level: PriorityLevel; reason: string } | { reason: string }) =>
      'level' in change
        ? overridePriority(eventId, { person: handle, ...change })
        : withdrawOverride(eventId, { person: handle, ...change }),
    onSuccess: (_, change) =>
      onSaved(
        'level' in change
          ? `ปรับความสำคัญของ ${fullName} เป็น ${PRIORITY_WORD[change.level]} แล้ว`
          : `ถอนการปรับความสำคัญของ ${fullName} แล้ว`,
      ),
  });
  const reasonField = useRef<HTMLTextAreaElement>(null);
  // Turned to a withdrawal: a reason written for the override is never sent as its own, and
  // the keyboard, whose button has gone, goes to the reason it needs.
  const choose = (next: Mode) => {
    setMode(next);
    setReason('');
    setProblems({});
    save.reset();
  };
  useEffect(() => {
    if (mode === 'withdrawal') reasonField.current?.focus();
  }, [mode]);
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const given = reason.trim();
    const found: Problems = {
      ...(mode === 'override' && level === '' ? { level: 'เลือกระดับความสำคัญ' } : {}),
      ...(given === '' ? { reason: MISSING_REASON[mode] } : {}),
    };
    setProblems(found);
    if (Object.keys(found).length > 0) {
      setAttempts((count) => count + 1);
      return;
    }
    save.mutate(mode === 'override' && level !== '' ? { level, reason: given } : { reason: given });
  };
  const { villageNumber, name: villageName } = person.village;
  const calculated = `${calculatedText(priority)}${
    priority.criteriaVersion === null ? '' : ` (เกณฑ์ ${priority.criteriaVersion})`
  }`;
  return (
    <PanelDialog labelledBy={`${id}-title`} held={save.isPending} onClose={onClose}>
      <form ref={form} noValidate onSubmit={onSubmit}>
        <div className="flex items-start justify-between gap-3">
          <h2 id={`${id}-title`} className="text-title font-bold">
            ปรับความสำคัญ
          </h2>
          {/* The sheet covers the one in the event strip, and this names a person. */}
          {showsSyntheticDataLabel(session.data) && <SyntheticDataLabel />}
        </div>
        <p className="text-sm break-words text-mute">
          {person.orderNumber !== null && `ลำดับ ${person.orderNumber} · `}
          {fullName} · ม.{villageNumber} {villageName}
        </p>
        {inForce && (
          <div className="mt-1 text-sm break-words">
            <p>
              ตอนนี้: <b className="font-semibold">{PRIORITY_WORD[inForce.level]}</b>{' '}
              <span className="text-mute">
                {overriddenBy(inForce)} {effectiveText(inForce.recorded.enteredAt, openedAt)}{' '}
                {recorderText(inForce.recorded)}
              </span>
            </p>
            <p>เหตุผล: {inForce.reason}</p>
          </div>
        )}
        <p className="mt-1 text-sm break-words">{calculated}</p>
        <div className="mt-3 space-y-3">
          {mode === 'override' ? (
            <RadioRows
              id={`${id}-level`}
              legend="ระดับที่ปรับเป็น"
              legendClass="sr-only"
              value={level}
              options={PRIORITY_LEVELS.map((value) => ({
                value,
                label: PRIORITY_WORD[value],
                glyph: <PriorityBars level={value} />,
              }))}
              error={problems.level}
              onChange={(chosen) => {
                setLevel(chosen);
                setProblems({});
              }}
            />
          ) : (
            <p className="font-semibold text-pretty">ถอนการปรับ ความสำคัญจะกลับเป็นค่าที่คำนวณได้</p>
          )}
          <Field id={`${id}-reason`} label="เหตุผล" error={problems.reason}>
            {(control) => (
              <textarea
                {...control}
                ref={reasonField}
                value={reason}
                maxLength={MAX_OVERRIDE_REASON_LENGTH}
                onChange={(event) => {
                  setReason(event.target.value);
                  setProblems({});
                }}
                className={`${textareaClass} ${invalidControl}`}
              />
            )}
          </Field>
          <p className="text-sm text-mute tabular-nums">
            {reason.length}/{MAX_OVERRIDE_REASON_LENGTH}
          </p>
          {save.isError && (
            <SaveFailure
              key={save.submittedAt}
              failure={save.error}
              reasons={OVERRIDE_REFUSAL}
              whenUnsure="โหลดรายชื่อใหม่ดูก่อนบันทึกอีกครั้ง"
            />
          )}
        </div>
        <PanelActions>
          <PanelCancel held={save.isPending} onClose={onClose} />
          {mode === 'override' ? (
            <SaveButton
              label="บันทึก"
              saving={save.isPending}
              className={`${primaryButtonClass} h-[46px] flex-1 sm:h-[46px]`}
            />
          ) : (
            <SaveButton
              label="ถอนการปรับ"
              saving={save.isPending}
              className={`${irreversibleButtonClass} h-[46px] flex-1 sm:h-[46px]`}
            />
          )}
          {inForce && mode === 'override' && (
            // Apart from the rest, and asked again before anything is withdrawn (DESIGN.md, Buttons).
            <>
              {/* 22px before it, a rule across on a phone, where it stands on a row of its own. */}
              <span
                aria-hidden="true"
                className="mr-2.5 ml-3.5 h-[30px] w-px bg-line max-sm:mx-0 max-sm:mt-3.5 max-sm:h-px max-sm:w-full"
              />
              <button
                type="button"
                aria-disabled={save.isPending}
                onClick={() => {
                  if (!save.isPending) choose('withdrawal');
                }}
                className={`${irreversibleButtonClass} h-[46px] sm:h-[46px] max-sm:w-full aria-disabled:cursor-not-allowed`}
              >
                ถอนการปรับ…
              </button>
            </>
          )}
        </PanelActions>
      </form>
    </PanelDialog>
  );
}
