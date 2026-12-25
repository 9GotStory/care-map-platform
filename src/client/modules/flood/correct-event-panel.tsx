import {
  MAX_CORRECTION_REASON_LENGTH,
  MAX_EVENT_NAME_LENGTH,
  type CorrectFloodEvent,
} from '@shared/schemas/flood-event';
import { useMutation } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { controlClass, primaryButtonClass, textareaClass } from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import { FormSheet } from '@/components/shell/form-sheet';
import { MomentFields } from '@/components/shell/moment-fields';
import { SaveFailure } from '@/components/shell/save-failure';
import { useFirstProblem } from '@/components/shell/use-first-problem';
import { NOT_ENTERED } from '@/lib/date-draft';
import { failureCode } from '@/lib/failure-code';
import { momentNow, momentOf, type MomentDraft, type MomentPart } from '@/lib/moment-draft';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import {
  lastChangeText,
  UNANSWERED,
  useChangedSince,
  useReadEventAgain,
  type ChangeOutcome,
  type CoordinatedEvent,
} from './coordinated-event';
import { DECLARE_FIELD_LABEL } from './declare-draft';
import { correctionReasonsFor, isFinalRefusal } from './flood-labels';
import { correctFloodEvent } from './flood-queries';

type Problems = Partial<Record<'name' | 'reason' | MomentPart, string>>;

const sameTime = (one: string, other: string) => Date.parse(one) === Date.parse(other);

/** What a correction made of the event, in words. */
const correctedText = (from: CoordinatedEvent, { name, startedAt }: CorrectFloodEvent) =>
  [
    ...(name === from.name ? [] : [`ชื่อเป็น “${name}”`]),
    ...(sameTime(startedAt, from.startedAt)
      ? []
      : [`เวลาเริ่มเป็น ${thaiDateTimeOfInstant(startedAt)}`]),
  ].join(' · ');

