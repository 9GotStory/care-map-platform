import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { PageReadState } from '@/components/shell/page-read-state';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { usePageRead } from '@/lib/use-page-read';
import {
  controlClass,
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
  ACCOUNT_REFUSAL,
  STATUS_LABEL,
} from './labels';
import {
  AccountRequestError,
  accountQueryOptions,
  changeAccess,
  changeStatus,
  linkIdentity,
  type AccountDetail,
} from './queries';
import { RoleText } from './shown-role';

const SAVED = 'บันทึกแล้ว มีผลตั้งแต่คำขอถัดไปของผู้ใช้';

export function AccountPage() {
  const { userId = '' } = useParams();
  const account = useQuery(accountQueryOptions(userId));
  const read = usePageRead(account);

  return (
    <section className="max-w-3xl space-y-6">
      <Link to="/accounts" className={`inline-flex ${linkClass} text-sm`}>
        ← บัญชีผู้ใช้
      </Link>
      <PageReadState
        read={read}
        title="โหลดข้อมูลบัญชีไม่สำเร็จ"
        refusals={{
          NOT_FOUND: failureText('NOT_FOUND', 'ไม่ได้แสดงข้อมูลบัญชี'),
          FORBIDDEN: failureText('FORBIDDEN', 'ไม่ได้แสดงข้อมูลบัญชี'),
        }}
      />
      {account.data && <AccountView account={account.data.account} />}
    </section>
  );
}

function AccountView({ account }: { account: AccountDetail }) {
  const ownAccount = useIsOwnAccount(account.userId);
  return (
    <>
      <h1 className="text-2xl leading-snug font-bold tracking-[-0.01em]">{account.displayName}</h1>
      <dl className="grid gap-x-6 gap-y-3 rounded-xl border border-line bg-card p-4 sm:grid-cols-[auto_1fr] sm:p-6">
        <dt className="text-sm text-mute">สถานะ</dt>
        <dd className={`font-semibold ${account.status === 'suspended' ? 'text-crit-ink' : ''}`}>
          {STATUS_LABEL[account.status]}
        </dd>
        <dt className="text-sm text-mute">บทบาท</dt>
        <dd>
          {account.roles.map((assignment) => (
            <span key={assignment.role} className="block">
              <RoleText assignment={assignment} />
            </span>
          ))}
        </dd>
        <dt className="text-sm text-mute">ชุดสิทธิ์</dt>
        <dd>
          {account.permissionSets.length === 0
            ? '—'
            : account.permissionSets.map((set) => PERMISSION_SET_LABEL[set]).join(', ')}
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
              <span className="text-label text-mute">({identity.issuer})</span>
            </span>
          ))}
        </dd>
      </dl>

      {ownAccount && (
        <p className="rounded-xl border border-line bg-soft p-4">
          นี่คือบัญชีของคุณ การเปลี่ยนแปลงที่บันทึกมีผลกับคุณทันที
        </p>
      )}
      <AccessSection account={account} />
      <StatusSection account={account} />
      <LinkIdentitySection account={account} />
    </>
  );
}

/** Whether this is the account of the one looking at it (ADR-0041 lets them change it). */
function useIsOwnAccount(userId: string): boolean {
  const session = useQuery(sessionQueryOptions);
  return session.data?.kind === 'signed-in' && session.data.userId === userId;
}

/**
 * A change to an account. One made to the viewer's own account also reads who they
 * are again, so the menu and the home follow their new roles at once.
 */
function useAccountChange<T, R>(userId: string, change: (input: T) => Promise<R>) {
  const queryClient = useQueryClient();
  const ownAccount = useIsOwnAccount(userId);
  return useMutation({
    mutationFn: change,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['accounts'] }),
        ownAccount && queryClient.invalidateQueries({ queryKey: sessionQueryOptions.queryKey }),
      ]),
  });
}

const isLastSystemAdministrator = (error: unknown) =>
  error instanceof AccountRequestError && error.code === 'LAST_SYSTEM_ADMINISTRATOR';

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
      <h2 className="text-title font-bold">{title}</h2>
      <form onSubmit={onSubmit} className="space-y-4">
        {children}
        {error !== null && (
          <SaveFailure
            failure={error}
            reasons={ACCOUNT_REFUSAL}
            // No edit to this form answers it: the remedy is another account.
            whenNotSaved={isLastSystemAdministrator(error) ? null : undefined}
          />
        )}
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
  const save = useAccountChange(account.userId, (input: Parameters<typeof changeAccess>[1]) =>
    changeAccess(account.userId, input),
  );
  return (
    <ChangeSection
      title="บทบาทและชุดสิทธิ์"
      error={save.error}
      done={save.data && SAVED}
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({ ...accessFrom(draft), reason: reasonOf(event.currentTarget) });
      }}
    >
      <AccessFields held={account.roles} value={draft} onChange={setDraft} />
      <ReasonField />
      <SaveButton
        label="บันทึกบทบาทและชุดสิทธิ์"
        saving={save.isPending}
        className={primaryButtonClass}
      />
    </ChangeSection>
  );
}

function StatusSection({ account }: { account: AccountDetail }) {
  const save = useAccountChange(account.userId, (input: Parameters<typeof changeStatus>[1]) =>
    changeStatus(account.userId, input),
  );
  const suspending = account.status === 'approved';
  return (
    <ChangeSection
      title="สถานะบัญชี"
      error={save.error}
      done={save.data && SAVED}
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
      <SaveButton
        label={suspending ? 'ระงับบัญชี' : 'เปิดใช้บัญชีอีกครั้ง'}
        saving={save.isPending}
        className={secondaryButtonClass}
      />
    </ChangeSection>
  );
}

function LinkIdentitySection({ account }: { account: AccountDetail }) {
  const save = useAccountChange(account.userId, (input: Parameters<typeof linkIdentity>[1]) =>
    linkIdentity(account.userId, input),
  );
  return (
    <ChangeSection
      title="ผูกการเข้าสู่ระบบเพิ่ม"
      error={save.error}
      done={save.data && 'ผูกการเข้าสู่ระบบแล้ว'}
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
      <SaveButton label="ผูกการเข้าสู่ระบบ" saving={save.isPending} className={secondaryButtonClass} />
    </ChangeSection>
  );
}
