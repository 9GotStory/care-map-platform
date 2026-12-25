import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { smallLinkClass } from '@/components/shell/page-style';
import { SaveFailure } from '@/components/shell/save-failure';
import { DecisionForm } from './decision-form';
import { TRANSFER_WITHDRAWAL_REFUSAL } from './people-labels';
import { PEOPLE_KEY, PERSON_KEY } from './people-queries';
import { UNIT_TRANSFERS_KEY, withdrawTransfer } from './unit-transfer-queries';

const ENDED_FIRST = 'คำขอนี้สิ้นสุดไปก่อนแล้ว โหลดหน้านี้ใหม่เพื่อดูผล';

interface Withdrawal {
  /** The request's own handle. */
  request: string;
  /** Whose request it is, where the page is not theirs. */
  about?: string;
  /** Once what shows the request was read again, to say there that it is withdrawn. */
  onWithdrawn: () => void;
}

/** The way for a unit to take back a Transfer request it made, while it waits (Spec #4 story 110). */
export function WithdrawTransfer(withdrawal: Withdrawal) {
  const [step, setStep] = useState<'idle' | 'open' | 'kept'>('idle');
  const opener = useRef<HTMLButtonElement>(null);
  // Not withdrawing gives the keyboard back to what opened the form.
  useEffect(() => {
    if (step === 'kept') opener.current?.focus();
  }, [step]);
  if (step === 'open') return <WithdrawalForm {...withdrawal} onKept={() => setStep('kept')} />;
  const { about } = withdrawal;
  return (
    <button
      ref={opener}
      type="button"
      onClick={() => setStep('open')}
      aria-label={about && `ถอนคำขอ… ${about}`}
      className={`${smallLinkClass} text-left`}
    >
      ถอนคำขอ…
    </button>
  );
}

function WithdrawalForm({
  request,
  about,
  onWithdrawn,
  onKept,
}: Withdrawal & { onKept: () => void }) {
  const [reason, setReason] = useState('');
  const queryClient = useQueryClient();
  const withdraw = useMutation({
    mutationFn: () => withdrawTransfer(request, { reason: reason.trim() }),
    onSuccess: async () => {
      await Promise.all(
        [PERSON_KEY, PEOPLE_KEY, UNIT_TRANSFERS_KEY].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      );
      onWithdrawn();
    },
  });
  return (
    <DecisionForm
      title={about ? `ถอนคำขอโอน: ${about}` : 'ถอนคำขอโอน'}
      takesFocus
      reason={reason}
      setReason={setReason}
      reasonMissing="ระบุเหตุผลที่ถอน"
      action="ถอนคำขอ"
      effect="สสอ. จะไม่ตัดสินคำขอนี้อีก หน่วยที่รับผิดชอบไม่เปลี่ยน และขอโอนใหม่ได้"
      saving={withdraw.isPending}
      failure={
        withdraw.isError && (
          <SaveFailure
            key={withdraw.submittedAt}
            failure={withdraw.error}
            // The unit's own list tells what became of it, and there needs reading again.
            reasons={
              about
                ? { ...TRANSFER_WITHDRAWAL_REFUSAL, ITEM_ALREADY_DECIDED: ENDED_FIRST }
                : TRANSFER_WITHDRAWAL_REFUSAL
            }
          />
        )
      }
      clearFailure={withdraw.reset}
      onDecide={() => withdraw.mutate()}
    >
      {/* Never "ยกเลิก", which beside a request reads as calling the request off. */}
      <button type="button" onClick={onKept} className={`${smallLinkClass} justify-center`}>
        ไม่ถอน
      </button>
    </DecisionForm>
  );
}
