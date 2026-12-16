import { useMutation } from '@tanstack/react-query';
import { SaveFailure } from '@/components/shell/save-failure';
import { failureCode } from '@/lib/failure-code';
import { DecisionForm } from './decision-form';
import { markNotSame } from './duplicate-queries';
import { ITEM_OUTCOME_WORD } from './item-text';
import { DECISION_REFUSAL } from './people-labels';
import { useReasonDraft } from './reason-draft';

/** Marks a pair as not the same Person, with the reason (Spec #4 story 58). */
export function PairDecision({
  pairHandle,
  onDecided,
  onOvertaken,
}: {
  pairHandle: string;
  onDecided: () => Promise<void>;
  /** A colleague decided it first. */
  onOvertaken: () => Promise<void>;
}) {
  const { reason, setReason, forget } = useReasonDraft(pairHandle);
  const mark = useMutation({
    mutationFn: () => markNotSame(pairHandle, { reason: reason.trim() }),
    onSuccess: async () => {
      forget();
      await onDecided();
    },
    onError: async (failure) => {
      if (failureCode(failure) === 'ITEM_ALREADY_DECIDED') await onOvertaken();
    },
  });
  return (
    <DecisionForm
      title="ตัดสินคู่นี้"
      reason={reason}
      setReason={setReason}
      action={ITEM_OUTCOME_WORD.not_same}
      effect="จะปิดคู่นี้โดยไม่แก้ข้อมูลของทั้งสองคน และระบบจะไม่ถามเรื่องคู่นี้อีก"
      saving={mark.isPending}
      failure={
        mark.isError && (
          <SaveFailure key={mark.submittedAt} failure={mark.error} reasons={DECISION_REFUSAL} />
        )
      }
      clearFailure={mark.reset}
      onDecide={() => mark.mutate()}
    />
  );
}
