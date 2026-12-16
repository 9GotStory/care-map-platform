import type { MedicalDevice } from '@shared/schemas/medical-device';
import { MAX_END_REASON_LENGTH } from '@shared/schemas/pm25-monitoring';
import { useId, useState } from 'react';
import { DatedAction } from '@/components/shell/dated-action';
import { controlClass, textareaClass } from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import { MEDICAL_DEVICE_LABEL } from '@/lib/person-labels';
import { thaiCalendarDateAt, thaiDate, thaiDateOfInstant } from '@/lib/thai-date';
import {
  endMonitoring,
  enroll,
  type CurrentEnrollment,
  type EligibleReason,
} from './monitoring-queries';
import { MONITORING_REFUSAL } from './pm25-labels';

/** What both actions need: whose section it is, and what follows a save or its failure. */
interface MonitoringActionProps {
  handle: string;
  onOpen: () => void;
  onSaved: () => Promise<void>;
  onFailed: (failure: unknown) => void;
  onClose: () => void;
}

/** What is wrong with a day before the one something began on, if it is. */
const tooEarly = (date: string, instant: string | undefined, what: string) => {
  if (instant === undefined) return undefined;
  const first = thaiCalendarDateAt(Date.parse(instant));
  return date < first ? `ต้องไม่ก่อน ${thaiDate(first)} ซึ่งเป็น${what}` : undefined;
};

const SHARED = {
  reasons: MONITORING_REFUSAL,
  whenUnsure: 'ดูสถานะล่าสุดในส่วนนี้ก่อนบันทึกอีกครั้ง',
  // Held back offline, it would be sent later, unseen.
  networkMode: 'always',
} as const;

/** Enrols the Person, citing one of the facts the criteria accept (Spec #3 story 56). */
export function StartMonitoringAction({
  handle,
  accepted,
  lastEnded,
  ...after
}: MonitoringActionProps & {
  accepted: readonly EligibleReason[];
  /** When the last enrolment ended, if there was one: the next never begins before it. */
  lastEnded: string | undefined;
}) {
  const id = useId();
  // Held as the device, which is relied on once at a time: each read gives a reason a new handle.
  const [picked, setPicked] = useState<MedicalDevice | ''>('');
  // One that is gone leaves nothing chosen, never another in its place.
  const chosen = accepted.find(({ device }) => device === picked);
  return (
    <DatedAction
      {...SHARED}
      {...after}
      label="เริ่มการติดตามรายบุคคล…"
      dateLabel="เริ่มติดตามตั้งแต่วันที่"
      confirmLabel="เริ่มการติดตาม"
      value={chosen ?? null}
      dateProblem={(date) =>
        tooEarly(date, chosen?.since, 'วันที่เริ่มใช้อุปกรณ์') ?? tooEarly(date, lastEnded, 'วันที่ยุติครั้งก่อน')
      }
      onOpen={() => {
        // With one reason there is nothing to choose.
        setPicked(accepted.length === 1 ? (accepted[0]?.device ?? '') : '');
        after.onOpen();
      }}
      fields={(tried) => (
        <Field
          id={`${id}-reason`}
          label="เหตุผลด้านสุขภาพ"
          error={tried && !chosen ? 'ยังไม่ได้เลือกเหตุผลด้านสุขภาพ' : undefined}
        >
          {(control) => (
            <select
              {...control}
              value={chosen?.device ?? ''}
              onChange={(event) =>
                setPicked(
                  accepted.find(({ device }) => device === event.target.value)?.device ?? '',
                )
              }
              className={`${controlClass} ${invalidControl}`}
            >
              {!(chosen && accepted.length === 1) && <option value="">เลือกเหตุผล</option>}
              {accepted.map(({ device, since }) => (
                <option key={device} value={device}>
                  {MEDICAL_DEVICE_LABEL[device]} (ใช้ตั้งแต่ {thaiDateOfInstant(since)})
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      save={(effectiveDate, reason) => enroll(handle, { reason: reason.handle, effectiveDate })}
    />
  );
}

/** Ends the enrolment shown, with the reason it is kept under (Spec #3 story 60). */
export function EndMonitoringAction({
  handle,
  enrollment,
  ...after
}: MonitoringActionProps & { enrollment: CurrentEnrollment }) {
  const id = useId();
  const [reason, setReason] = useState('');
  const missing = reason.trim() === '';
  return (
    <DatedAction
      {...SHARED}
      {...after}
      label="ยุติการติดตาม…"
      dateLabel="ติดตามถึงวันที่"
      confirmLabel="ยืนยันยุติการติดตาม"
      explanation="การติดตามครั้งนี้และบันทึกทั้งหมดจะอยู่ในประวัติ"
      value={missing ? null : reason.trim()}
      dateProblem={(date) => tooEarly(date, enrollment.started.effectiveAt, 'วันที่เริ่มติดตาม')}
      onClose={() => {
        setReason('');
        after.onClose();
      }}
      fields={(tried) => (
        <Field
          id={`${id}-reason`}
          label="เหตุผลที่ยุติ"
          error={tried && missing ? 'ระบุเหตุผลที่ยุติ' : undefined}
        >
          {(control) => (
            <textarea
              {...control}
              value={reason}
              maxLength={MAX_END_REASON_LENGTH}
              onChange={(event) => setReason(event.target.value)}
              className={`${textareaClass} ${invalidControl}`}
            />
          )}
        </Field>
      )}
      save={(effectiveDate, stated) =>
        endMonitoring(handle, { enrollment: enrollment.handle, reason: stated, effectiveDate })
      }
    />
  );
}
