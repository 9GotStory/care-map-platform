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
  roleText,
  STATUS_LABEL,
  timeText,
} from './labels';
import {
  accountQueryOptions,
  approveGrantRequest,
  rejectGrantRequest,
  changeAccess,
  changeStatus,
  linkIdentity,
  type AccountDetail,
} from './queries';

const SAVED = 'บันทึกแล้ว มีผลตั้งแต่คำขอถัดไปของผู้ใช้';
const REQUESTED = 'ส่งคำขอแล้ว ยังไม่มีผลจนกว่าผู้ดูแลระบบอีกคนจะอนุมัติ';

/** A saved change's answer: made, or waiting for another System Administrator (ADR-0038). */
type ChangeResult = { ok: true } | { pending: true };

function doneText(result: ChangeResult | undefined, saved = SAVED): string | undefined {
  if (result === undefined) return undefined;
  return 'pending' in result ? REQUESTED : saved;
}

export function AccountPage() {
  const { userId = '' } = useParams();
  const account = useQuery(accountQueryOptions(userId));
  const read = usePageRead(account);
  const session = useQuery(sessionQueryOptions);
  const viewerId = session.data?.kind === 'signed-in' ? session.data.userId : undefined;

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
      {account.data && <AccountView account={account.data.account} viewerId={viewerId} />}
    </section>
  );
}

function AccountView({
  account,
  viewerId,
}: {
  account: AccountDetail;
  viewerId: string | undefined;
}) {
  const ownAccount = viewerId === account.userId;
  // Kept here: once decided, the request and its section are gone from the reloaded account.
  const [decision, setDecision] = useState<string>();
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

      {ownAccount ? (
        <p className="rounded-xl border border-line bg-soft p-4">
          บัญชีของตนเองแก้ไขไม่ได้ ต้องให้ผู้ดูแลระบบคนอื่นแก้ไข
        </p>
      ) : (
        <>
          {decision && (
            <p role="status" className="rounded-xl border border-line bg-card p-4 text-registry">
              {decision}
            </p>
          )}
          {account.grantRequest && (
            <GrantRequestSection
              account={account}
              request={account.grantRequest}
              askedByViewer={account.grantRequest.requestedBy.userId === viewerId}
              onDecided={setDecision}
            />
          )}
          <AccessSection account={account} />
          <StatusSection account={account} />
          <LinkIdentitySection account={account} />
        </>
      )}
    </>
  );
}

function useAccountChange<T, R>(change: (input: T) => Promise<R>) {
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
      <h2 className="text-title font-bold">{title}</h2>
      <form onSubmit={onSubmit} className="space-y-4">
        {children}
        {error !== null && <SaveFailure failure={error} reasons={ACCOUNT_REFUSAL} />}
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

const REQUEST_KIND_TEXT = {
  reactivation: 'เปิดใช้บัญชีอีกครั้ง',
  identity: 'ผูกการเข้าสู่ระบบเพิ่มกับบัญชีนี้',
} as const;

/** A grant waiting for another System Administrator's decision (ADR-0038). */
function GrantRequestSection({
  account,
  request,
  askedByViewer,
  onDecided,
}: {
  account: AccountDetail;
  request: NonNullable<AccountDetail['grantRequest']>;
  /** The one who asked may withdraw the request by rejecting it, never approve it. */
  askedByViewer: boolean;
  onDecided: (text: string) => void;
}) {
  const decide = useAccountChange(
    ({ decision, reason }: { decision: 'approve' | 'reject'; reason: string }) =>
      // The decision names the request shown here, so a request put in its place is not decided.
      (decision === 'approve' ? approveGrantRequest : rejectGrantRequest)(account.userId, {
        requestId: request.requestId,
        reason,
      }),
  );
  return (
    <ChangeSection
      title="คำขอที่รออนุมัติ"
      error={decide.error}
      done={undefined}
      onSubmit={(event) => {
        event.preventDefault();
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        const decision = submitter?.getAttribute('value') === 'reject' ? 'reject' : 'approve';
        decide.mutate(
          { decision, reason: reasonOf(event.currentTarget) },
          {
            onSuccess: () =>
              onDecided(
                decision === 'approve'
                  ? 'อนุมัติแล้ว มีผลตั้งแต่คำขอถัดไปของผู้ใช้'
                  : 'ไม่อนุมัติแล้ว ไม่มีการเปลี่ยนแปลงสิทธิ์',
              ),
          },
        );
      }}
    >
      <div>
        {request.kind !== 'access' ? (
          <>
            <p className="font-semibold">{REQUEST_KIND_TEXT[request.kind]}</p>
            {request.identity && (
              // The approver must see which sign-in would be linked, not only that one would.
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 text-sm">
                <dt className="text-mute">รหัสอ้างอิงการเข้าสู่ระบบ</dt>
                <dd className="font-mono tabular-nums">{request.identity.signInReference}</dd>
                <dt className="text-mute">อีเมลที่ใช้ตรวจทาน</dt>
                <dd>{request.identity.email ?? 'ไม่มี'}</dd>
              </dl>
            )}
          </>
        ) : (
          <>
            {request.proposedAccess.roles.map((assignment) => (
              <span key={assignment.role} className="block font-semibold">
                {roleText(assignment)}
              </span>
            ))}
            {request.proposedAccess.permissionSets.map((set) => (
              <span key={set} className="block font-semibold">
                {PERMISSION_SET_LABEL[set]}
              </span>
            ))}
          </>
        )}
        <p className="mt-2 text-sm text-mute tabular-nums">
          ขอโดย {request.requestedBy.displayName} เมื่อ {timeText(request.requestedAt)}
        </p>
        <p className="mt-1">{request.reason}</p>
      </div>
      <ReasonField />
      {askedByViewer && <p className="text-sm text-mute">คุณเป็นผู้ขอ จึงต้องให้ผู้ดูแลระบบคนอื่นอนุมัติ</p>}
      <div className="flex flex-wrap gap-3">
        {!askedByViewer && (
          <SaveButton
            value="approve"
            label="อนุมัติ"
            saving={decide.isPending && decide.variables.decision === 'approve'}
            blocked={decide.isPending}
            className={primaryButtonClass}
          />
        )}
        <SaveButton
          value="reject"
          label="ไม่อนุมัติ"
          saving={decide.isPending && decide.variables.decision === 'reject'}
          blocked={decide.isPending}
          className={secondaryButtonClass}
        />
      </div>
    </ChangeSection>
  );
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
      done={doneText(save.data)}
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({ ...accessFrom(draft), reason: reasonOf(event.currentTarget) });
      }}
    >
      <AccessFields value={draft} onChange={setDraft} />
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
  const save = useAccountChange((input: Parameters<typeof changeStatus>[1]) =>
    changeStatus(account.userId, input),
  );
  const suspending = account.status === 'approved';
  return (
    <ChangeSection
      title="สถานะบัญชี"
      error={save.error}
      done={doneText(save.data)}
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
  const save = useAccountChange((input: Parameters<typeof linkIdentity>[1]) =>
    linkIdentity(account.userId, input),
  );
  return (
    <ChangeSection
      title="ผูกการเข้าสู่ระบบเพิ่ม"
      error={save.error}
      done={doneText(save.data, 'ผูกการเข้าสู่ระบบแล้ว')}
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