/** Correcting an open event's name or start time, with a reason (Spec #2 story 10). */
export function CorrectEventPanel({
  opened,
  onDone,
  onClose,
}: {
  /** The event as it stood when the panel was opened. */
  opened: CoordinatedEvent;
  onDone: (outcome: ChangeOutcome) => void;
  onClose: () => void;
}) {
  const id = useId();
  const readAgain = useReadEventAgain(opened.eventId);
  const changedSince = useChangedSince(opened.eventId);
  // What is typed corrects this. It moves on only when the event turns out to have been corrected.
  const [from, setFrom] = useState(opened);
  // Only what was typed over: anything else stays as the event has it.
  const [typed, setTyped] = useState<{ name?: string; started?: MomentDraft }>({});
  const [reason, setReason] = useState('');
  const [problems, setProblems] = useState<Problems>({});
  const stopped = useFirstProblem();
  const name = typed.name ?? from.name;
  const started = typed.started ?? momentNow(Date.parse(from.startedAt));
  const version = from.coordination.correctionVersion;

  const save = useMutation({
    // Without a signal it fails at once and says so, rather than waiting to be sent unseen.
    networkMode: 'always',
    mutationFn: (correction: CorrectFloodEvent) => correctFloodEvent(opened.eventId, correction),
    onSuccess: async ({ changedAt }, sent) => {
      await readAgain();
      onDone({
        kind: 'saved',
        text: `แก้แล้ว: ${correctedText(from, sent)} เมื่อ ${thaiDateTimeOfInstant(changedAt)}`,
      });
    },
    onError: async (failure, sent) => {
      const now = await changedSince(
        failure,
        'CHANGED_MEANWHILE',
        ({ coordination: { correctionVersion } }) => correctionVersion,
        sent.version,
      );
      if (!now) return;
      if (now.name !== sent.name || !sameTime(now.startedAt, sent.startedAt)) return setFrom(now);
      const changed = `แก้${lastChangeText(now, 'correction')}`;
      onDone({
        kind: 'already',
        ...(failureCode(failure) === undefined
          ? {
              what: UNANSWERED,
              details: ['ชื่อและเวลาเริ่มตอนนี้เป็นตามที่คุณกรอกแล้ว', changed],
            }
          : {
              what: 'มีคนแก้เป็นแบบนี้ไปก่อนแล้ว',
              details: ['เหตุผลที่คุณกรอกไม่ได้บันทึก', changed],
            }),
      });
    },
  });

  /** The correction as typed, or what stops it; the server decides again. */
  function checked(): CorrectFloodEvent | Problems {
    const found: Problems = {};
    if (name.trim() === '') found.name = NOT_ENTERED;
    if (reason.trim() === '') found.reason = 'ระบุเหตุผลที่แก้';
    const moment = momentOf(started, Date.now());
    if ('problems' in moment) {
      for (const { part, message } of moment.problems) found[part] = message;
      return found;
    }
    const startedAt = moment.instant;
    const declaredAt = from.history.find(({ kind }) => kind === 'declared')?.changedAt;
    if (declaredAt !== undefined && Date.parse(startedAt) > Date.parse(declaredAt)) {
      found.time = `ต้องไม่หลังเวลาที่ประกาศเหตุการณ์ (${thaiDateTimeOfInstant(declaredAt)})`;
    } else if (name.trim() === from.name && sameTime(startedAt, from.startedAt)) {
      found.name = 'ยังเหมือนเดิม แก้ชื่อหรือเวลาเริ่มอย่างน้อยหนึ่งอย่าง';
    }
    return Object.keys(found).length > 0
      ? found
      : { name: name.trim(), startedAt, reason: reason.trim(), version };
  }
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (save.isPending) return;
    const correction = checked();
    if ('version' in correction) {
      setProblems({});
      save.mutate(correction);
    } else {
      setProblems(correction);
      stopped(event);
    }
  };
  const change = (next: typeof typed) => {
    setTyped({ ...typed, ...next });
    // What was wrong is said again on the next try, never of what is being corrected.
    setProblems({ reason: problems.reason });
  };
  // Said once the event turned out to have been corrected since the save was made.
  const nowStands =
    save.isError && save.variables.version !== version
      ? `ตอนนี้คือ “${from.name}” เริ่ม ${thaiDateTimeOfInstant(from.startedAt)} แก้${lastChangeText(from, 'correction')} ตรวจแล้วบันทึกอีกครั้ง`
      : undefined;
  return (
    <FormSheet
      title="แก้ชื่อหรือเวลาเริ่ม"
      about={
        <p className="text-sm text-pretty text-mute">
          ชื่อและเวลาเดิมยังอยู่ในประวัติเหตุการณ์ ทุกคนที่เปิดเหตุการณ์นี้เห็นเหตุผลได้
        </p>
      }
      busy={save.isPending}
      submit={{ className: primaryButtonClass }}
      onClose={onClose}
      onSubmit={onSubmit}
    >
      <Field id={`${id}-name`} label={DECLARE_FIELD_LABEL.name} error={problems.name}>
        {(control) => (
          <input
            {...control}
            maxLength={MAX_EVENT_NAME_LENGTH}
            autoComplete="off"
            className={`${controlClass} ${invalidControl}`}
            value={name}
            onChange={(event) => change({ name: event.target.value })}
          />
        )}
      </Field>
      <MomentFields
        ids={{ on: `${id}-on`, time: `${id}-time` }}
        labels={{ on: DECLARE_FIELD_LABEL.startedOn, time: DECLARE_FIELD_LABEL.startedTime }}
        value={started}
        errors={problems}
        onChange={(moment) => change({ started: moment })}
      />
      <Field id={`${id}-reason`} label="เหตุผล" error={problems.reason}>
        {(control) => (
          <textarea
            {...control}
            value={reason}
            maxLength={MAX_CORRECTION_REASON_LENGTH}
            onChange={(event) => {
              setReason(event.target.value);
              setProblems({ ...problems, reason: undefined });
            }}
            className={`${textareaClass} ${invalidControl}`}
          />
        )}
      </Field>
      {save.isError && (
        <SaveFailure
          key={save.submittedAt}
          failure={save.error}
          reasons={correctionReasonsFor(save.error)}
          whenNotSaved={nowStands ?? (isFinalRefusal(save.error) ? null : undefined)}
          whenUnsure={nowStands ?? 'กดบันทึกอีกครั้งได้ ระบบจะบันทึกเพียงครั้งเดียว'}
        />
      )}
    </FormSheet>
  );
}
