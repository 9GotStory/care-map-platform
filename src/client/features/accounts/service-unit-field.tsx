import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { controlClass } from '@/components/shell/form-controls';
import { LoadFailure } from '@/components/shell/page-read-state';
import { usePageRead } from '@/lib/use-page-read';
import { REGISTRY_NOT_ACTIVATED } from './labels';
import { serviceUnitsQueryOptions, type ShownRole } from './queries';

/** The Service Unit Staff role an account holds, with what master data says of its unit. */
type HeldUnit = Extract<ShownRole, { role: 'service_unit_staff' }>;

/** The Service Unit of a Service Unit Staff role, chosen by its name in master data (#97). */
export function ServiceUnitField({
  held,
  value,
  onChange,
}: {
  /** What the account holds as it was read, if it holds the role. */
  held?: HeldUnit;
  value: string;
  onChange: (serviceUnitId: string) => void;
}) {
  const id = useId();
  const query = useQuery(serviceUnitsQueryOptions);
  const read = usePageRead(query);
  // Null while the registry is not Activated; undefined while the list is not read.
  const units = query.data?.serviceUnits;
  // The unit held stays chosen while the list is on its way, or cannot be read.
  const unlisted = value !== '' && !units?.some((unit) => unit.serviceUnitId === value);
  const note = noteOn(units, held);
  return (
    <div className="ml-8 flex flex-col gap-1">
      <label htmlFor={id} className="text-sm text-mute">
        หน่วยบริการ
      </label>
      <select
        id={id}
        required
        aria-describedby={note && `${id}-note`}
        className={controlClass}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">เลือกหน่วย</option>
        {unlisted && (
          <option value={value}>
            {held?.serviceUnit.state === 'known' ? held.serviceUnit.name : value}
          </option>
        )}
        {units?.map((unit) => (
          <option key={unit.serviceUnitId} value={unit.serviceUnitId}>
            {unit.name}
          </option>
        ))}
      </select>
      {note && (
        <p id={`${id}-note`} className={`text-sm ${note.dataQuality ? 'text-dq' : 'text-ink'}`}>
          {note.text}
        </p>
      )}
      {read.status === 'failed' && (
        <LoadFailure title="โหลดรายชื่อหน่วยบริการไม่สำเร็จ" reason="จึงยังเลือกหน่วยอื่นไม่ได้" read={read} />
      )}
    </div>
  );
}

/** What stands in the way of the choice, if anything: that there is none, or that one is owed. */
function noteOn(
  units: readonly unknown[] | null | undefined,
  held: HeldUnit | undefined,
): { text: string; dataQuality: boolean } | undefined {
  if (units === null) return { text: REGISTRY_NOT_ACTIVATED, dataQuality: false };
  if (units?.length === 0) {
    return { text: 'ยังไม่มีหน่วยบริการในทะเบียน เพิ่มที่หน้าข้อมูลหลักก่อน', dataQuality: false };
  }
  if (held?.serviceUnit.state !== 'unknown') return undefined;
  return {
    text: `หน่วยที่บันทึกไว้ (${held.serviceUnitId}) ไม่พบในทะเบียน เลือกหน่วยใหม่ก่อนบันทึก`,
    dataQuality: true,
  };
}
