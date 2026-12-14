import { useState } from 'react';
import { secondaryButtonClass } from '@/components/shell/form-controls';

/** A position the device reported at the house, with its accuracy in metres. */
export interface DeviceFix {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
}

type Attempt = 'idle' | 'locating' | 'denied' | 'unavailable';

/** How long to wait for a fix before saying none came. */
const FIX_TIMEOUT_MS = 20_000;

/**
 * Taking a Dwelling's location from this device at the house (#1 stories 83, 84).
 * The browser's own geolocation, never an outside service; the position stays in
 * the form and goes only to Care Map's server with the save (ADR-0031). A refused
 * permission or no fix is said plainly, and saving goes on without a location.
 */
export function DeviceLocation({
  value,
  onChange,
}: {
  value: DeviceFix | null;
  onChange: (fix: DeviceFix | null) => void;
}) {
  const [attempt, setAttempt] = useState<Attempt>('idle');

  const locate = () => {
    if (!('geolocation' in navigator)) {
      setAttempt('unavailable');
      return;
    }
    setAttempt('locating');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setAttempt('idle');
        onChange({
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracyMeters: coords.accuracy,
        });
      },
      // 1 is PERMISSION_DENIED; 2 (no position) and 3 (timed out) both mean no fix came.
      (error) => setAttempt(error.code === 1 ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, timeout: FIX_TIMEOUT_MS, maximumAge: 0 },
    );
  };

  if (value) {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2" role="status">
        <p className="tabular-nums">
          ได้ตำแหน่งจากเครื่องนี้แล้ว คลาดเคลื่อนประมาณ ±{Math.round(value.accuracyMeters)} ม.
        </p>
        <button type="button" className={secondaryButtonClass} onClick={() => onChange(null)}>
          ไม่ใช้ตำแหน่งนี้
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <button
        type="button"
        className={`${secondaryButtonClass} max-sm:w-full`}
        disabled={attempt === 'locating'}
        onClick={locate}
      >
        {attempt === 'locating' ? 'กำลังหาตำแหน่ง…' : 'ใช้ตำแหน่งจากเครื่องนี้'}
      </button>
      <p className="text-sm text-pretty text-mute" role="status">
        {attempt === 'denied'
          ? 'เครื่องนี้ไม่อนุญาตให้ใช้ตำแหน่ง บันทึกได้โดยยังไม่มีพิกัด'
          : attempt === 'unavailable'
            ? 'หาตำแหน่งไม่ได้ในตอนนี้ บันทึกได้โดยยังไม่มีพิกัด'
            : 'กดเมื่ออยู่ที่บ้านหลังนี้ ตำแหน่งส่งไปที่ Care Map เท่านั้น ไม่มีพิกัดก็บันทึกได้'}
      </p>
    </div>
  );
}
