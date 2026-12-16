import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { PageSection } from '@/components/shell/page-section';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import type { PersonView } from './people-queries';

type Ending = PersonView['endingEnrollments'][number];

/**
 * Which Modules have ended what they had open for a Deceased Person (#1 story 50), for the
 * office that follows it up. A Module that has not answered is said to be waiting, never done.
 */
export function EndingEnrollments({ endings }: { endings: readonly Ending[] }) {
  return (
    <PageSection title="การปิดการติดตามในโมดูลอื่น">
      {endings.length === 0 ? (
        <p className="text-mute">กำลังแจ้งโมดูลอื่น โหลดหน้านี้ใหม่เพื่อดูผล</p>
      ) : (
        <ul className="divide-y divide-rule">
          {endings.map((ending) => (
            <li
              key={ending.moduleId}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2"
            >
              <span>{ending.moduleName}</span> <EndingState ending={ending} />
            </li>
          ))}
        </ul>
      )}
      {endings.some(({ state }) => state === 'failed') && (
        <p className="text-sm text-pretty text-mute">
          รายการที่ยังปิดไม่สำเร็จรอผู้ดูแลระบบตรวจ การบันทึกการเสียชีวิตไม่ได้รับผลกระทบ
        </p>
      )}
    </PageSection>
  );
}

function EndingState({ ending: { state, settledAt } }: { ending: Ending }) {
  if (state === 'waiting') return <DataQualityTag dotted>รอยืนยัน</DataQualityTag>;
  if (state === 'failed') return <DataQualityTag>ยังปิดไม่สำเร็จ</DataQualityTag>;
  return (
    <span className="text-sm tabular-nums">
      {state === 'confirmed' ? 'ปิดแล้ว' : 'ไม่ต้องปิด'}
      {settledAt && <span className="text-mute"> {thaiDateTimeOfInstant(settledAt)}</span>}
    </span>
  );
}
