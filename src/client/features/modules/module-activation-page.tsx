import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ModuleActivationStatus } from '@shared/schemas/modules';
import { FailureAlert, primaryButtonClass, textareaClass } from '@/components/shell/form-controls';
import { timeText } from '@/features/accounts/labels';
import { MODULE_STATUS_LABEL, moduleFailureText } from './labels';
import {
  changeModuleStatus,
  ModuleRequestError,
  modulesQueryOptions,
  type ModuleView,
} from './queries';

/** The change the lifecycle allows next, and how the button names it. Retirement waits for #25. */
const NEXT_CHANGE: Partial<
  Record<ModuleActivationStatus, { status: 'activated' | 'suspended'; action: string }>
> = {
  not_activated: { status: 'activated', action: 'เปิดใช้โมดูลนี้' },
  activated: { status: 'suspended', action: 'ระงับชั่วคราว' },
  suspended: { status: 'activated', action: 'เปิดใช้อีกครั้ง' },
};

/** Administration: each Module's activation status, changed only by the approver (ADR-0015). */
export function ModuleActivationPage() {
  const modules = useQuery(modulesQueryOptions);
  return (
    <section className="max-w-3xl space-y-6">
      <h1 className="text-2xl leading-snug font-bold tracking-[-0.01em]">โมดูล</h1>
      {modules.isPending && <p className="text-mute">กำลังโหลด…</p>}
      {modules.isError && <FailureAlert>โหลดรายการโมดูลไม่สำเร็จ ลองใหม่อีกครั้ง</FailureAlert>}
      {modules.data?.modules.map((module) => (
        <ModuleSection key={module.moduleId} module={module} />
      ))}
    </section>
  );
}

function ModuleSection({ module }: { module: ModuleView }) {
  const headingId = `module-${module.moduleId}`;
  return (
    <section
      aria-labelledby={headingId}
      className="space-y-4 rounded-xl border border-line bg-card p-4 sm:p-6"
    >
      <h2 id={headingId} className="text-title font-bold">
        {module.displayName}
      </h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-sm text-mute">สถานะ</dt>
        <dd className="font-semibold">{MODULE_STATUS_LABEL[module.status]}</dd>
        <dt className="text-sm text-mute">ฉบับคำประกาศการประมวลผล</dt>
        <dd className="tabular-nums">{module.processingDeclarationVersion}</dd>
      </dl>
      <h3 className="text-sm font-semibold text-mute">ประวัติการเปลี่ยนสถานะ</h3>
      {module.history.length === 0 ? (
        <p className="text-mute">ยังไม่มีการเปลี่ยนสถานะ</p>
      ) : (
        <ol className="space-y-3">
          {module.history.map((entry) => (
            <li key={entry.changedAt} className="border-t border-rule pt-3 text-sm">
              <p className="font-semibold">
                {MODULE_STATUS_LABEL[entry.fromStatus]} → {MODULE_STATUS_LABEL[entry.toStatus]}
              </p>
              <p className="text-mute tabular-nums">
                {timeText(entry.changedAt)} · ฉบับ {entry.processingDeclarationVersion} · ผู้อนุมัติ{' '}
                {entry.approvedBy}
              </p>
              <p>
                หลักฐานการอนุมัติ:{' '}
                {entry.reviewReferences.map((reference) => (
                  <span key={reference} className="mr-2 tabular-nums">
                    {reference}
                  </span>
                ))}
              </p>
              <p>{entry.reason}</p>
            </li>
          ))}
        </ol>
      )}
      <StatusChangeForm module={module} />
    </section>
  );
}

function StatusChangeForm({ module }: { module: ModuleView }) {
  const queryClient = useQueryClient();
  const change = useMutation({
    mutationFn: (input: Parameters<typeof changeModuleStatus>[1]) =>
      changeModuleStatus(module.moduleId, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: modulesQueryOptions.queryKey }),
  });
  const next = NEXT_CHANGE[module.status];
  if (!next) return null;
  const referencesId = `${module.moduleId}-references`;
  const reasonId = `${module.moduleId}-reason`;
  return (
    <form
      className="space-y-4 border-t border-rule pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        change.mutate({
          status: next.status,
          // The approval is tied to the declaration version shown here.
          processingDeclarationVersion: module.processingDeclarationVersion,
          reviewReferences: String(form.get('references'))
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line.length > 0),
          reason: String(form.get('reason')).trim(),
        });
      }}
    >
      <div className="flex flex-col gap-1 text-sm text-mute">
        <label htmlFor={referencesId}>หลักฐานการอนุมัติ (หนึ่งรายการต่อบรรทัด)</label>
        <textarea id={referencesId} name="references" required className={textareaClass} />
      </div>
      <div className="flex flex-col gap-1 text-sm text-mute">
        <label htmlFor={reasonId}>เหตุผล</label>
        <textarea id={reasonId} name="reason" required maxLength={500} className={textareaClass} />
      </div>
      {change.isError && (
        <FailureAlert>
          {moduleFailureText(
            change.error instanceof ModuleRequestError ? change.error.code : undefined,
          )}
        </FailureAlert>
      )}
      {change.isSuccess && (
        <p role="status" className="text-registry">
          บันทึกแล้ว
        </p>
      )}
      <button type="submit" disabled={change.isPending} className={primaryButtonClass}>
        {next.action}
      </button>
    </form>
  );
}
