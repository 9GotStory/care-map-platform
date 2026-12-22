import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import {
  ALLOWED_TRANSITIONS,
  MAX_REVIEW_REFERENCE_LENGTH,
  MAX_REVIEW_REFERENCES,
  type ModuleActivationStatus,
} from '@shared/schemas/modules';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { PageReadState } from '@/components/shell/page-read-state';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { usePageRead } from '@/lib/use-page-read';
import {
  primaryButtonClass,
  secondaryButtonClass,
  textareaClass,
} from '@/components/shell/form-controls';
import { timeText } from '@/features/accounts/labels';
import { MODULE_REFUSAL, MODULE_STATUS_LABEL } from './labels';
import { changeModuleStatus, modulesQueryOptions, type ModuleView } from './queries';

/** How the form names the change from each status; which change is allowed is shared with the server. */
const CHANGE_COPY: Partial<
  Record<ModuleActivationStatus, { action: string; consequence: string }>
> = {
  not_activated: {
    action: 'เปิดใช้โมดูลนี้',
    consequence: 'โมดูลจะเริ่มทำงานและใช้ข้อมูลตามคำประกาศฉบับนี้',
  },
  activated: {
    action: 'ระงับชั่วคราว',
    consequence: 'งานปกติและหน้าจอของโมดูลจะหยุด แต่หน้าที่ต่อข้อมูลที่ถืออยู่ยังดำเนินต่อ และไม่มีข้อมูลทะเบียนถูกเปลี่ยน',
  },
  suspended: {
    action: 'เปิดใช้อีกครั้ง',
    consequence: 'โมดูลจะกลับมาทำงานและใช้ข้อมูลตามคำประกาศฉบับนี้',
  },
};

