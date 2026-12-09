import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import {
  controlClass,
  FailureAlert,
  linkClass,
  primaryButtonClass,
  secondaryButtonClass,
  textareaClass,
} from '@/components/shell/form-controls';
import { sessionQueryOptions } from '@/features/session/queries';
import { accessFrom, draftFrom } from './access-draft';
import { AccessFields } from './access-fields';
import {
  failureText,
  lastSignInText,
  PERMISSION_SET_LABEL,
  roleText,
  STATUS_LABEL,
  type PermissionSet,
} from './labels';
import {
  accountQueryOptions,
  AccountRequestError,
  changeAccess,
  changeStatus,
  linkIdentity,
  type AccountDetail,
} from './queries';

const NOT_SAVED = 'ไม่ได้บันทึกการเปลี่ยนแปลงนี้';

function codeOf(error: unknown) {
  return error instanceof AccountRequestError ? error.code : undefined;
}

export function AccountPage() {
  const { userId = '' } = useParams();
  const account = useQuery(accountQueryOptions(userId));
  const session = useQuery(sessionQueryOptions);
  const ownAccount = session.data?.kind === 'signed-in' && session.data.userId === userId;

  return (
    <section className="max-w-3xl space-y-6">
      <Link to="/accounts" className={`${linkClass} text-sm`}>
        ← บัญชีผู้ใช้
      </Link>
      {account.isPending && <p className="text-mute">กำลังโหลด…</p>}
      {account.isError && (
        <FailureAlert>
          {codeOf(account.error) === 'AUDIT_UNAVAILABLE'
            ? 'ระบบบันทึกการตรวจสอบไม่พร้อม จึงไม่ได้แสดงข้อมูลใด ๆ ลองใหม่อีกครั้ง'
            : failureText(codeOf(account.error), 'ไม่ได้แสดงข้อมูลบัญชี')}
        </FailureAlert>
      )}
      {account.data && <AccountView account={account.data.account} ownAccount={ownAccount} />}
    </section>
  );
}

function AccountView({ account, ownAccount }: { account: AccountDetail; ownAccount: boolean }) {
  return (
    <>
      <h1 className="text-2xl leading-snug font-bold tracking-[-0.01em]">{account.displayName}</h1>
      <dl className="grid gap-x-6 gap-y-3 rounded-xl border border-line bg-card p-4 sm:grid-cols-[auto_1fr] sm:p-6">
        <dt className="text-sm text-mute">สถานะ</dt>
        <dd className={`font-semibold ${account.status === 'suspended' ? 'text-crit-ink' : ''}`}>
          {STATUS_LABEL[account.status]}
        </dd>
        <dt className="text-sm text-mute">บทบาท</dt>
        <dd>{account.roles.map(roleText).join(', ')}</dd>
        <dt className="text-sm text-mute">ชุดสิทธิ์</dt>
        <dd>
          {account.permissionSets.length === 0
            ? '—'
            : account.permissionSets
                .map((set) => PERMISSION_SET_LABEL[set as PermissionSet] ?? set)
                .join(', ')}
        </dd>
        <dt className="text-sm text-mute">เข้าสู่ระบบล่าสุด</dt>
        <dd className="tabular-nums">{lastSignInText(account.lastSignInAt)}</dd>
        <dt className="text-sm text-mute">การเข้าสู่ระบบที่ผูกไว้</dt>
        <dd>
          {account.identities.map((identity) => (
            <span
              key={`${identity.issuer}-${identity.signInReference}`}
              className="block tabular-nums"
            >
              {identity.signInReference}{' '}
              <span className="text-[13px] text-mute">({identity.issuer})</span>
            </span>
          ))}
        </dd>
      </dl>

      {ownAccount ? (
        <p className="rounded-xl border border-line bg-soft p-4">
          บัญชีของตนเองแก้ไขไม่ได้ ต้องให้ผู้ดูแลระบบคนอื่นแก้ไข
        </p>
      ) : (
        <>
          <AccessSection account={account} />
          <StatusSection account={account} />
          <LinkIdentitySection account={account} />
        </>
      )}
    </>
  );
}

