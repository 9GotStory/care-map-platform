import { useState } from 'react';
import { secondaryButtonClass } from '@/components/shell/form-controls';
import type { DeviceFix } from '@shared/schemas/person';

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
    // Already asked: a second press asks nothing more.
    if (attempt === 'locating') return;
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
      // No position and a timeout both mean no fix came.
      (error) => setAttempt(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable'),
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
        // aria-disabled, not disabled: the button just pressed keeps the keyboard (CODING_STANDARDS.md).
        aria-disabled={attempt === 'locating'}
        className={`${secondaryButtonClass} max-sm:w-full aria-disabled:cursor-not-allowed aria-disabled:border-rule aria-disabled:text-faint aria-disabled:hover:bg-card`}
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
