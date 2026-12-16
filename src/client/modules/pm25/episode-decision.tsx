import { useEffect, useRef, useState } from 'react';
import { FailureMessage } from '@/components/shell/failure-message';
import { SaveFailure } from '@/components/shell/save-failure';
import { SavedNotice } from '@/components/shell/saved-notice';
import { failureCode } from '@/lib/failure-code';
import { ConfirmForm, type ConfirmDraft } from './confirm-form';
import { DismissForm } from './dismiss-form';
import type { DecisionOutcome, DecisionSave } from './decision-save';
import type { Episode } from './episode-queries';
import { DECISION_REFUSAL } from './pm25-labels';

/** Confirming or dismissing a proposal, for an Event Coordinator (Spec #3 stories 17, 18, 21). */
export function EpisodeDecision({
  proposedCodes,
  offered,
  save,
}: {
  proposedCodes: readonly string[];
  offered: NonNullable<Episode['decision']>;
  save: DecisionSave;
}) {
  const [dismissing, setDismissing] = useState(false);
  // Both kept here, so that turning from one form to the other loses nothing.
  const [draft, setDraft] = useState<ConfirmDraft>(() => ({
    name: '',
    chosen: new Set(proposedCodes),
  }));
  const [reason, setReason] = useState('');

  // Back from dismissing, the keyboard is on the button that opened it.
  const dismissButton = useRef<HTMLButtonElement>(null);
  const wentBack = useRef(false);
  useEffect(() => {
    if (dismissing || !wentBack.current) return;
    wentBack.current = false;
    dismissButton.current?.focus();
  }, [dismissing]);

  const form = {
    saving: save.isPending,
    clearFailure: save.reset,
    failure: save.isError && <NotDecided key={save.submittedAt} failure={save.error} />,
  };
  const turnTo = (toDismiss: boolean) => {
    save.reset();
    wentBack.current = !toDismiss;
    setDismissing(toDismiss);
  };
  return dismissing ? (
    <DismissForm
      {...form}
      reason={reason}
      setReason={setReason}
      onDismiss={(stated) => save.mutate({ kind: 'dismissed', reason: stated })}
      onBack={() => turnTo(false)}
    />
  ) : (
    <ConfirmForm
      {...form}
      draft={draft}
      setDraft={setDraft}
      subdistricts={offered.subdistricts}
      onConfirm={(confirmation) => save.mutate({ kind: 'confirmed', confirmation })}
      onDismiss={() => turnTo(true)}
      dismissButton={dismissButton}
    />
  );
}

/** A decision that failed while the proposal still waits. One proposal takes one decision, so trying again is safe. */
function NotDecided({ failure }: { failure: unknown }) {
  return failureCode(failure) === undefined ? (
    <FailureMessage
      tone="critical"
      what="ยังไม่แน่ใจว่าบันทึกแล้ว"
      details={['ไม่ได้รับคำตอบจากระบบ', 'ลองอีกครั้งได้ ถ้าบันทึกไปแล้ว ระบบจะไม่บันทึกซ้ำ']}
    />
  ) : (
    <SaveFailure failure={failure} reasons={DECISION_REFUSAL} />
  );
}

/** Said at the top of the page, in place of the form. */
export function DecisionNotice({ outcome }: { outcome: DecisionOutcome }) {
  switch (outcome.kind) {
    case 'confirmed':
      return <SavedNotice>ยืนยันเหตุการณ์ “{outcome.confirmation.name}” แล้ว</SavedNotice>;
    case 'dismissed':
      return <SavedNotice>บันทึกว่าไม่ยืนยันข้อเสนอนี้แล้ว</SavedNotice>;
    case 'overtaken':
      return (
        <FailureMessage
          tone="critical"
          what="ข้อเสนอนี้ตัดสินไปก่อนแล้ว"
          details={[
            `สิ่งที่คุณกรอกไว้ไม่ได้บันทึก ${outcome.resultShown ? 'หน้านี้แสดงผลล่าสุดแล้ว' : 'แต่ยังอ่านผลล่าสุดไม่ได้'}`,
          ]}
        />
      );
    case 'unanswered':
      return (
        <FailureMessage
          tone="ink"
          what="ไม่ได้รับคำตอบตอนบันทึก"
          details={['ข้อเสนอนี้ตัดสินแล้ว หน้านี้แสดงผลล่าสุดแล้ว']}
        />
      );
  }
}
