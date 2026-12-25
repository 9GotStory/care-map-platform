import { useMutation } from '@tanstack/react-query';
import { SaveFailure } from '@/components/shell/save-failure';
import { failureCode, hasCode } from '@/lib/failure-code';
import type { ErrorCode } from '@shared/schemas/error-code';
import { DecisionForm } from './decision-form';
import { TRANSFER_DECISION_REFUSAL } from './people-labels';
import { useReasonDraft } from './reason-draft';
import { decideTransfer, type TransferAnswer } from './transfer-queries';

const APPROVE = 'อนุมัติการโอน';
const REJECT = 'ไม่อนุมัติ';

/** What changed about the Person since the request was opened: it is shown again as it is now. */
const OUTDATED: ReadonlySet<ErrorCode> = new Set([
  'PERSON_NOT_ACTIVE',
  'PERSON_DECEASED',
  'RESPONSIBLE_UNIT_CHANGED',
]);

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
      if (failureCode(failure) === 'ITEM_ALREADY_DECIDED') await onOvertaken();
      else if (hasCode(failure, OUTDATED)) await readAgain();
    },
  });
  const saving = (answer: TransferAnswer) => decide.isPending && decide.variables === answer;
  const reject = {
    action: REJECT,
    effect: canApprove ? `${REJECT}: หน่วยที่รับผิดชอบยังเป็น ${from}` : 'ปิดคำขอนี้โดยหน่วยที่รับผิดชอบไม่เปลี่ยน',
    saving: saving('rejection'),
    onDecide: () => decide.mutate('rejection'),
  };
  const approve = {
    action: APPROVE,
    effect: `อนุมัติ: ${to} จะเป็นหน่วยบริการหลักที่รับผิดชอบทันที และ ${from} จะเปิดหน้าบุคคลนี้ไม่ได้อีก`,
    saving: saving('approval'),
    onDecide: () => decide.mutate('approval'),
  };
  return (
    <DecisionForm
      title="ตัดสินคำขอนี้"
      reason={reason}
      setReason={setReason}
      {...(canApprove ? { ...approve, other: reject } : reject)}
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