/** Administration: each Module's activation status, changed only by the approver (ADR-0015). */
export function ModuleActivationPage() {
  const modules = useQuery(modulesQueryOptions);
  const read = usePageRead(modules);
  return (
    <section className="max-w-3xl space-y-6">
      <h1 className="text-2xl leading-snug font-bold tracking-[-0.01em]">การเปิดใช้โมดูล</h1>
      <PageReadState
        read={read}
        title="โหลดรายการโมดูลไม่สำเร็จ"
        refusals={{ FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์อนุมัติการเปิดใช้โมดูล' }}
      />
      {modules.data?.modules.length === 0 && <p className="text-mute">ยังไม่มีโมดูลที่ลงทะเบียน</p>}
      {modules.data?.modules.map((module) => (
        <ModuleSection key={module.moduleId} module={module} />
      ))}
    </section>
  );
}

type DeclarationView = ModuleView['processingDeclaration'];

/** What the approval is tied to: the declaration itself, not only its version (critique F2). */
function Declaration({
  moduleId,
  declaration,
}: {
  moduleId: string;
  declaration: DeclarationView;
}) {
  const headingId = `${moduleId}-declaration`;
  const rows: [string, DeclarationView[keyof DeclarationView]][] = [
    ['วัตถุประสงค์', declaration.purpose],
    ['ฐานทางกฎหมาย', declaration.legalBasis],
    ['ข้อมูลที่ใช้', declaration.requiredData],
    ['ผู้รับข้อมูล', declaration.recipients],
    ['ระยะเวลาเก็บ', declaration.retention],
  ];
  return (
    <div role="group" aria-labelledby={headingId} className="space-y-2">
      <h3 id={headingId} className="text-sm font-semibold text-mute">
        คำประกาศการประมวลผล ฉบับ <span className="tabular-nums">{declaration.version}</span>
      </h3>
      <dl className="grid gap-y-1 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-4">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-mute tabular-nums">
              {label}
              {hasSeveralEntries(value) && ` (${value.length} รายการ)`}
            </dt>
            <dd>
              <DeclaredValue value={value} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Whether a value has several entries: it is then shown as a list, and counted on its label. */
const hasSeveralEntries = (
  value: DeclarationView[keyof DeclarationView],
): value is readonly string[] => Array.isArray(value) && value.length > 1;

/**
 * A part still awaiting review is shown as pending; an empty list in the data-quality language.
 * Several entries are numbered, one to a line, so that the approver checks each (#105).
 */
function DeclaredValue({ value }: { value: DeclarationView[keyof DeclarationView] }) {
  if (typeof value === 'string') return <>{value}</>;
  if ('pending' in value) {
    return (
      <>
        {/* DESIGN.md: dashed is pending; violet stays for a value that is missing. */}
        <span className="inline-flex h-5 items-center rounded-[4px] border-[1.5px] border-dashed border-ctl px-1.5 text-label font-semibold whitespace-nowrap text-ink">
          รอการทบทวน
        </span>{' '}
        <span className="text-mute tabular-nums">({value.pending})</span>
      </>
    );
  }
  if (value.length === 0) return <DataQualityTag>ยังไม่ได้ระบุ</DataQualityTag>;
  if (!hasSeveralEntries(value)) return <>{value[0]}</>;
  return (
    <ol className="list-decimal space-y-1 pl-6 marker:text-mute marker:tabular-nums">
      {value.map((entry, index) => (
        // The order is the declaration's own and never changes on the page.
        <li key={`${index}-${entry}`}>{entry}</li>
      ))}
    </ol>
  );
}

/** The references typed one per line, or why the server would refuse them. */
function readReferences(text: string): { references: string[] } | { problem: string } {
  const references = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (references.length === 0) return { problem: 'ใส่หลักฐานอย่างน้อย 1 รายการ' };
  if (references.length > MAX_REVIEW_REFERENCES) {
    return { problem: `ใส่ได้ไม่เกิน ${MAX_REVIEW_REFERENCES} รายการ` };
  }
  const tooLong = references.findIndex(
    (reference) => reference.length > MAX_REVIEW_REFERENCE_LENGTH,
  );
  if (tooLong >= 0) {
    return { problem: `รายการที่ ${tooLong + 1} ยาวเกิน ${MAX_REVIEW_REFERENCE_LENGTH} ตัวอักษร` };
  }
  return { references };
}

/** A change just saved: which status, and when. */
interface Saved {
  status: ModuleActivationStatus;
  at: string;
}

function ModuleSection({ module }: { module: ModuleView }) {
  const headingId = `module-${module.moduleId}`;
  const [saved, setSaved] = useState<Saved>();
  const savedRef = useRef<HTMLParagraphElement>(null);
  const latest = module.history.at(-1);
  const newestFirst = [...module.history].reverse();
  useEffect(() => {
    if (saved) savedRef.current?.focus();
  }, [saved]);
  return (
    <section
      aria-labelledby={headingId}
      className="space-y-4 rounded-xl border border-line bg-card p-4 sm:p-6"
    >
      <h2 id={headingId} className="text-title font-bold">
        {module.displayName}
      </h2>
      {saved && (
        // DESIGN.md's saved message: it names the state and the time saved.
        <p
          ref={savedRef}
          role="status"
          tabIndex={-1}
          className="rounded-lg border-[1.5px] border-ok bg-ok-tint px-3 py-2.5 text-secondary text-ok-ink"
        >
          บันทึกแล้ว: {MODULE_STATUS_LABEL[saved.status]} เวลา {timeText(saved.at)}
        </p>
      )}
      <dl className="grid gap-y-1 sm:grid-cols-[auto_1fr] sm:gap-x-4">
        <dt className="text-sm text-mute">สถานะ</dt>
        <dd>
          <span className="font-semibold">{MODULE_STATUS_LABEL[module.status]}</span>
          {latest && (
            // The Dated Stamp Rule: a recorded status says since when and by whom.
            <span className="block text-sm text-mute tabular-nums">
              ตั้งแต่ {timeText(latest.changedAt)} · {latest.approvedBy.displayName}
            </span>
          )}
        </dd>
      </dl>
      <Declaration moduleId={module.moduleId} declaration={module.processingDeclaration} />
      <h3 className="text-sm font-semibold text-mute">ประวัติการเปลี่ยนสถานะ</h3>
      {module.history.length === 0 ? (
        <p className="text-sm text-mute">ยังไม่มีการเปลี่ยนสถานะ</p>
      ) : (
        <ol className="space-y-3">
          {newestFirst.map((entry) => (
            <li key={entry.changedAt} className="border-t border-rule pt-3 text-sm">
              <p className="font-semibold">
                {MODULE_STATUS_LABEL[entry.fromStatus]} → {MODULE_STATUS_LABEL[entry.toStatus]}
              </p>
              <p className="text-mute tabular-nums">
                <time dateTime={entry.changedAt}>{timeText(entry.changedAt)}</time> · ฉบับ{' '}
                {entry.processingDeclarationVersion} · ผู้อนุมัติ {entry.approvedBy.displayName}
              </p>
              <p>
                หลักฐานการอนุมัติ:{' '}
                {entry.reviewReferences.map((reference, index) => (
                  <span key={reference}>
                    {index > 0 && ', '}
                    <span className="whitespace-nowrap tabular-nums">{reference}</span>
                  </span>
                ))}
              </p>
              <p>เหตุผล: {entry.reason}</p>
            </li>
          ))}
        </ol>
      )}
      {/* A new form after each save, so the next change never carries this one's evidence. */}
      <StatusChangeForm
        key={saved?.at ?? 'first'}
        module={module}
        onSaved={(status) => setSaved({ status, at: new Date().toISOString() })}
      />
    </section>
  );
}

function StatusChangeForm({
  module,
  onSaved,
}: {
  module: ModuleView;
  onSaved: (status: ModuleActivationStatus) => void;
}) {
  const queryClient = useQueryClient();
  const change = useMutation({
    mutationFn: (input: Parameters<typeof changeModuleStatus>[1]) =>
      changeModuleStatus(module.moduleId, input),
    onSuccess: async (_result, input) => {
      onSaved(input.status);
      await queryClient.invalidateQueries({ queryKey: modulesQueryOptions.queryKey });
    },
  });
  const [problem, setProblem] = useState<string>();
  const referencesRef = useRef<HTMLTextAreaElement>(null);
  const nextStatus = ALLOWED_TRANSITIONS[module.status][0];
  const copy = CHANGE_COPY[module.status];
  if (!nextStatus || !copy) return null;
  const next = { status: nextStatus, ...copy };
  const referencesId = `${module.moduleId}-references`;
  const referencesHintId = `${module.moduleId}-references-hint`;
  const referencesProblemId = `${module.moduleId}-references-problem`;
  const reasonId = `${module.moduleId}-reason`;
  const headingId = `${module.moduleId}-change`;
  return (
    <form
      aria-labelledby={headingId}
      className="space-y-4 border-t border-rule pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        // A failure from an earlier save is not left beside this attempt's own problem.
        change.reset();
        const form = new FormData(event.currentTarget);
        const read = readReferences(String(form.get('references')));
        if ('problem' in read) {
          setProblem(read.problem);
          referencesRef.current?.focus();
          return;
        }
        setProblem(undefined);
        change.mutate({
          status: next.status,
          // The approval is tied to the declaration version shown here.
          processingDeclarationVersion: module.processingDeclaration.version,
          reviewReferences: read.references,
          reason: String(form.get('reason')).trim(),
        });
      }}
    >
      <h3 id={headingId} className="text-title font-bold">
        เปลี่ยนสถานะ
      </h3>
      <div className="space-y-1">
        <p className="font-semibold">
          {MODULE_STATUS_LABEL[module.status]} → {MODULE_STATUS_LABEL[next.status]} ตามคำประกาศฉบับ{' '}
          <span className="tabular-nums">{module.processingDeclaration.version}</span>
        </p>
        <p className="text-sm">{next.consequence}</p>
      </div>
      <div className="flex flex-col gap-1 text-sm text-mute">
        <label htmlFor={referencesId}>หลักฐานการอนุมัติ (หนึ่งรายการต่อบรรทัด)</label>
        <p id={referencesHintId}>
          ใส่เลขที่หรือรหัสอ้างอิงของเอกสารเท่านั้น เช่น ผลทบทวนวัตถุประสงค์และฐานทางกฎหมาย ผลทบทวนความปลอดภัย
          ผลตรวจการย้ายข้อมูล และการอนุมัติ ไม่เกิน 10 รายการ ห้ามใส่ชื่อหรือข้อมูลส่วนบุคคล
        </p>
        <textarea
          ref={referencesRef}
          id={referencesId}
          name="references"
          required
          aria-invalid={problem !== undefined}
          aria-describedby={
            problem ? `${referencesProblemId} ${referencesHintId}` : referencesHintId
          }
          className={textareaClass}
        />
        {problem && (
          <p id={referencesProblemId} className="font-semibold text-crit-ink">
            {problem}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1 text-sm text-mute">
        <label htmlFor={reasonId}>เหตุผล</label>
        <textarea id={reasonId} name="reason" required maxLength={500} className={textareaClass} />
      </div>
      {change.isError && <SaveFailure failure={change.error} reasons={MODULE_REFUSAL} />}
      <SaveButton
        label={next.action}
        saving={change.isPending}
        // Suspending looks like suspending an account: outlined, not the primary action.
        className={next.status === 'suspended' ? secondaryButtonClass : primaryButtonClass}
      />
    </form>
  );
}
