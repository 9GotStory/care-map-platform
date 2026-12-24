import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { EnglishWords } from '@/components/shell/english-words';
import {
  controlClass,
  linkClass,
  primaryButtonClass,
  textareaClass,
} from '@/components/shell/form-controls';
import { pageTitleClass } from '@/components/shell/page-style';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { useDocumentTitle } from '@/lib/use-document-title';
import { accessFrom, EMPTY_DRAFT } from './access-draft';
import { AccessFields } from './access-fields';
import { ACCOUNT_REFUSAL, correctionHint } from './labels';
import { createAccount } from './queries';

export function NewAccountPage() {
  useDocumentTitle('เพิ่มบัญชีผู้ใช้');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [noRole, setNoRole] = useState(false);
  // Counted so a repeated mistake is told again (a new message each time).
  const [attempt, setAttempt] = useState(0);
  const create = useMutation({
    mutationFn: createAccount,
    onSuccess: async ({ userId }) => {
      await queryClient.invalidateQueries({ queryKey: ['accounts'], exact: true });
      await navigate(`/accounts/${userId}`);
    },
  });

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAttempt((count) => count + 1);
    if (draft.roles.length === 0) {
      setNoRole(true);
      return;
    }
    setNoRole(false);
    const form = new FormData(event.currentTarget);
    create.mutate({
      signInReference: String(form.get('signInReference')).trim(),
      email: String(form.get('email')).trim(),
      displayName: String(form.get('displayName')).trim(),
      ...accessFrom(draft),
      reason: String(form.get('reason')).trim(),
    });
  };

  return (
    <section className="max-w-3xl space-y-6">
      <Link to="/accounts" className={`${linkClass} text-sm`}>
        ← บัญชีผู้ใช้
      </Link>
      <h1 className={pageTitleClass}>เพิ่มบัญชีผู้ใช้</h1>
      <p className="text-mute">
        <EnglishWords>
          ใช้รหัสอ้างอิงที่ผู้ใช้เห็นในหน้า “บัญชีนี้ยังใช้ Care Map ไม่ได้” อีเมลใช้ตรวจทานเท่านั้น ไม่ใช้ผูกบัญชี
        </EnglishWords>
      </p>
      <form
        onSubmit={onSubmit}
        className="space-y-6 rounded-xl border border-line bg-card p-4 sm:p-6"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm text-mute">
            รหัสอ้างอิงการเข้าสู่ระบบ
            <input
              name="signInReference"
              required
              autoComplete="off"
              placeholder="XXXX-XXXX"
              className={`${controlClass} font-semibold tracking-wider uppercase tabular-nums`}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-mute">
            อีเมล (ใช้ตรวจทานเท่านั้น)
            <input name="email" type="email" required autoComplete="off" className={controlClass} />
          </label>
          <label className="flex flex-col gap-1 text-sm text-mute sm:col-span-2">
            ชื่อที่แสดง
            <input name="displayName" required maxLength={100} className={controlClass} />
          </label>
        </div>
        <AccessFields value={draft} onChange={setDraft} />
        <label className="flex flex-col gap-1 text-sm text-mute">
          เหตุผล
          <textarea name="reason" required maxLength={500} className={textareaClass} />
        </label>
        {noRole && draft.roles.length === 0 && (
          <SaveFailure key={attempt} reason="เลือกบทบาทอย่างน้อยหนึ่งบทบาท" />
        )}
        {create.isError && !noRole && (
          <SaveFailure
            failure={create.error}
            reasons={ACCOUNT_REFUSAL}
            whenNotSaved={correctionHint(create.error)}
          />
        )}
        <SaveButton label="เพิ่มบัญชี" saving={create.isPending} className={primaryButtonClass} />
      </form>
    </section>
  );
}
