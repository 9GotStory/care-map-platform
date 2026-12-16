import { FailureMessage } from '@/components/shell/failure-message';
import { SaveFailure } from '@/components/shell/save-failure';
import { failureCode } from '@/lib/failure-code';
import { STATUS_REFUSAL } from './flood-labels';
import { FloodError } from './flood-queries';
import { stampLine, statusText } from './status-labels';

/** Spec #2 story 47, word for word. */
const NOT_AUDITED = 'บันทึกไม่สำเร็จ: ระบบบันทึกประวัติการใช้งานไม่ได้ สถานะยังเป็นค่าเดิม กรุณาลองอีกครั้ง';

/** Why a status was not saved. What was chosen is still in the panel, to be saved again. */
export function StatusFailure({ failure, readAt }: { failure: unknown; readAt: string }) {
  if (failure instanceof FloodError && failure.newerStatus) {
    const { newerStatus } = failure;
    return (
      <FailureMessage
        tone="critical"
        what="ยังไม่ได้บันทึก มีคนบันทึกสถานะใหม่กว่าแล้ว"
        details={[
          `${statusText(newerStatus)} ${stampLine(newerStatus, Date.parse(readAt))}`,
          'ถ้ายังต้องการบันทึกสิ่งที่เลือกไว้ กดบันทึกอีกครั้ง',
        ]}
      />
    );
  }
  switch (failureCode(failure)) {
    case 'AUDIT_UNAVAILABLE':
      return <FailureMessage tone="critical" what={NOT_AUDITED} details={[]} />;
    case undefined:
      // It may have been saved. Saving again is safe: the server refuses a second on the same version.
      return (
        <FailureMessage
          tone="critical"
          what="ยังไม่แน่ใจว่าบันทึกแล้ว"
          details={['ไม่ได้รับคำตอบจากระบบ', 'กดบันทึกอีกครั้งได้ ถ้าบันทึกไปแล้วจะไม่ซ้ำ']}
        />
      );
    default:
      return <SaveFailure failure={failure} reasons={STATUS_REFUSAL} />;
  }
}
