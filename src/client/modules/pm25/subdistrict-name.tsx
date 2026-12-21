import { NotRecorded } from '@/components/shell/data-quality-tag';
import { NO_SUBDISTRICT_NAME } from './pm25-labels';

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
      {code} <NotRecorded>{NO_SUBDISTRICT_NAME}</NotRecorded>
    </>
  ) : (
    `${prefix}${name}`
  );
}
