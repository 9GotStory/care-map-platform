import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ALLOWED_TRANSITIONS,
  MAX_REVIEW_REFERENCE_LENGTH,
  MAX_REVIEW_REFERENCES,
  type ModuleActivationStatus,
  type ModuleStatusChange,
} from '@shared/schemas/modules';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { PageReadState } from '@/components/shell/page-read-state';
import { RadioRows } from '@/components/shell/radio-rows';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import type { RefusalReasons } from '@/lib/failure-code';
import { usePageRead } from '@/lib/use-page-read';
import {
  primaryButtonClass,
  secondaryButtonClass,
  textareaClass,
} from '@/components/shell/form-controls';
import { timeText } from '@/features/accounts/labels';
import { MODULE_REFUSAL, MODULE_STATUS_LABEL } from './labels';
import { changeModuleStatus, modulesQueryOptions, type ModuleView } from './queries';

/** A change the form can make: what it sends, and how it names it before and after. */
interface OfferedChange {
  /** Which of the changes offered it is, where the approver chooses between two. */
  key: 'activate' | 'reactivate' | 'reapprove' | 'suspend';
  status: 'activated' | 'suspended';
  /** The words on its button, and on its row where there is a choice. */
  action: string;
  summary: ReactNode;
  consequence: ReactNode;
  /** Why the server refuses this change in particular, where the general reason would mislead. */
  refusals?: RefusalReasons;
  /** What the saved message says was saved. */
  saved: string;
}

const RESUMES = 'โมดูลจะกลับมาทำงานและใช้ข้อมูลตามคำประกาศฉบับนี้';
const KEEPS_ITS_OBLIGATIONS = 'หน้าที่ต่อข้อมูลที่ถืออยู่ยังดำเนินต่อ และไม่มีข้อมูลทะเบียนถูกเปลี่ยน';

/**
 * The changes the form offers from where a Module stands, the first being the one the approver
 * most likely came for. Which change of status is allowed is shared with the server. A Module
 * Awaiting Re-approval is offered the approval of the version it declares, or suspension
 * (ADR-0040).
 */
function offeredChanges(module: ModuleView): OfferedChange[] {
  const { version } = module.processingDeclaration;
  const becoming = (status: OfferedChange['status']) => (
    <>
      {MODULE_STATUS_LABEL[module.status]} → {MODULE_STATUS_LABEL[status]} ตามคำประกาศฉบับ{' '}
      <Version>{version}</Version>
    </>
  );
  const suspend: OfferedChange = {
    key: 'suspend',
    status: 'suspended',
    action: 'ระงับชั่วคราว',
    summary: becoming('suspended'),
    consequence: `งานปกติและหน้าจอของโมดูลจะหยุด แต่${KEEPS_ITS_OBLIGATIONS}`,
    saved: MODULE_STATUS_LABEL.suspended,
  };
  // Awaiting Re-approval, the Module is stopped already, and suspending it approves nothing.
  const leaveUnapproved: OfferedChange = {
    ...suspend,
    summary: (
      <>
        {MODULE_STATUS_LABEL.activated} → {MODULE_STATUS_LABEL.suspended} โดยยังไม่อนุมัติคำประกาศฉบับ{' '}
        <Version>{version}</Version>
      </>
    ),
    consequence: `งานปกติและหน้าจอของโมดูลยังหยุดต่อไปจนกว่าจะเปิดใช้อีกครั้ง ${KEEPS_ITS_OBLIGATIONS}`,
  };
  const offered: Record<ModuleActivationStatus, OfferedChange[]> = {
    not_activated: [
      {
        key: 'activate',
        status: 'activated',
        action: 'เปิดใช้โมดูลนี้',
        summary: becoming('activated'),
        consequence: 'โมดูลจะเริ่มทำงานและใช้ข้อมูลตามคำประกาศฉบับนี้',
        saved: MODULE_STATUS_LABEL.activated,
      },
    ],
    activated: module.awaitingReapproval
      ? [
          {
            key: 'reapprove',
            status: 'activated',
            action: 'อนุมัติคำประกาศฉบับใหม่',
            // The words of the history entry it becomes.
            summary: <VersionApproval from={module.approvedVersion} to={version} />,
            consequence: (
              <>
                โมดูลจะกลับมาทำงาน และใช้ข้อมูลตามคำประกาศฉบับ <Version>{version}</Version>
              </>
            ),
            refusals: {
              // The version is approved already, or the Module can no longer become Activated.
              TRANSITION_NOT_ALLOWED:
                'อนุมัติคำประกาศฉบับนี้ไม่ได้แล้ว เพราะสถานะของโมดูลหรือฉบับที่อนุมัติไว้เปลี่ยนไประหว่างนี้ โหลดหน้าใหม่เพื่อดูสถานะล่าสุด',
            },
            saved: `อนุมัติคำประกาศฉบับ ${version}`,
          },
          leaveUnapproved,
        ]
      : [suspend],
    suspended: [
      {
        key: 'reactivate',
        status: 'activated',
        action: 'เปิดใช้อีกครั้ง',
        summary: becoming('activated'),
        consequence: RESUMES,
        saved: MODULE_STATUS_LABEL.activated,
      },
    ],
    retired: [],
  };
  return offered[module.status].filter(({ status }) =>
    ALLOWED_TRANSITIONS[module.status].includes(status),
  );
}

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
        คำประกาศการประมวลผล ฉบับ <Version>{declaration.version}</Version>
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
        <PendingTag>รอการทบทวน</PendingTag>{' '}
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

