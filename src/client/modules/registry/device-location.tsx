import { useEffect, useId, useRef, useState } from 'react';
import { EnglishWords } from '@/components/shell/english-words';
import { secondaryButtonClass } from '@/components/shell/form-controls';
import { MAX_VERIFIED_ACCURACY_METERS, type DeviceFix } from '@shared/schemas/person';

type Attempt =
  | { kind: 'idle' }
  | { kind: 'locating' }
  | { kind: 'denied' }
  | { kind: 'unavailable' }
  | { kind: 'coarse'; accuracyMeters: number };

/** How long to wait for a fix before saying none came. */
const FIX_TIMEOUT_MS = 20_000;

/** Metres as staff read them: whole, with thousands separated. */
const metres = (value: number) => Math.round(value).toLocaleString('th-TH');

/** What happens without a location, as registration says it. */
const SAVES_WITHOUT = 'ไม่มีพิกัดก็บันทึกได้';

/** What the one status line says in each state; it stays mounted so a change is announced. */
function statusOf(attempt: Attempt, value: DeviceFix | null, without: string): string {
  if (value) return `พิกัดยืนยันจากเครื่องนี้ คลาดเคลื่อนประมาณ ±${metres(value.accuracyMeters)} ม.`;
  switch (attempt.kind) {
    case 'locating':
      return `กำลังหาตำแหน่ง อาจใช้เวลาถึง ${FIX_TIMEOUT_MS / 1000} วินาที`;
    case 'denied':
      return `เครื่องนี้ไม่อนุญาตให้ใช้ตำแหน่ง เปิดสิทธิ์ตำแหน่งให้เว็บนี้ในการตั้งค่าเบราว์เซอร์ แล้วกดอีกครั้ง ${without}`;
    case 'unavailable':
      return `หาตำแหน่งไม่ได้ในตอนนี้ ลองอีกครั้งกลางแจ้ง ${without}`;
    case 'coarse':
      return `ตำแหน่งหยาบเกินไป คลาดเคลื่อน ±${metres(attempt.accuracyMeters)} ม. ลองอีกครั้งกลางแจ้ง ${without}`;
    case 'idle':
      return `กดเมื่ออยู่ที่บ้านหลังนี้ ตำแหน่งส่งไปที่ Care Map เท่านั้น ${without}`;
  }
}

/**
 * Taking a Dwelling's location from this device at the house (#1 stories 83, 84).
 * The browser's own geolocation, never an outside service; the position stays in
 * the form and goes only to Care Map's server with the save (ADR-0031). A refused
 * permission, no fix or a fix coarser than the verified limit is said plainly, and
 * saving goes on without a location.
 */
export function DeviceLocation({
  value,
  onChange,
  legend = 'พิกัดบ้าน (ไม่บังคับ)',
  without = SAVES_WITHOUT,
}: {
  value: DeviceFix | null;
  onChange: (fix: DeviceFix | null) => void;
  /** The group's name; a correction names a new location, not the first. */
  legend?: string;
  /** What happens when no location is taken. */
  without?: string;
}) {
  const [attempt, setAttempt] = useState<Attempt>({ kind: 'idle' });
  const statusId = useId();
  const button = useRef<HTMLButtonElement>(null);
  /** Set when the user's own action swaps the button, so the keyboard follows to the new one. */
  const followFocus = useRef(false);

  useEffect(() => {
    if (!followFocus.current) return;
    followFocus.current = false;
    button.current?.focus();
  }, [value]);

  const take = (fix: DeviceFix | null) => {
    followFocus.current = true;
    onChange(fix);
  };

  const locate = () => {
    // Already asked: a second press asks nothing more.
    if (attempt.kind === 'locating') return;
    if (!('geolocation' in navigator)) {
      setAttempt({ kind: 'unavailable' });
      return;
    }
    setAttempt({ kind: 'locating' });
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (coords.accuracy > MAX_VERIFIED_ACCURACY_METERS) {
          setAttempt({ kind: 'coarse', accuracyMeters: coords.accuracy });
          return;
        }
        setAttempt({ kind: 'idle' });
        take({
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracyMeters: coords.accuracy,
        });
      },
      // No position and a timeout both mean no fix came.
      (error) =>
        setAttempt({ kind: error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable' }),
      { enableHighAccuracy: true, timeout: FIX_TIMEOUT_MS, maximumAge: 0 },
    );
  };

  const locating = attempt.kind === 'locating';
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm text-mute">{legend}</legend>
      {value ? (
        <button
          ref={button}
          type="button"
          className={`${secondaryButtonClass} max-sm:w-full`}
          aria-describedby={statusId}
          onClick={() => take(null)}
        >
          ไม่ใช้ตำแหน่งนี้
        </button>
      ) : (
        <button
          ref={button}
          type="button"
          // aria-disabled, not disabled: the button just pressed keeps the keyboard (CODING_STANDARDS.md).
          aria-disabled={locating}
          aria-describedby={statusId}
          className={`${secondaryButtonClass} max-sm:w-full aria-disabled:cursor-not-allowed aria-disabled:border-rule aria-disabled:text-faint aria-disabled:hover:bg-card`}
          onClick={locate}
        >
          {locating
            ? 'กำลังหาตำแหน่ง…'
            : attempt.kind === 'idle'
              ? 'ใช้ตำแหน่งจากเครื่องนี้'
              : 'ลองหาตำแหน่งอีกครั้ง'}
        </button>
      )}
      <p id={statusId} role="status" className="text-sm text-pretty text-mute tabular-nums">
        <EnglishWords>{statusOf(attempt, value, without)}</EnglishWords>
      </p>
    </fieldset>
  );
}
