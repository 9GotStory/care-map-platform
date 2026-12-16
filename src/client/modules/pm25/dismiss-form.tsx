import { MAX_DISMISSAL_REASON_LENGTH } from '@shared/schemas/pm25-episode';
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { focusField } from '@/components/shell/focus-field';
import { secondaryButtonClass, textareaClass } from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import { smallLinkClass } from '@/components/shell/page-style';
import { SaveButton } from '@/components/shell/save-button';

/** Dismissing a proposal, with the reason it is kept under (Spec #3 story 18). */
export function DismissForm({
  reason,
  setReason,
  saving,
  failure,
  clearFailure,
  onDismiss,
  onBack,
}: {
  reason: string;
  setReason: (reason: string) => void;
  saving: boolean;
  failure: ReactNode;
  clearFailure: () => void;
  onDismiss: (reason: string) => void;
  onBack: () => void;
}) {
  const id = useId();
  const reasonId = `${id}-reason`;
  const [tried, setTried] = useState(false);
  // Opened in place of the button that was pressed, so it takes the keyboard.
  useEffect(() => focusField(reasonId), [reasonId]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    clearFailure();
    setTried(true);
    if (reason.trim() === '') focusField(reasonId);
    else onDismiss(reason.trim());
  };
  return (
    <form
      noValidate
      onSubmit={onSubmit}
      aria-labelledby={`${id}-title`}
      className="space-y-4 rounded-xl border border-line bg-card p-4"
    >
      <h2 id={`${id}-title`} className="text-title font-bold">
        ไม่ยืนยันข้อเสนอนี้
      </h2>
      <Field
        id={reasonId}
        label="เหตุผล"
        error={tried && reason.trim() === '' ? 'ระบุเหตุผลที่ไม่ยืนยัน' : undefined}
      >
        {(control) => (
          <textarea
            {...control}
            value={reason}
            maxLength={MAX_DISMISSAL_REASON_LENGTH}
            onChange={(event) => setReason(event.target.value)}
            className={`${textareaClass} ${invalidControl}`}
          />
        )}
      </Field>
      {failure}
      <div className="flex flex-wrap items-center gap-4 max-sm:flex-col max-sm:items-stretch">
        <SaveButton
          label="บันทึกว่าไม่ยืนยัน"
          saving={saving}
          className={`${secondaryButtonClass} max-sm:w-full`}
        />
        <button
          type="button"
          disabled={saving}
          onClick={onBack}
          className={`${smallLinkClass} justify-center disabled:cursor-not-allowed disabled:text-faint`}
        >
          กลับไปยืนยัน
        </button>
      </div>
    </form>
  );
}
