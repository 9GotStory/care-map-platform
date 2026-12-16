import { NotRecorded } from '@/components/shell/data-quality-tag';

/** A subdistrict by name, or by its code, said to be without one; a code never passes for a name. */
export function SubdistrictName({
  subdistrict: { code, name },
  prefix = 'ต.',
}: {
  subdistrict: { code: string; name: string | null };
  /** Empty where a column already says these are subdistricts. */
  prefix?: 'ต.' | '';
}) {
  return name === null ? (
    <>
      {code} <NotRecorded>ยังไม่บันทึกชื่อตำบล</NotRecorded>
    </>
  ) : (
    `${prefix}${name}`
  );
}
