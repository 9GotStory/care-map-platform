import { NotRecorded } from '@/components/shell/data-quality-tag';
import type { PeoplePage } from './people-queries';

const countFormat = new Intl.NumberFormat('th-TH');

/** What is not known of those each filter leaves out unasked. */
const NOT_KNOWN = {
  residence: 'ยังไม่บันทึกที่อยู่',
  level: 'ยังไม่มีระดับพึ่งพิง',
  device: 'ยังไม่บันทึกอุปกรณ์',
  caregiver: 'ยังไม่บันทึกผู้ดูแล',
} satisfies Record<keyof PeoplePage['leftOut'], string>;

/** Whom the filters leave out only because nobody recorded what they ask about (#1 story 69). */
export function PeopleLeftOut({ leftOut }: { leftOut: PeoplePage['leftOut'] }) {
  const gaps = (Object.keys(NOT_KNOWN) as (keyof typeof NOT_KNOWN)[]).flatMap((of) => {
    const count = leftOut[of] ?? 0;
    return count > 0 ? [{ of, count }] : [];
  });
  if (gaps.length === 0) return null;
  return (
    <div className="space-y-1 tabular-nums">
      {gaps.map(({ of, count }) => (
        <p key={of} className="text-pretty">
          <NotRecorded>
            {`อีก ${countFormat.format(count)} คน${NOT_KNOWN[of]} จึงไม่อยู่ในรายชื่อนี้`}
          </NotRecorded>
        </p>
      ))}
      {gaps.length > 1 && <p className="text-sm text-mute">คนเดียวกันอาจนับในมากกว่าหนึ่งข้อ</p>}
    </div>
  );
}
