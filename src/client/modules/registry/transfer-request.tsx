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
import { TRANSFER_REFUSAL } from './people-labels';
import {
  registrationOptionsQueryOptions,
  requestTransfer,
  usePersonChange,
  type PersonView,
} from './people-queries';

/**
 * Asking the District Health Office to move the Person to another unit (#1 story 96):
 * offered only where the server says this reader may ask, and the server decides again.
 */
export function TransferRequestAction({ handle, person }: { handle: string; person: PersonView }) {
  const [step, setStep] = useState<'idle' | 'open' | 'cancelled' | 'sent'>('idle');
  const opener = useRef<HTMLButtonElement>(null);
  // Cancelling gives the keyboard back to what opened the form.
  useEffect(() => {
    if (step === 'cancelled') opener.current?.focus();
  }, [step]);
  const { responsibleUnit } = person;
  if (step === 'sent') {
    return (
      <SavedNotice>
        <strong>ส่งคำขอโอนให้ สสอ. แล้ว</strong>
      </SavedNotice>
    );
  }
  if (!person.canRequestTransfer || responsibleUnit.kind !== 'unit') return null;
  if (step === 'open') {
    return (
      <TransferForm
        handle={handle}
        current={responsibleUnit}
        onCancel={() => setStep('cancelled')}
        onSent={() => setStep('sent')}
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
      ขอโอนความรับผิดชอบ…
    </button>
  );
}

function TransferForm({
  handle,
  current,
  onCancel,
  onSent,
}: {
  handle: string;
  current: { serviceUnitId: string; name: string };
  onCancel: () => void;
  onSent: () => void;
}) {
  const id = useId();
  const options = useQuery(registrationOptionsQueryOptions);
  const read = usePageRead(options);
  const [receivingUnitId, setReceivingUnitId] = useState('');
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const request = usePersonChange(
    handle,
    (input: TransferRequest) => requestTransfer(handle, input),
    onSent,
  );
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const unitProblem = receivingUnitId === '' ? 'เลือกหน่วยที่จะรับดูแลต่อ' : undefined;
  const reasonProblem = reason.trim() === '' ? 'ระบุเหตุผลที่ขอโอน' : undefined;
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
        ขอโอนความรับผิดชอบ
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
            ระหว่างรอ สสอ. ตัดสิน หน่วยบริการหลักที่รับผิดชอบยังเป็น {current.name}
          </p>
        </>
      )}
      {request.isError && <SaveFailure failure={request.error} reasons={TRANSFER_REFUSAL} />}
      <div className="flex flex-wrap items-center gap-4 max-sm:flex-col max-sm:items-stretch">
        {read.status === 'ready' && (
          <SaveButton
            label="ส่งคำขอโอน"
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