function useAccountChange<T>(change: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['accounts'] }),
  });
}

function ChangeSection({
  title,
  onSubmit,
  error,
  done,
  children,
}: {
  title: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  error: unknown;
  done: string | undefined;
  children: ReactNode;
}) {
  return (
    <section className="space-y-4 rounded-xl border border-line bg-card p-4 sm:p-6">
      <h2 className="text-lg font-bold">{title}</h2>
      <form onSubmit={onSubmit} className="space-y-4">
        {children}
        {error !== null && <FailureAlert>{failureText(codeOf(error), NOT_SAVED)}</FailureAlert>}
        {done && (
          <p role="status" className="text-registry">
            {done}
          </p>
        )}
      </form>
    </section>
  );
}

function ReasonField() {
  return (
    <label className="flex flex-col gap-1 text-sm text-mute">
      เหตุผล
      <textarea name="reason" required maxLength={500} className={textareaClass} />
    </label>
  );
}

function reasonOf(form: HTMLFormElement) {
  return String(new FormData(form).get('reason')).trim();
}

function AccessSection({ account }: { account: AccountDetail }) {
  const [draft, setDraft] = useState(() => draftFrom(account));
  const save = useAccountChange((input: Parameters<typeof changeAccess>[1]) =>
    changeAccess(account.userId, input),
  );
  return (
    <ChangeSection
      title="บทบาทและชุดสิทธิ์"
      error={save.error}
      done={save.isSuccess ? 'บันทึกแล้ว มีผลตั้งแต่คำขอถัดไปของผู้ใช้' : undefined}
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({ ...accessFrom(draft), reason: reasonOf(event.currentTarget) });
      }}
    >
      <AccessFields value={draft} onChange={setDraft} />
      <ReasonField />
      <button type="submit" disabled={save.isPending} className={primaryButtonClass}>
        บันทึกบทบาทและชุดสิทธิ์
      </button>
    </ChangeSection>
  );
}

function StatusSection({ account }: { account: AccountDetail }) {
  const save = useAccountChange((input: Parameters<typeof changeStatus>[1]) =>
    changeStatus(account.userId, input),
  );
  const suspending = account.status === 'approved';
  return (
    <ChangeSection
      title="สถานะบัญชี"
      error={save.error}
      done={save.isSuccess ? 'บันทึกแล้ว มีผลตั้งแต่คำขอถัดไปของผู้ใช้' : undefined}
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({
          status: suspending ? 'suspended' : 'approved',
          reason: reasonOf(event.currentTarget),
        });
      }}
    >
      <p>
        ตอนนี้: <span className="font-semibold">{STATUS_LABEL[account.status]}</span>
      </p>
      <ReasonField />
      <button type="submit" disabled={save.isPending} className={secondaryButtonClass}>
        {suspending ? 'ระงับบัญชี' : 'เปิดใช้บัญชีอีกครั้ง'}
      </button>
    </ChangeSection>
  );
}

function LinkIdentitySection({ account }: { account: AccountDetail }) {
  const save = useAccountChange((input: Parameters<typeof linkIdentity>[1]) =>
    linkIdentity(account.userId, input),
  );
  return (
    <ChangeSection
      title="ผูกการเข้าสู่ระบบเพิ่ม"
      error={save.error}
      done={save.isSuccess ? 'ผูกการเข้าสู่ระบบแล้ว' : undefined}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        save.mutate({
          signInReference: String(form.get('signInReference')).trim(),
          email: String(form.get('email')).trim(),
          reason: reasonOf(event.currentTarget),
        });
      }}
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
      </div>
      <ReasonField />
      <button type="submit" disabled={save.isPending} className={secondaryButtonClass}>
        ผูกการเข้าสู่ระบบ
      </button>
    </ChangeSection>
  );
}
