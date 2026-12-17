import { useEffect, useRef, type ReactNode } from 'react';
import { focusRing, secondaryButtonClass } from '@/components/shell/form-controls';
import { SaveButton } from '@/components/shell/save-button';
import type { PossibleDuplicates } from '@shared/schemas/person';
import { FoundPeople } from './found-people';
import type { FoundPerson } from './people-queries';

/**
 * A registration stopped because the Person may already be registered (#14; #1 stories 72,
 * 73): nothing was saved. Those in reach can be opened beside the form; of anyone else only
 * the unit is said. Registering anyway is one press, and the office then decides. While it
 * stands it takes the place of the save button, which would only be answered the same.
 *
 * It takes the focus, as a failed save does. Give it a new `key` for each answer.
 */
export function DuplicateWarning({
  shown,
  showsUnit,
  saving,
  blocked,
  actionFor,
  onRegisterAnyway,
}: {
  shown: PossibleDuplicates;
  showsUnit: boolean;
  saving: boolean;
  /** Something is being saved, this or an action on one of those shown. */
  blocked: boolean;
  /** What can be done about one of those in reach, besides opening their page. */
  actionFor?: (person: FoundPerson) => ReactNode;
  onRegisterAnyway: () => void;
}) {
  const warning = useRef<HTMLDivElement>(null);
  useEffect(() => warning.current?.focus(), []);
  return (
    <div
      ref={warning}
      role="group"
      aria-labelledby="possible-duplicates"
      aria-describedby="possible-duplicates-not-saved"
      tabIndex={-1}
      className={`max-w-xl scroll-my-6 space-y-3 rounded-lg border-[1.5px] border-dq bg-dq-tint p-4 ${focusRing}`}
    >
      <div>
        <p id="possible-duplicates" className="font-bold text-dq">
          อาจมีคนนี้ในทะเบียนแล้ว
        </p>
        <p id="possible-duplicates-not-saved" className="text-pretty">
          ยังไม่ได้บันทึก ถ้าเป็นคนเดียวกัน ไม่ต้องลงทะเบียนใหม่
        </p>
      </div>
      {shown.people.length > 0 && (
        <FoundPeople
          people={shown.people}
          showsUnit={showsUnit}
          inNewTab
          action={actionFor}
          dividers="divide-dq-line"
        />
      )}
      {shown.elsewhere.length > 0 && (
        <ul className="space-y-1">
          {shown.elsewhere.map((unit) => (
            <li key={unit.kind === 'unit' ? unit.serviceUnitId : unit.kind}>
              {unit.kind === 'unit'
                ? `อาจมีคนนี้อยู่ที่ ${unit.name} (ไม่แสดงข้อมูล)`
                : 'อาจมีคนนี้ที่ยังไม่มีหน่วยรับผิดชอบ (ไม่แสดงข้อมูล)'}
            </li>
          ))}
        </ul>
      )}
      <SaveButton
        label="ลงทะเบียนต่อ และส่งให้ สสอ. ตรวจ"
        saving={saving}
        blocked={blocked}
        onPress={onRegisterAnyway}
        className={`${secondaryButtonClass} max-sm:w-full`}
      />
    </div>
  );
}
