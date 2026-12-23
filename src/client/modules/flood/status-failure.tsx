import type { EvacuationStatusView } from '@shared/schemas/evacuation-status';
import { FailureMessage } from '@/components/shell/failure-message';
import { SaveFailure } from '@/components/shell/save-failure';
import { useOrganizationText } from '@/features/session/district-health-office';
import { failureCode } from '@/lib/failure-code';
import { STATUS_REFUSAL } from './flood-labels';
import { FloodError } from './flood-queries';
import { stampLine, statusText } from './status-labels';

/** Spec #2 story 47, word for word. */
const NOT_AUDITED = 'บันทึกไม่สำเร็จ: ระบบบันทึกประวัติการใช้งานไม่ได้ สถานะยังเป็นค่าเดิม กรุณาลองอีกครั้ง';

/** Why a status was not saved. What was chosen is still in the panel, to be saved again. */
export function StatusFailure({
  failure,
  before,
  asOf,
}: {
  failure: unknown;
  /** The status the save was made on. */
  before: EvacuationStatusView;
  /** The moment a day is told apart from today by. */
  asOf: number;
}) {
  const organizationText = useOrganizationText();
  if (failure instanceof FloodError && failure.newerStatus) {
    const { newerStatus } = failure;
    const standing = `${statusText(newerStatus)} ${stampLine(newerStatus, asOf, organizationText)}`;
    // A late entry for an earlier time joined the history: how they stand is what it was.
    const asBefore =
      before.recorded !== null &&
      newerStatus.recorded?.enteredAt === before.recorded.enteredAt &&
      newerStatus.status === before.status;
    return (
      <FailureMessage
        tone="critical"
        what={asBefore ? 'ยังไม่ได้บันทึก มีคนเพิ่มบันทึกย้อนหลังของคนนี้' : 'ยังไม่ได้บันทึก มีคนบันทึกสถานะใหม่กว่าแล้ว'}
        details={[
          asBefore ? `สถานะปัจจุบันยังเป็น ${standing}` : standing,
          'ถ้ายังต้องการบันทึกสิ่งที่เลือกไว้ กดบันทึกอีกครั้ง',
        ]}
      />
    );
  }
  if (failureCode(failure) === 'AUDIT_UNAVAILABLE') {
    return <FailureMessage tone="critical" what={NOT_AUDITED} details={[]} />;
  }
  return (
    <SaveFailure
      failure={failure}
      reasons={STATUS_REFUSAL}
      // The server answers the same save made twice as the one it was.
      whenUnsure="กดบันทึกอีกครั้งได้ ถ้าบันทึกไปแล้วจะไม่ซ้ำ"
    />
  );
}
