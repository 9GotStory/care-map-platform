import { useMutation } from '@tanstack/react-query';
import { SaveFailure } from '@/components/shell/save-failure';
import { failureCode } from '@/lib/failure-code';
import { DecisionForm } from './decision-form';
import { TRANSFER_DECISION_REFUSAL } from './people-labels';
import { useReasonDraft } from './reason-draft';
import { decideTransfer, type TransferAnswer } from './transfer-queries';

const APPROVE = 'อนุมัติการโอน';
const REJECT = 'ไม่อนุมัติ';

/** What changed about the Person since the request was opened: it is shown again as it is now. */
const OUTDATED: readonly (string | undefined)[] = [
  'PERSON_NOT_ACTIVE',
  'PERSON_DECEASED',
  'RESPONSIBLE_UNIT_CHANGED',
];

/** Approves a Transfer request or not, with one reason for either (Spec #4 stories 10, 112, 113). */
export function TransferDecisionForm({
  requestHandle,
  from,
  to,
  canApprove,
  onDecided,
  onOvertaken,
  readAgain,
}: {
  requestHandle: string;
  from: string;
  to: string;
  canApprove: boolean;
  onDecided: (answer: TransferAnswer) => Promise<void>;
  /** It was decided, withdrawn or cancelled first. */
  onOvertaken: () => Promise<void>;
  readAgain: () => Promise<void>;
}) {
  const { reason, setReason, forget } = useReasonDraft(requestHandle);
  const decide = useMutation({
    mutationFn: (answer: TransferAnswer) =>
      decideTransfer(requestHandle, answer, { reason: reason.trim() }),
    onSuccess: async (_, answer) => {
      forget();
      await onDecided(answer);
    },
    onError: async (failure) => {
      const code = failureCode(failure);
      if (code === 'ITEM_ALREADY_DECIDED') await onOvertaken();
      else if (OUTDATED.includes(code)) await readAgain();
    },
  });
  const saving = (answer: TransferAnswer) => decide.isPending && decide.variables === answer;
  const reject = {
    action: REJECT,
    saving: saving('rejection'),
    onDecide: () => decide.mutate('rejection'),
  };
  const approve = {
    action: APPROVE,
    saving: saving('approval'),
    onDecide: () => decide.mutate('approval'),
  };
  return (
    <DecisionForm
      title="ตัดสินคำขอนี้"
      reason={reason}
      setReason={setReason}
      {...(canApprove ? { ...approve, other: reject } : reject)}
      effect={
        canApprove
          ? `ถ้าอนุมัติ ${to} จะเป็นหน่วยบริการหลักที่รับผิดชอบทันที และ ${from} จะเปิดหน้าบุคคลนี้ไม่ได้อีก ถ้าไม่อนุมัติ หน่วยที่รับผิดชอบไม่เปลี่ยน`
          : 'ปิดคำขอนี้โดยหน่วยที่รับผิดชอบไม่เปลี่ยน'
      }
      failure={
        decide.isError && (
          <SaveFailure
            key={decide.submittedAt}
            failure={decide.error}
            reasons={TRANSFER_DECISION_REFUSAL}
          />
        )
      }
      clearFailure={decide.reset}
    />
  );
}
