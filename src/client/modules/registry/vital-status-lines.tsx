import { Link } from 'react-router';
import { smallLinkClass } from '@/components/shell/page-style';
import { thaiDate } from '@/lib/thai-date';
import { fromDeathSource } from './death-labels';
import { VITAL_STATUS_LABEL } from '@/lib/person-labels';
import type { PersonView } from './people-queries';
import { stampText } from './stamp-text';
import { VitalStatusText } from './vital-status-text';

/**
 * The Vital Status at the head of the person page, with what it rests on once a death was
 * reported or confirmed, and the one way to record or correct a death (#21; #1 stories 112–114).
 */
export function VitalStatusLines({ handle, person }: { handle: string; person: PersonView }) {
  const { vitalStatus, vitalStatusRecord: record } = person;
  const recordDeath = (label: string) => (
    <Link to={`/person/death#${handle}`} className={smallLinkClass}>
      {label}
    </Link>
  );
  const correctDeath = (label: string) =>
    person.canCorrectDeath && (
      <Link to={`/person/death-correction#${handle}`} className={smallLinkClass}>
        {label}
      </Link>
    );
  if (vitalStatus === 'alive') {
    return (
      <p className="flex flex-wrap items-center gap-x-3">
        <span>สถานะการมีชีวิต: {VITAL_STATUS_LABEL.alive}</span>
        {recordDeath('บันทึกการเสียชีวิต…')}
      </p>
    );
  }
  const recorded = record && (
    <p className="text-sm text-mute tabular-nums">บันทึก {stampText(record.recorded)}</p>
  );
  if (vitalStatus === 'unknown') {
    return (
      <div className="space-y-0.5">
        <p>
          <VitalStatusText status="unknown" />
        </p>
        {record?.operation === 'death_report' && (
          <>
            <p className="text-sm">มีข่าวว่าเสียชีวิต {fromDeathSource(record.source)}</p>
            {recorded}
          </>
        )}
        <p className="flex flex-wrap gap-x-5">
          {recordDeath('ยืนยันการเสียชีวิต…')}
          {record?.operation === 'death_report' && correctDeath('ข่าวนี้ไม่จริง…')}
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-0.5">
      <p className="tabular-nums">
        สถานะการมีชีวิต: <strong className="font-bold">{VITAL_STATUS_LABEL.deceased}</strong>
        {record && ` ${thaiDate(record.effectiveOn)}`}
      </p>
      {record && <p className="text-sm text-mute">{fromDeathSource(record.source)}</p>}
      {recorded}
      {correctDeath('บันทึกผิด แก้ไข…')}
    </div>
  );
}
