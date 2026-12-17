import { CountCell, CountGroup } from '@/components/shell/count-group';
import { NotRecorded } from '@/components/shell/data-quality-tag';
import type { PeoplePage } from './people-queries';

/**
 * How many the list holds as it is filtered, with what is not known in a group of its own:
 * Not Assessed is never folded into another figure (#1 story 67).
 */
export function PeopleFigures({
  counts,
}: {
  /** None while the figures of another choice are being read. */
  counts: PeoplePage['counts'] | undefined;
}) {
  return (
    <div className="flex flex-wrap gap-3 max-sm:flex-col">
      <CountGroup label="จำนวนคนในรายชื่อ">
        <CountCell count={counts?.people ?? null}>คน</CountCell>
        <CountCell count={counts?.deviceDependent ?? null}>พึ่งอุปกรณ์การแพทย์</CountCell>
      </CountGroup>
      <CountGroup label="จำนวนที่ข้อมูลยังขาด" missing>
        <CountCell count={counts?.adlNotAssessed ?? null}>
          <NotRecorded>ยังไม่ได้ประเมิน ADL</NotRecorded>
        </CountCell>
        <CountCell count={counts?.deviceNotRecorded ?? null}>
          <NotRecorded>อุปกรณ์ยังไม่บันทึก</NotRecorded>
        </CountCell>
        <CountCell count={counts?.incomplete ?? null}>
          <NotRecorded>ข้อมูลไม่ครบ</NotRecorded>
        </CountCell>
      </CountGroup>
    </div>
  );
}
