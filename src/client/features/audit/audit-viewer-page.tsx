import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { auditSearchOptions, AuditSearchError, type AuditFilters } from './queries';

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
  const filters: Record<string, string> = {};
  for (const [name, value] of new FormData(form)) {
    const text = String(value).trim();
    if (text !== '') filters[name] = text;
  }
  // Only known fields reach here and the server validates them, refusing and recording anything else.
  return filters as AuditFilters;
}

export function AuditViewerPage() {
  const [filters, setFilters] = useState<AuditFilters>({});
  const [page, setPage] = useState(1);
  const search = useQuery(auditSearchOptions(filters, page));

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFilters(filtersFrom(event.currentTarget));
    setPage(1);
  };

  const failure = search.error instanceof AuditSearchError ? search.error.code : undefined;
  const pageCount = search.data
    ? Math.max(1, Math.ceil(search.data.total / search.data.pageSize))
    : 1;

  return (
    <section className="space-y-6">
      <h1 className="text-2xl leading-snug font-bold tracking-[-0.01em]">บันทึกการตรวจสอบ</h1>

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
                {field.label}
                <input
                  name={field.name}
                  type={field.type ?? 'text'}
                  className="h-[42px] rounded-lg border border-ctl bg-card px-2.5 text-base text-ink"
                />
              </label>
            ))}
            <label className="flex flex-col gap-1 text-sm text-mute">
              ผลลัพธ์
              <select
                name="outcome"
                className="h-[42px] rounded-lg border border-ctl bg-card px-2.5 text-base text-ink"
              >
                <option value="">ทั้งหมด</option>
                <option value="granted">{OUTCOME_LABEL.granted}</option>
                <option value="refused">{OUTCOME_LABEL.refused}</option>
                <option value="failed">{OUTCOME_LABEL.failed}</option>
              </select>
            </label>
            <div className="flex items-end">
              <button
                type="submit"
                className="h-[42px] rounded-lg bg-flood px-[14px] font-semibold text-white hover:bg-flood-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood"
              >
                ค้นหา
              </button>
            </div>
          </form>

          {search.isPending && <p className="text-mute">กำลังค้นหา…</p>}
          {search.isError && (
            <p
              role="alert"
              className="max-w-xl rounded-lg border-[1.5px] border-crit bg-crit-tint p-4 text-crit-ink"
            >
              {failure === 'AUDIT_UNAVAILABLE'
                ? 'ระบบบันทึกการตรวจสอบไม่พร้อม จึงไม่ได้แสดงข้อมูลใด ๆ ลองใหม่อีกครั้ง'
                : 'ค้นหาไม่สำเร็จ จึงไม่ได้แสดงข้อมูลใด ๆ ลองใหม่อีกครั้ง'}
            </p>
          )}
          {search.data && !search.isError && (
            <>
              {search.data.entries.length === 0 ? (
                <p className="text-mute">ไม่พบรายการ</p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-line bg-card">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead className="bg-soft text-[13px] font-semibold whitespace-nowrap text-mute">
                      <tr>
                        <th className="px-3 py-2">เวลา</th>
                        <th className="px-3 py-2">ผู้กระทำ</th>
                        <th className="px-3 py-2">การกระทำ</th>
                        <th className="px-3 py-2">โมดูล</th>
                        <th className="px-3 py-2">เป้าหมาย</th>
                        <th className="px-3 py-2">ผลลัพธ์</th>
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
                            {entry.targetReference ?? '—'}
                          </td>
                          <td className="px-3 py-2 font-semibold">
                            {OUTCOME_LABEL[entry.outcome]}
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
                  className="h-[38px] rounded-lg border border-ctl bg-card px-[14px] font-semibold disabled:cursor-not-allowed disabled:border-rule disabled:text-faint"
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
                  className="h-[38px] rounded-lg border border-ctl bg-card px-[14px] font-semibold disabled:cursor-not-allowed disabled:border-rule disabled:text-faint"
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
