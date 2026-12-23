import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { NotRecorded } from '@/components/shell/data-quality-tag';
import { controlClass } from '@/components/shell/form-controls';
import { LOADING } from '@/components/shell/loading-placeholder';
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
  const isOffered = (serviceUnitId: string) =>
    units?.some((unit) => unit.serviceUnitId === serviceUnitId) ?? false;
  // Once the list is read it decides, not what the account said when it was read: a unit it does
  // not hold is not chosen. Until then, or if it cannot be read, the unit held stays chosen.
  const chosen = units && !isOffered(value) ? '' : value;
  const heldIsLost = units
    ? held !== undefined && !isOffered(held.serviceUnitId)
    : held?.serviceUnit.state === 'unknown';
  const note = noteOn(units, chosen === '' && heldIsLost ? held?.serviceUnitId : undefined);
  const loading = read.status === 'loading';
  return (
    <div className="ml-8 flex flex-col gap-1">
      <label htmlFor={id} className="text-sm text-mute">
        หน่วยบริการ
      </label>
      <select
        id={id}
        required
        aria-busy={loading}
        aria-describedby={note && `${id}-note`}
        className={`${controlClass} w-full`}
        value={chosen}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{loading ? LOADING : 'เลือกหน่วย'}</option>
        {chosen !== '' && !isOffered(chosen) && (
          <option value={chosen}>
            {held?.serviceUnit.state === 'known' ? held.serviceUnit.name : chosen}
          </option>
        )}
        {units?.map((unit) => (
          <option key={unit.serviceUnitId} value={unit.serviceUnitId}>
            {unit.name}
          </option>
        ))}
      </select>
      {note && (
        <p id={`${id}-note`} className="text-sm text-ink">
          {note}
        </p>
      )}
      {read.status === 'failed' && (
        <div className="mt-2">
          <LoadFailure
            title="โหลดรายชื่อหน่วยบริการไม่สำเร็จ"
            reason={chosen === '' ? 'จึงยังเลือกหน่วยไม่ได้' : 'จึงยังเลือกหน่วยอื่นไม่ได้'}
            read={read}
          />
        </div>
      )}
    </div>
  );
}

/** What stands in the way of the choice, if anything: that there is none, or that one is owed. */
function noteOn(units: readonly unknown[] | null | undefined, lostUnitId: string | undefined) {
  if (units === null) return REGISTRY_NOT_ACTIVATED;
  if (units?.length === 0) return 'ยังไม่มีหน่วยบริการในทะเบียน เพิ่มที่หน้าข้อมูลหลักก่อน';
  if (lostUnitId === undefined) return undefined;
  return (
    <>
      หน่วยที่บันทึกไว้ ({lostUnitId}) <NotRecorded>ไม่พบในทะเบียน</NotRecorded> เลือกหน่วยใหม่ก่อนบันทึก
    </>
  );
}
