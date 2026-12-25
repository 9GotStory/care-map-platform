import { DataQualityTag } from '@/components/shell/data-quality-tag';

/** Said before any figure while no level bands are approved (OI-26; Spec #3 story 6). */
export function NoLevelBands() {
  return (
    <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
      <DataQualityTag>ยังไม่มีเกณฑ์</DataQualityTag>
      <span>ยังไม่มีเกณฑ์สุขภาพที่อนุมัติ ตัวเลขนี้จึงไม่ได้บอกว่าอากาศดีหรือไม่ดี</span>
    </p>
  );
}
