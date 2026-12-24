import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { EnglishWords } from '@/components/shell/english-words';
import { PageReadState } from '@/components/shell/page-read-state';
import { pageTitleClass } from '@/components/shell/page-style';
import { failureCode } from '@/lib/failure-code';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageRead } from '@/lib/use-page-read';
import {
  controlClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '@/components/shell/form-controls';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { PERMISSION_SET_LABEL, roleText } from '@/features/accounts/labels';
import {
  AUDIT_OUTCOMES,
  listReadDetailsSchema,
  type AuditFilters,
} from '@shared/schemas/audit-search';
import { auditSearchOptions } from './queries';

const OUTCOME_LABEL = { granted: 'อนุญาต', refused: 'ปฏิเสธ', failed: 'ล้มเหลว' } as const;

const FIELDS: ReadonlyArray<{ name: keyof AuditFilters; label: string; type?: string }> = [
  { name: 'actorId', label: 'ผู้กระทำ (User ID)' },
  { name: 'action', label: 'การกระทำ' },
  { name: 'moduleId', label: 'โมดูล' },
  { name: 'targetReference', label: 'เป้าหมาย (รหัสอ้างอิง)' },
  { name: 'from', label: 'ตั้งแต่วันที่', type: 'date' },
  { name: 'to', label: 'ถึงวันที่', type: 'date' },
];

const timeFormat = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'Asia/Bangkok',
});

function filtersFrom(form: HTMLFormElement): AuditFilters {
  const data = new FormData(form);
  const read = (name: keyof AuditFilters) => {
    const text = String(data.get(name) ?? '').trim();
    return text === '' ? undefined : text;
  };
  const outcome = read('outcome');
  return {
    actorId: read('actorId'),
    action: read('action'),
    moduleId: read('moduleId'),
    targetReference: read('targetReference'),
    from: read('from'),
    to: read('to'),
    outcome: AUDIT_OUTCOMES.find((known) => known === outcome),
  };
}

/** DESIGN.md: an empty value is a Faint Grey dash. */
const EMPTY = <span className="text-faint">—</span>;

/** A list read's list, filters and result count (OI-37); nothing for other entries. */
function ListReadCell({ details }: { details: unknown }) {
  const read = listReadDetailsSchema.safeParse(details);
  if (!read.success) return EMPTY;
  const filters = Object.entries(read.data.filters)
    .map(([name, value]) => `${name}: ${value}`)
    .join(', ');
  return (
    <>
      <span className="block whitespace-nowrap">
        รายการ {read.data.list} พบ {read.data.resultCount} รายการ
      </span>
      {/* The map covers every page of its list, so it places more than the page names (#32). */}
      {read.data.mappedCount !== undefined && (
        <span className="block whitespace-nowrap">บนแผนที่ {read.data.mappedCount} คน</span>
      )}
      {filters !== '' && <span className="block text-mute">{filters}</span>}
    </>
  );
}