/**
 * A Processing Declaration version: an identifier, read whole. It moves to the next line
 * before it breaks, and breaks only where it is longer than the line; a browser's translation
 * leaves it alone.
 */
function Version({ children }: { children: string | null }) {
  return (
    <span translate="no" className="inline-block max-w-full break-words tabular-nums">
      {children}
    </span>
  );
}

/** The approval of a new version, said the same before it is saved and in the history after. */
function VersionApproval({ from, to }: { from: string | null; to: string }) {
  return (
    <>
      อนุมัติคำประกาศฉบับใหม่: <Version>{from}</Version> → <Version>{to}</Version>
    </>
  );
}

/** DESIGN.md: dashed is pending; violet stays for a value that is missing. */
function PendingTag({ children }: { children: string }) {
  return (
    <span className="inline-flex h-5 items-center rounded-[4px] border-[1.5px] border-dashed border-ctl px-1.5 text-label font-semibold whitespace-nowrap text-ink">
      {children}
    </span>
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

type HistoryEntry = ModuleView['history'][number];

/**
 * What one entry of the history changed. An Activated Module approved under a new version
 * changed its version, not its status (ADR-0040): the entry before it holds the earlier one.
 */
function changeText(entry: HistoryEntry, history: readonly HistoryEntry[]): ReactNode {
  const before = history[history.indexOf(entry) - 1];
  return approvesVersion(entry) && before ? (
    <VersionApproval
      from={before.processingDeclarationVersion}
      to={entry.processingDeclarationVersion}
    />
  ) : (
    `${MODULE_STATUS_LABEL[entry.fromStatus]} → ${MODULE_STATUS_LABEL[entry.toStatus]}`
  );
}

/** Whether an entry approved a new version and left the status as it was (ADR-0040). */
const approvesVersion = (entry: HistoryEntry) =>
  entry.fromStatus === 'activated' && entry.toStatus === 'activated';

/** A change just saved: what it was, and when. */
interface Saved {
  what: string;
  at: string;
}

function ModuleSection({ module }: { module: ModuleView }) {
  const headingId = `module-${module.moduleId}`;
  const [saved, setSaved] = useState<Saved>();
  const savedRef = useRef<HTMLParagraphElement>(null);
  const latest = module.history.at(-1);
  // The status dates from the change that made it so, not from a later approval of a version.
  const statusChange = module.history.findLast((entry) => !approvesVersion(entry));
  const noticeId = `${headingId}-awaiting`;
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
          บันทึกแล้ว: {saved.what} เวลา {timeText(saved.at)}
        </p>
      )}
      <dl className="grid gap-y-1 sm:grid-cols-[auto_1fr] sm:gap-x-4">
        <dt className="text-sm text-mute">สถานะ</dt>
        <dd>
          <span className="font-semibold">{MODULE_STATUS_LABEL[module.status]}</span>
          {statusChange && (
            // The Dated Stamp Rule: a recorded status says since when and by whom.
            <span className="block text-sm text-mute tabular-nums">
              ตั้งแต่ {timeText(statusChange.changedAt)} · {statusChange.approvedBy.displayName}
            </span>
          )}
          {latest && approvesVersion(latest) && (
            <span className="block text-sm text-mute tabular-nums">
              อนุมัติคำประกาศฉบับ <Version>{latest.processingDeclarationVersion}</Version> เมื่อ{' '}
              {timeText(latest.changedAt)} · {latest.approvedBy.displayName}
            </span>
          )}
          {module.awaitingReapproval && (
            // A condition of the Module, not a status: it stands beside the status it qualifies.
            // Dashed is pending (DESIGN.md); the whole notice is outlined, as a part still
            // awaiting review is only tagged, because this one stops the Module.
            <div
              role="group"
              aria-labelledby={noticeId}
              className="mt-2 space-y-1 rounded-lg border-[1.5px] border-dashed border-ctl px-3 py-2.5 text-sm"
            >
              <p id={noticeId} className="text-control font-semibold">
                รออนุมัติคำประกาศฉบับใหม่
              </p>
              <p>งานปกติและหน้าจอของโมดูลหยุดอยู่จนกว่าจะอนุมัติฉบับใหม่</p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3">
                <dt className="text-mute">ฉบับที่อนุมัติไว้</dt>
                <dd>
                  <Version>{module.approvedVersion}</Version>
                </dd>
                <dt className="text-mute">ฉบับที่ประกาศขณะนี้</dt>
                <dd>
                  <Version>{module.processingDeclaration.version}</Version>
                </dd>
              </dl>
              <p className="text-mute">หน้าที่ต่อข้อมูลที่ถืออยู่ยังดำเนินต่อ</p>
            </div>
          )}
        </dd>
      </dl>
      <Declaration moduleId={module.moduleId} declaration={module.processingDeclaration} />
      <h3 className="text-sm font-semibold text-mute">ประวัติการเปลี่ยนสถานะและการอนุมัติคำประกาศ</h3>
      {module.history.length === 0 ? (
        <p className="text-sm text-mute">ยังไม่มีการเปลี่ยนสถานะ</p>
      ) : (
        <ol className="space-y-3">
          {newestFirst.map((entry) => (
            <li key={entry.changedAt} className="border-t border-rule pt-3 text-sm">
              <p className="font-semibold tabular-nums">{changeText(entry, module.history)}</p>
              <p className="text-mute tabular-nums">
                <time dateTime={entry.changedAt}>{timeText(entry.changedAt)}</time>
                {/* An approval of a version names it in its own line above. */}
                {!approvesVersion(entry) && (
                  <>
                    {' '}
                    · ฉบับ <Version>{entry.processingDeclarationVersion}</Version>
                  </>
                )}{' '}
                · ผู้อนุมัติ {entry.approvedBy.displayName}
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
        onSaved={(what) => setSaved({ what, at: new Date().toISOString() })}
      />
    </section>
  );
}

function StatusChangeForm({
  module,
  onSaved,
}: {
  module: ModuleView;
  onSaved: (what: string) => void;
}) {
  const queryClient = useQueryClient();
  const change = useMutation({
    mutationFn: ({ input }: { input: ModuleStatusChange; saved: string }) =>
      changeModuleStatus(module.moduleId, input),
    onSuccess: async (_result, { saved }) => {
      onSaved(saved);
      await queryClient.invalidateQueries({ queryKey: modulesQueryOptions.queryKey });
    },
  });
  const [problem, setProblem] = useState<string>();
  const [chosenKey, setChosenKey] = useState<OfferedChange['key'] | ''>('');
  const referencesRef = useRef<HTMLTextAreaElement>(null);
  const offered = offeredChanges(module);
  if (offered.length === 0) return null;
  // One change needs no choosing. Of two, neither is chosen for the approver.
  const chosen = offered.length === 1 ? offered[0] : offered.find(({ key }) => key === chosenKey);
  const referencesId = `${module.moduleId}-references`;
  const referencesHintId = `${module.moduleId}-references-hint`;
  const referencesProblemId = `${module.moduleId}-references-problem`;
  const reasonId = `${module.moduleId}-reason`;
  const headingId = `${module.moduleId}-change`;
  const summaryId = `${module.moduleId}-change-summary`;
  return (
    <form
      aria-labelledby={headingId}
      className="space-y-4 border-t border-rule pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!chosen) return;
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
          saved: chosen.saved,
          input: {
            status: chosen.status,
            // The approval is tied to the declaration version shown here.
            processingDeclarationVersion: module.processingDeclaration.version,
            reviewReferences: read.references,
            reason: String(form.get('reason')).trim(),
          },
        });
      }}
    >
      <h3 id={headingId} className="text-title font-bold">
        {offered.length === 1 ? 'เปลี่ยนสถานะ' : 'อนุมัติฉบับใหม่หรือระงับ'}
      </h3>
      {offered.length > 1 && (
        <RadioRows
          id={`${module.moduleId}-change-choice`}
          legend="สิ่งที่จะทำ"
          legendClass="mb-1 text-sm text-mute"
          value={chosenKey}
          options={offered.map(({ key, action }) => ({ value: key, label: action }))}
          onChange={(key) => {
            // The choice being saved stays the choice until that save has its answer.
            if (change.isPending) return;
            // A failure to save the other choice says nothing about this one, nor does a problem.
            change.reset();
            setProblem(undefined);
            setChosenKey(key);
          }}
        />
      )}
      {chosen && (
        // New fields for each choice: evidence and a reason typed for one are not the other's.
        <Fragment key={chosen.key}>
          <div id={summaryId} className="space-y-1">
            <p className="font-semibold">{chosen.summary}</p>
            <p className="text-sm">{chosen.consequence}</p>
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
            <textarea
              id={reasonId}
              name="reason"
              required
              maxLength={500}
              className={textareaClass}
            />
          </div>
          {change.isError && (
            <SaveFailure
              failure={change.error}
              reasons={{ ...MODULE_REFUSAL, ...chosen.refusals }}
            />
          )}
          <SaveButton
            label={chosen.action}
            saving={change.isPending}
            // What pressing it does is said above the fields, out of a screen reader's way.
            describedBy={summaryId}
            // Suspending looks like suspending an account: outlined, not the primary action.
            className={chosen.status === 'suspended' ? secondaryButtonClass : primaryButtonClass}
          />
        </Fragment>
      )}
    </form>
  );
}
