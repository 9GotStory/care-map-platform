import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { focusField } from '@/components/shell/focus-field';
import {
  controlClass,
  focusRing,
  secondaryButtonClass,
  textareaClass,
} from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import { PageReadState } from '@/components/shell/page-read-state';
import { smallLinkClass } from '@/components/shell/page-style';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { SavedNotice } from '@/components/shell/saved-notice';
import { usePageRead } from '@/lib/use-page-read';
import type { TransferRequest } from '@shared/schemas/transfer';
import { REASON_MAX_LENGTH } from '@shared/schemas/work-queues';
import { DIRECT_TRANSFER_REFUSAL, TRANSFER_REFUSAL } from './people-labels';
import {
  registrationOptionsQueryOptions,
  requestTransfer,
  transferPerson,
  usePersonChange,
  type PersonView,
} from './people-queries';

/** Everything in which the office's own Transfer differs from a unit's request for one. */
const WAYS = {
  request: {
    title: 'ขอโอนความรับผิดชอบ',
    submit: 'ส่งคำขอโอน',
    done: () => 'ส่งคำขอโอนให้ สสอ. แล้ว',
    reasonMissing: 'ระบุเหตุผลที่ขอโอน',
    effect: (current: string) =>
      `ระหว่างรอ สสอ. ตัดสิน หน่วยบริการหลักที่รับผิดชอบยังเป็น ${current} ถ้า สสอ. อนุมัติ หน่วยของคุณจะเปิดหน้าบุคคลนี้ไม่ได้อีก`,
    refusals: TRANSFER_REFUSAL,
    send: requestTransfer,
  },
  direct: {
    title: 'โอนความรับผิดชอบ',
    submit: 'โอนความรับผิดชอบ',
    done: (to: string) => `โอนไป ${to} แล้ว`,
    reasonMissing: 'ระบุเหตุผลที่โอน',
    effect: (current: string, to = 'หน่วยที่เลือก') =>
      `มีผลทันที ${to} จะเป็นหน่วยบริการหลักที่รับผิดชอบ และ ${current} จะเปิดหน้าบุคคลนี้ไม่ได้อีก`,
    refusals: DIRECT_TRANSFER_REFUSAL,
    send: transferPerson,
  },
} as const;
type Way = keyof typeof WAYS;

/**
 * Moving the Person to another unit: a unit asks the District Health Office for it (#1 story
 * 96), the office does it itself (Spec #4 story 114). Offered only where the server says this
 * reader may, and the server decides again.
 */
export function TransferAction({ handle, person }: { handle: string; person: PersonView }) {
  const [step, setStep] = useState<'idle' | 'open' | 'cancelled' | 'sent'>('idle');
  const opener = useRef<HTMLButtonElement>(null);
  // Cancelling gives the keyboard back to what opened the form.
  useEffect(() => {
    if (step === 'cancelled') opener.current?.focus();
  }, [step]);
  const { responsibleUnit } = person;
  const way: Way | null = person.canTransfer
    ? 'direct'
    : person.canRequestTransfer
      ? 'request'
      : null;
  // What was done is kept: once sent, a unit may ask no more.
  const [done, setDone] = useState<string | null>(null);
  // Once a unit may ask again, what it sent before is settled and no longer news.
  if (step === 'sent' && way !== 'request') {
    return (
      <SavedNotice>
        <strong>{done}</strong>
      </SavedNotice>
    );
  }
  if (way === null || responsibleUnit.kind !== 'unit') return null;
  if (step === 'open') {
    return (
      <TransferForm
        handle={handle}
        way={way}
        current={responsibleUnit}
        onCancel={() => setStep('cancelled')}
        onSent={(to) => {
          setDone(WAYS[way].done(to));
          setStep('sent');
        }}
      />
    );
  }
  return (
    <button
      ref={opener}
      type="button"
      onClick={() => setStep('open')}
      className={`${smallLinkClass} text-left`}
    >
      {WAYS[way].title}…
    </button>
  );
}

function TransferForm({
  handle,
  way,
  current,
  onCancel,
  onSent,
}: {
  handle: string;
  way: Way;
  current: { serviceUnitId: string; name: string };
  onCancel: () => void;
  onSent: (receivingUnit: string) => void;
}) {
  const { title: name, submit, reasonMissing, effect, refusals, send } = WAYS[way];
  const id = useId();
  const options = useQuery(registrationOptionsQueryOptions);
  const read = usePageRead(options);
  const [receivingUnitId, setReceivingUnitId] = useState('');
  const receivingUnit = options.data?.serviceUnits.find(
    (unit) => unit.serviceUnitId === receivingUnitId,
  );
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const request = usePersonChange(
    handle,
    (input: TransferRequest) => send(handle, input),
    () => onSent(receivingUnit?.name ?? ''),
  );
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const unitProblem = receivingUnitId === '' ? 'เลือกหน่วยที่จะรับดูแลต่อ' : undefined;
  const reasonProblem = reason.trim() === '' ? reasonMissing : undefined;
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (request.isPending) return;
    request.reset();
    setTried(true);
    if (unitProblem ?? reasonProblem) {
      focusField(unitProblem ? `${id}-unit` : `${id}-reason`);
      return;
    }
    request.mutate({ receivingUnitId, reason: reason.trim() });
  };
  return (
    <form
      noValidate
      aria-labelledby={`${id}-title`}
      onSubmit={onSubmit}
      className="space-y-3 rounded-lg border border-line p-3"
    >
      <h3
        id={`${id}-title`}
        ref={title}
        tabIndex={-1}
        className={`rounded-[4px] font-semibold ${focusRing}`}
      >
        {name}
      </h3>
      {read.status !== 'ready' ? (
        <PageReadState read={read} title="โหลดรายชื่อหน่วยบริการไม่สำเร็จ" />
      ) : (
        <>
          <Field id={`${id}-unit`} label="หน่วยที่จะรับดูแลต่อ" error={tried ? unitProblem : undefined}>
            {(control) => (
              <select
                {...control}
                value={receivingUnitId}
                onChange={(event) => setReceivingUnitId(event.target.value)}
                className={`${controlClass} ${invalidControl}`}
              >
                <option value="">เลือกหน่วย</option>
                {options.data?.serviceUnits
                  .filter((unit) => unit.serviceUnitId !== current.serviceUnitId)
                  .map((unit) => (
                    <option key={unit.serviceUnitId} value={unit.serviceUnitId}>
                      {unit.name}
                    </option>
                  ))}
              </select>
            )}
          </Field>
          <Field id={`${id}-reason`} label="เหตุผล" error={tried ? reasonProblem : undefined}>
            {(control) => (
              <textarea
                {...control}
                value={reason}
                maxLength={REASON_MAX_LENGTH}
                onChange={(event) => setReason(event.target.value)}
                className={`${textareaClass} ${invalidControl}`}
              />
            )}
          </Field>
          <p className="text-sm text-pretty text-mute">
            {effect(current.name, receivingUnit?.name)}
          </p>
        </>
      )}
      {request.isError && <SaveFailure failure={request.error} reasons={refusals} />}
      <div className="flex flex-wrap items-center gap-4 max-sm:flex-col max-sm:items-stretch">
        {read.status === 'ready' && (
          <SaveButton
            label={submit}
            saving={request.isPending}
            className={`${secondaryButtonClass} max-sm:w-full`}
          />
        )}
        <button type="button" onClick={onCancel} className={`${smallLinkClass} justify-center`}>
          ยกเลิก
        </button>
      </div>
    </form>
  );
}
