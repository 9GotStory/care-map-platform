import { useId, useState } from 'react';
import { subheadingClass } from '@/components/shell/page-style';
import { MEDICAL_DEVICE_LABEL } from '@/lib/person-labels';
import { thaiDate } from '@/lib/thai-date';
import { MEDICAL_DEVICES, type MedicalDevice } from '@shared/schemas/medical-device';
import { Choice } from './choice';
import { DatedAction } from './dated-action';
import { DEVICE_REFUSAL } from './people-labels';
import { NOT_CHOSEN } from './registration-draft';
import { History } from '@/components/shell/history';
import { PastPeriod } from './person-history';
import { FactStamp, Missing } from './person-section';
import { addDevice, endDevice, recordNoDevice, type PersonView } from './people-queries';

/**
 * The Person's Medical Device Dependency, inside the health section (#16; #1 story
 * 108): not recorded, No Device, or the devices in effect, never one passed off as
 * another; then what they relied on before.
 */
export function DeviceDependency({ handle, person }: { handle: string; person: PersonView }) {
  const { devices } = person;
  const titleId = useId();
  return (
    <div className="space-y-1 pt-2">
      <h3 id={titleId} className={subheadingClass}>
        อุปกรณ์การแพทย์
      </h3>
      {devices.state === 'not_recorded' && <Missing>อุปกรณ์การแพทย์ยังไม่บันทึก</Missing>}
      {devices.state === 'none' && (
        // An established fact, not a gap in the data: plain ink, never violet (Third Language Rule).
        <p className="tabular-nums">
          <strong className="font-bold">ไม่พึ่งพาอุปกรณ์การแพทย์</strong>{' '}
          <span className="text-sm text-mute">ตั้งแต่ {thaiDate(devices.since)}</span>{' '}
          <FactStamp recorded={devices.recorded} />
        </p>
      )}
      {devices.state === 'recorded' && (
        <ul aria-labelledby={titleId} className="divide-y divide-rule">
          {devices.entries.map((entry) => (
            <li
              key={entry.handle}
              className="flex flex-wrap items-center gap-x-3 py-2 tabular-nums"
            >
              <p>
                <span className="font-semibold">{MEDICAL_DEVICE_LABEL[entry.device]}</span>{' '}
                <span className="text-sm text-mute">ตั้งแต่ {thaiDate(entry.from)}</span>{' '}
                <FactStamp recorded={entry.recorded} />
              </p>
              <DatedAction
                handle={handle}
                label="เลิกใช้…"
                about={MEDICAL_DEVICE_LABEL[entry.device]}
                dateLabel="ใช้ถึงวันที่"
                confirmLabel="ยืนยันเลิกใช้"
                explanation="อุปกรณ์นี้จะอยู่ในประวัติ ถ้าไม่เหลืออุปกรณ์ จะกลับเป็นยังไม่บันทึก จนกว่าจะบันทึกว่าไม่พึ่งพาอุปกรณ์"
                reasons={DEVICE_REFUSAL}
                save={(effectiveDate) => endDevice(handle, entry.handle, { effectiveDate })}
              />
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-x-4">
        <AddDevice
          handle={handle}
          inEffect={
            devices.state === 'recorded' ? devices.entries.map((entry) => entry.device) : []
          }
        />
        {devices.state === 'not_recorded' && (
          <DatedAction
            handle={handle}
            label="บันทึกว่าไม่พึ่งพาอุปกรณ์…"
            dateLabel="ไม่พึ่งพาอุปกรณ์ตั้งแต่วันที่"
            confirmLabel="ยืนยันว่าไม่พึ่งพาอุปกรณ์"
            explanation="บันทึกเมื่อถามหรือดูแล้วว่าไม่ได้ใช้อุปกรณ์ใดเลย ถ้ายังไม่ได้ถาม ให้เว้นไว้เป็นยังไม่บันทึก"
            reasons={DEVICE_REFUSAL}
            save={(effectiveDate) => recordNoDevice(handle, { effectiveDate })}
          />
        )}
      </div>
      <History
        label="ประวัติอุปกรณ์การแพทย์"
        count={person.deviceHistory.length + person.noDeviceHistory.length}
      >
        {person.deviceHistory.map((entry, index) => (
          <PastPeriod key={`device-${index}`} {...entry}>
            {MEDICAL_DEVICE_LABEL[entry.device]}
          </PastPeriod>
        ))}
        {person.noDeviceHistory.map((entry, index) => (
          <PastPeriod key={`none-${index}`} {...entry}>
            ไม่พึ่งพาอุปกรณ์การแพทย์
          </PastPeriod>
        ))}
      </History>
    </div>
  );
}

/**
 * Adds a device the Person relies on, chosen from the declared list (#16): one
 * already in effect is not offered again.
 */
function AddDevice({ handle, inEffect }: { handle: string; inEffect: readonly MedicalDevice[] }) {
  const id = useId();
  const [device, setDevice] = useState<MedicalDevice | ''>('');
  const options = MEDICAL_DEVICES.filter((choice) => !inEffect.includes(choice)).map((choice) => ({
    value: choice,
    label: MEDICAL_DEVICE_LABEL[choice],
  }));
  if (options.length === 0) return null;
  return (
    <DatedAction
      handle={handle}
      label="เพิ่มอุปกรณ์"
      dateLabel="เริ่มใช้ตั้งแต่วันที่"
      confirmLabel="บันทึกอุปกรณ์"
      reasons={DEVICE_REFUSAL}
      value={device === '' ? null : device}
      onClose={() => setDevice('')}
      fields={(tried) => (
        <Choice
          id={`${id}-device`}
          legend="อุปกรณ์"
          name={`${id}-device`}
          value={device}
          options={options}
          error={tried && device === '' ? NOT_CHOSEN : undefined}
          onChange={setDevice}
        />
      )}
      save={(effectiveDate, chosen) => addDevice(handle, { device: chosen, effectiveDate })}
    />
  );
}
