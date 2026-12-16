import { useId } from 'react';
import { NotRecorded } from '@/components/shell/data-quality-tag';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import type { Episode, TriggeringReading } from './episode-queries';
import { figureOf, NATURE_LABEL, PERIOD_LABEL, SYNTHETIC_RULE, UNIT } from './pm25-labels';
import { SubdistrictName } from './subdistrict-name';

/** The readings an episode was proposed on, and the rule they met (Spec #3 story 14). */
export function TriggeringReadings({ triggers, rules }: Pick<Episode, 'triggers' | 'rules'>) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h2 id={id} className="text-title font-bold">
        ค่าฝุ่นที่ทำให้ระบบเสนอ
      </h2>
      <p className="text-sm text-pretty text-mute">
        เกณฑ์ที่ใช้: {rules.startStatement ?? <NotRecorded>ไม่พบเกณฑ์รุ่น {rules.version}</NotRecorded>}
        {rules.synthetic === true && ` ${SYNTHETIC_RULE}`}
      </p>
      <table className="w-full border-collapse tabular-nums max-sm:block sm:overflow-hidden sm:rounded-xl sm:border sm:border-line sm:bg-card">
        <thead className="bg-soft max-sm:sr-only">
          <tr className="text-left text-label font-semibold text-mute">
            {['ตำบล', 'ค่า', 'เวลาของข้อมูล', 'แหล่งและชนิดข้อมูล'].map((column) => (
              <th key={column} scope="col" className="h-10 px-4">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="max-sm:block max-sm:space-y-2.5">
          {triggers.map((trigger) => (
            <TriggerRow
              key={`${trigger.subdistrict.code}:${trigger.averagingPeriod}:${trigger.dataTime}`}
              trigger={trigger}
            />
          ))}
        </tbody>
      </table>
    </section>
  );
}

const cellClass = 'px-4 py-[9px] max-sm:block max-sm:p-0';

function TriggerRow({ trigger }: { trigger: TriggeringReading }) {
  const { subdistrict, value, averagingPeriod, dataTime, source, nature } = trigger;
  return (
    <tr className="border-rule align-top max-sm:block max-sm:space-y-1 max-sm:rounded-xl max-sm:border max-sm:border-line max-sm:bg-card max-sm:px-3.5 max-sm:py-3 sm:border-t">
      <th scope="row" className={`${cellClass} text-left font-semibold max-sm:text-title`}>
        <SubdistrictName subdistrict={subdistrict} />
      </th>
      <td className={cellClass}>
        <b className="font-bold">{figureOf(value)}</b> {UNIT}{' '}
        <span className="text-sm text-mute sm:block">{PERIOD_LABEL[averagingPeriod]}</span>
      </td>
      <td className={cellClass}>{thaiDateTimeOfInstant(dataTime)}</td>
      <td className={`${cellClass} text-sm text-mute`}>
        <span className="block text-ink">
          {source.name ?? <NotRecorded>ไม่ทราบชื่อแหล่ง ({source.id})</NotRecorded>}
        </span>{' '}
        {NATURE_LABEL[nature]}
      </td>
    </tr>
  );
}
