import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ALLOWED_TRANSITIONS,
  MAX_REVIEW_REFERENCE_LENGTH,
  REVIEW_KINDS,
  type ModuleActivationStatus,
  type ModuleId,
  type ModuleStatusChange,
  type ReviewKind,
} from '@shared/schemas/modules';
import { DataQualityTag, NotRecorded } from '@/components/shell/data-quality-tag';
import { PageReadState } from '@/components/shell/page-read-state';
import { pageTitleClass } from '@/components/shell/page-style';
import { RadioRows } from '@/components/shell/radio-rows';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import type { RefusalReasons } from '@/lib/failure-code';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageRead } from '@/lib/use-page-read';
import { wiring } from '@/components/shell/field-wiring';
import { focusField } from '@/components/shell/focus-field';
import { invalidControl } from '@/components/shell/form-fields';
import {
  controlClass,
  primaryButtonClass,
  secondaryButtonClass,
  textareaClass,
} from '@/components/shell/form-controls';
import { timeText } from '@/features/accounts/labels';
import { accountsQueryOptions } from '@/features/accounts/queries';
import { MODULE_REFUSAL, MODULE_STATUS_LABEL, REVIEW_KIND_LABEL } from './labels';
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
    refusals: {
      // Its screens are stopped too, so no event can be closed until the version is approved.
      MODULE_HAS_OPEN_EVENT:
        'โมดูลนี้มีเหตุการณ์ที่เปิดอยู่ อนุมัติคำประกาศฉบับใหม่และปิดเหตุการณ์ให้ครบก่อน แล้วจึงระงับได้',
    },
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
  useDocumentTitle('การเปิดใช้โมดูล');
  const modules = useQuery(modulesQueryOptions);
  const read = usePageRead(modules);
  return (
    <section className="max-w-3xl space-y-6">
      <h1 className={pageTitleClass}>การเปิดใช้โมดูล</h1>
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

/** DESIGN.md's Body: what the approver reads and checks. Tabular; 15px, and 16px on a phone. */
const bodyClass = 'text-body-phone tabular-nums sm:text-body';

/** From 761px, labels in a column as wide as the widest, then values that wrap in the rest. */
const labelAndValueColumnsClass = 'sm:grid-cols-[auto_minmax(0,1fr)]';

/** Across a card's label-and-value grid, and from 761px on that grid's two columns. */
const cardColumnsClass = 'grid sm:col-span-2 sm:grid-cols-subgrid';

/**
 * A list of labelled values on a card's columns. From 761px its labels stand in the card's
 * label column, so every such list of one card ends its labels at one width.
 */
const labelledValuesClass = `${cardColumnsClass} sm:items-baseline`;

/**
 * A label and its value, in a list of them. On a phone the two are one cell, the label standing
 * on its value, and the cell is no wider than the card; from 761px they stand in the list's
 * two columns. The value is DESIGN.md's Body and breaks inside its column, however long.
 */
function LabelledValue({
  label,
  translate,
  children,
}: {
  label: string;
  /** For an identifier, read whole: a browser's translation leaves it alone. */
  translate?: 'no';
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 sm:contents">
      <dt className="text-sm text-mute tabular-nums">{label}</dt>
      <dd translate={translate} className={`min-w-0 break-words ${bodyClass}`}>
        {children}
      </dd>
    </div>
  );
}

/** What the approval is tied to: the declaration itself, not only its version (critique F2). */
function Declaration({ declaration }: { declaration: DeclarationView }) {
  const rows: [string, DeclarationView[keyof DeclarationView]][] = [
    ['วัตถุประสงค์', declaration.purpose],
    ['ฐานทางกฎหมาย', declaration.legalBasis],
    ['ข้อมูลที่ใช้', declaration.requiredData],
    ['ผู้รับข้อมูล', declaration.recipients],
    ['ระยะเวลาเก็บ', declaration.retention],
  ];
  return (
    // The heading names what follows it, and no group is named by it: it is announced once.
    <div className={`${cardColumnsClass} gap-y-2`}>
      {/* It names what the approval is tied to, so it is no weaker than the form's heading. */}
      <h3 className="text-title font-bold sm:col-span-2">
        คำประกาศการประมวลผล ฉบับ <Version>{declaration.version}</Version>
      </h3>
      {/*
        On a phone a label stands on its value, and apart from the value above it. Beside their
        labels, rows stand further apart than the entries of one row's list.
      */}
      <dl className={`${labelledValuesClass} gap-y-3 sm:gap-y-2`}>
        {rows.map(([label, value]) => (
          <LabelledValue
            key={label}
            label={hasSeveralEntries(value) ? `${label} (${value.length} รายการ)` : label}
          >
            <DeclaredValue value={value} />
          </LabelledValue>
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

/** A field that can keep a change from being sent: each review's reference, and the reason. */
type FormField = ReviewKind | 'reason';

/** The fields in the order they are asked, which is the order the keyboard is taken to them. */
const FORM_FIELDS: readonly FormField[] = [...REVIEW_KINDS, 'reason'];

/** A field's id, by which its label, its problem and the keyboard find it. */
const fieldIdOf = (moduleId: ModuleId, field: FormField) => `${moduleId}-${field}`;

/** What keeps each field from being sent; none of them when the server would take the change. */
type Problems = Partial<Record<FormField, string>>;

/** What was typed into a field, as the server reads it. */
const enteredIn = (form: FormData, field: FormField) => String(form.get(field)).trim();

/**
 * What the server would refuse of the form, said beside each field before anything is sent.
 * Only a change to Activated cites reviews (ADR-0040).
 */
function problemsOf(form: FormData, citesReviews: boolean): Problems {
  const problems: Problems = {};
  for (const kind of citesReviews ? REVIEW_KINDS : []) {
    const { length } = enteredIn(form, kind);
    // Said under its own field, so neither repeats the field's label. A reference too long is
    // said to be, never cut: the history keeps it for good (critique F4).
    if (length === 0) problems[kind] = 'ใส่เลขที่หรือรหัสอ้างอิงของเอกสาร';
    else if (length > MAX_REVIEW_REFERENCE_LENGTH) {
      problems[kind] = `ยาวเกิน ${MAX_REVIEW_REFERENCE_LENGTH} ตัวอักษร`;
    }
  }
  if (enteredIn(form, 'reason').length === 0) problems.reason = 'ใส่เหตุผล';
  return problems;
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

/**
 * The reviews one change cited, each under the name of its kind (ADR-0040). A suspension
 * cites none, and says nothing of them. An activation recorded before the reviews were named
 * holds none by kind, and says so, so that it is not read as an approval on no evidence.
 */
function ReviewsCited({ id, entry }: { id: string; entry: HistoryEntry }) {
  const references = entry.reviewReferences;
  if (references === null) {
    return entry.toStatus === 'activated' ? (
      // A label and a data-quality tag, with no value at Body: it keeps their step.
      <p className="text-sm">
        หลักฐานการอนุมัติ: <NotRecorded>บันทึกก่อนเริ่มแยกตามผลทบทวน</NotRecorded>
      </p>
    ) : null;
  }
  return (
    <div role="group" aria-labelledby={id}>
      <p id={id} className="text-sm">
        หลักฐานการอนุมัติ
      </p>
      {/* As in the declaration: on a phone a label stands on its own reference. */}
      <dl
        className={`mt-1 grid gap-x-3 gap-y-2 pl-3 sm:items-baseline sm:gap-y-1 ${labelAndValueColumnsClass}`}
      >
        {REVIEW_KINDS.map((kind) => (
          // An identifier, read whole: a browser's translation leaves it alone. It may be as long
          // as a reference is allowed to be with no space in it, and still breaks in its column.
          <LabelledValue key={kind} label={REVIEW_KIND_LABEL[kind]} translate="no">
            {references[kind]}
          </LabelledValue>
        ))}
      </dl>
    </div>
  );
}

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
          className="rounded-lg border-[1.5px] border-ok bg-ok-tint px-3 py-2.5 text-(length:--text-secondary) text-ok-ink"
        >
          บันทึกแล้ว: {saved.what} เวลา {timeText(saved.at)}
        </p>
      )}
      {/* One grid for the status and the declaration, so that their labels share a column. */}
      <div className={`grid gap-y-4 sm:gap-x-4 ${labelAndValueColumnsClass}`}>
        <dl className={labelledValuesClass}>
          {/* A name in a stamp may be long and unspaced: it breaks inside the column. */}
          <LabelledValue label="สถานะ">
            <span className="font-semibold">{MODULE_STATUS_LABEL[module.status]}</span>
            {statusChange && (
              // The Dated Stamp Rule: a recorded status says since when and by whom.
              <span className="block text-sm text-mute">
                ตั้งแต่ {timeText(statusChange.changedAt)} · {statusChange.approvedBy.displayName}
              </span>
            )}
            {latest && approvesVersion(latest) && (
              <span className="block text-sm text-mute">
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
          </LabelledValue>
        </dl>
        <Declaration declaration={module.processingDeclaration} />
      </div>
      <h3 className="text-sm font-semibold text-mute">ประวัติการเปลี่ยนสถานะและการอนุมัติคำประกาศ</h3>
      {module.history.length === 0 ? (
        <p className="text-sm text-mute">ยังไม่มีการเปลี่ยนสถานะ</p>
      ) : (
        <ol className="space-y-3">
          {newestFirst.map((entry) => (
            // What changed with its stamp, the evidence where the change cited any, and the
            // reason: each set apart. A long name or reason with no space breaks inside the card.
            <li
              key={entry.changedAt}
              className={`space-y-2 border-t border-rule pt-3 break-words ${bodyClass}`}
            >
              <div>
                <p className="font-semibold">{changeText(entry, module.history)}</p>
                <p className="text-sm text-mute">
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
              </div>
              <ReviewsCited
                id={`${headingId}-reviews-${module.history.indexOf(entry)}`}
                entry={entry}
              />
              <p>
                <span className="text-sm">เหตุผล:</span> {entry.reason}
              </p>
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

/**
 * One field for each review becoming Activated cites (ADR-0040). Each takes a document's
 * number or code only, and is never filled in from an earlier approval.
 */
function ReviewFields({
  moduleId,
  problems,
  citedBefore,
  onCorrect,
}: {
  moduleId: ModuleId;
  problems: Problems;
  /** Whether an earlier approval of this Module cited reviews, which may be cited again. */
  citedBefore: boolean;
  /** A field was typed in: what was wrong with it no longer stands. */
  onCorrect: (field: FormField) => void;
}) {
  const hintId = `${moduleId}-references-hint`;
  return (
    <fieldset>
      {/* The legend and what it asks for read as one heading, apart from the fields below. */}
      <legend className="mb-1 text-sm font-semibold text-mute">หลักฐานการอนุมัติ</legend>
      <p id={hintId} className="text-sm text-mute">
        ใส่เลขที่หรือรหัสอ้างอิงของเอกสารเท่านั้น ห้ามใส่ชื่อหรือข้อมูลส่วนบุคคล
      </p>
      {citedBefore && (
        // The approver judges whether an earlier review still holds; the screen fills in none.
        <p className="text-sm text-mute">เลขที่จากการอนุมัติครั้งก่อนในประวัติ อ้างซ้ำได้หากเห็นว่ายังใช้ได้</p>
      )}
      <div className="mt-3 space-y-3">
        {REVIEW_KINDS.map((kind) => {
          const { control, message } = wiring(fieldIdOf(moduleId, kind), problems[kind]);
          const problemId = control['aria-describedby'];
          return (
            // The form's width, as the reason is: a long reference is checked whole.
            <div key={kind} className="flex flex-col gap-1">
              <label htmlFor={control.id} className="text-sm text-mute">
                {REVIEW_KIND_LABEL[kind]}
              </label>
              <input
                {...control}
                // What is wrong with it is said first, then what the field takes.
                aria-describedby={problemId ? `${problemId} ${hintId}` : hintId}
                name={kind}
                required
                // A code, not prose: nothing corrects, capitalises or translates it.
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                translate="no"
                onChange={() => onCorrect(kind)}
                className={`${controlClass} ${invalidControl} tabular-nums`}
              />
              {message}
            </div>
          );
        })}
      </div>
    </fieldset>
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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: modulesQueryOptions.queryKey }),
        // Whether a role's Service Unit can be checked follows the registry's status (#97).
        queryClient.invalidateQueries({ queryKey: accountsQueryOptions.queryKey }),
      ]);
    },
  });
  const [problems, setProblems] = useState<Problems>({});
  const [chosenKey, setChosenKey] = useState<OfferedChange['key'] | ''>('');
  // A problem stands until its field is typed in again, not until the next try (critique F3).
  const correct = (field: FormField) =>
    setProblems((standing) => (field in standing ? { ...standing, [field]: undefined } : standing));
  const offered = offeredChanges(module);
  if (offered.length === 0) return null;
  // One change needs no choosing. Of two, neither is chosen for the approver.
  const chosen = offered.length === 1 ? offered[0] : offered.find(({ key }) => key === chosenKey);
  const reason = wiring(fieldIdOf(module.moduleId, 'reason'), problems.reason);
  const headingId = `${module.moduleId}-change`;
  const summaryId = `${module.moduleId}-change-summary`;
  return (
    <form
      aria-labelledby={headingId}
      // Its own messages, beside each field and in Thai, in place of the browser's (critique F1).
      noValidate
      className="space-y-4 border-t border-rule pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!chosen) return;
        // A failure from an earlier save is not left beside this attempt's own problem.
        change.reset();
        const form = new FormData(event.currentTarget);
        const found = problemsOf(form, chosen.status === 'activated');
        setProblems(found);
        const first = FORM_FIELDS.find((field) => found[field] !== undefined);
        if (first) {
          focusField(fieldIdOf(module.moduleId, first));
          return;
        }
        // The approval is tied to the declaration version shown here.
        const versionAndReason = {
          processingDeclarationVersion: module.processingDeclaration.version,
          reason: enteredIn(form, 'reason'),
        };
        change.mutate({
          saved: chosen.saved,
          input:
            chosen.status === 'activated'
              ? {
                  status: chosen.status,
                  ...versionAndReason,
                  reviewReferences: {
                    purposeAndLegalBasisReview: enteredIn(form, 'purposeAndLegalBasisReview'),
                    securityReview: enteredIn(form, 'securityReview'),
                    migrationVerification: enteredIn(form, 'migrationVerification'),
                  },
                }
              : // A suspension stops the use of data, so it cites a reason and no review.
                { status: chosen.status, ...versionAndReason },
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
            setProblems({});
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
          {chosen.status === 'activated' && (
            <ReviewFields
              moduleId={module.moduleId}
              problems={problems}
              citedBefore={module.history.some((entry) => entry.reviewReferences !== null)}
              onCorrect={correct}
            />
          )}
          <div className="flex flex-col gap-1">
            <label htmlFor={reason.control.id} className="text-sm text-mute">
              เหตุผล
            </label>
            <textarea
              {...reason.control}
              name="reason"
              required
              maxLength={500}
              onChange={() => correct('reason')}
              className={`${textareaClass} ${invalidControl}`}
            />
            {reason.message}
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