export function AuditViewerPage() {
  useDocumentTitle('บันทึกการตรวจสอบ');
  const [filters, setFilters] = useState<AuditFilters>({});
  const [page, setPage] = useState(1);
  const search = useQuery(auditSearchOptions(filters, page));

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFilters(filtersFrom(event.currentTarget));
    setPage(1);
  };

  const read = usePageRead(search);
  const failure = read.status === 'failed' ? failureCode(read.failure) : undefined;
  const pageCount = search.data
    ? Math.max(1, Math.ceil(search.data.total / search.data.pageSize))
    : 1;

  return (
    <section className="space-y-6">
      <h1 className={pageTitleClass}>บันทึกการตรวจสอบ</h1>

      {failure === 'FORBIDDEN' ? (
        <p className="max-w-xl rounded-xl border border-line bg-card p-6">
          บัญชีนี้ไม่มีสิทธิ์ดูบันทึกการตรวจสอบ
        </p>
      ) : (
        <>
          <form
            onSubmit={onSubmit}
            className="grid grid-cols-1 gap-4 rounded-xl border border-line bg-card p-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            {FIELDS.map((field) => (
              <label key={field.name} className="flex flex-col gap-1 text-sm text-mute">
                <EnglishWords>{field.label}</EnglishWords>
                <input name={field.name} type={field.type ?? 'text'} className={controlClass} />
              </label>
            ))}
            <label className="flex flex-col gap-1 text-sm text-mute">
              ผลลัพธ์
              <select name="outcome" className={controlClass}>
                <option value="">ทั้งหมด</option>
                <option value="granted">{OUTCOME_LABEL.granted}</option>
                <option value="refused">{OUTCOME_LABEL.refused}</option>
                <option value="failed">{OUTCOME_LABEL.failed}</option>
              </select>
            </label>
            <div className="flex items-end">
              <button type="submit" className={primaryButtonClass}>
                ค้นหา
              </button>
            </div>
          </form>

          <PageReadState read={read} title="โหลดบันทึกการตรวจสอบไม่สำเร็จ" />
          {read.status === 'ready' && search.data && (
            <>
              {search.data.entries.length === 0 ? (
                <p className="text-mute">ไม่พบรายการ</p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-line bg-card">
                  <table className="w-full min-w-[960px] text-left text-sm">
                    <thead className="bg-soft text-label font-semibold whitespace-nowrap text-mute">
                      <tr>
                        <th className="px-3 py-2">เวลา</th>
                        <th className="px-3 py-2">ผู้กระทำ</th>
                        <th className="px-3 py-2">การกระทำ</th>
                        <th className="px-3 py-2">โมดูล</th>
                        <th className="px-3 py-2">เป้าหมาย</th>
                        <th className="px-3 py-2">ผลลัพธ์</th>
                        <th className="px-3 py-2">เหตุผล</th>
                        <th className="px-3 py-2">สิทธิ์ที่ใช้</th>
                        <th className="px-3 py-2">รายละเอียด</th>
                      </tr>
                    </thead>
                    <tbody>
                      {search.data.entries.map((entry) => (
                        <tr key={entry.auditEventId} className="border-t border-rule">
                          <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                            {timeFormat.format(new Date(entry.occurredAt))}
                          </td>
                          <td className="px-3 py-2 font-mono text-xs whitespace-nowrap">
                            {entry.actorId}
                          </td>
                          <td className="px-3 py-2">{entry.action}</td>
                          <td className="px-3 py-2">{entry.moduleId}</td>
                          <td className="px-3 py-2 font-mono text-xs whitespace-nowrap">
                            {entry.targetReference ?? EMPTY}
                          </td>
                          <td className="px-3 py-2 font-semibold">
                            {OUTCOME_LABEL[entry.outcome]}
                          </td>
                          <td className="px-3 py-2">{entry.reason ?? EMPTY}</td>
                          <td className="px-3 py-2">
                            {entry.authorizationContext === null ? (
                              <DataQualityTag>อ่านไม่ได้</DataQualityTag>
                            ) : (
                              <>
                                {entry.authorizationContext.roles.map((assignment) => (
                                  <span key={assignment.role} className="block whitespace-nowrap">
                                    {roleText(assignment)}
                                  </span>
                                ))}
                                {entry.authorizationContext.permissionSets.map((set) => (
                                  <span key={set} className="block">
                                    {PERMISSION_SET_LABEL[set]}
                                  </span>
                                ))}
                              </>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <ListReadCell details={entry.details} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <nav aria-label="หน้าผลการค้นหา" className="flex items-center gap-3 text-sm">
                <button
                  type="button"
                  aria-label="หน้าก่อนหน้า"
                  disabled={page <= 1}
                  onClick={() => setPage((current) => current - 1)}
                  className={secondaryButtonClass}
                >
                  ก่อนหน้า
                </button>
                <span className="tabular-nums">
                  หน้า {page} จาก {pageCount}
                </span>
                <button
                  type="button"
                  aria-label="หน้าถัดไป"
                  disabled={page >= pageCount}
                  onClick={() => setPage((current) => current + 1)}
                  className={secondaryButtonClass}
                >
                  ถัดไป
                </button>
              </nav>
            </>
          )}
        </>
      )}
    </section>
  );
}
