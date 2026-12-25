import { FailureMessage } from '@/components/shell/failure-message';
import { SaveFailure } from '@/components/shell/save-failure';
import { SavedNotice } from '@/components/shell/saved-notice';
import type { Monitoring } from './monitoring-queries';
import { isOffered, type Outcome } from './use-monitoring-forms';

const SEE_STATE = 'ดูสถานะล่าสุดในส่วนนี้';

/**
 * Says what was saved. A form tells its own failure, unless what it was about is no longer
 * offered: then the form is gone, and this says why.
 */
export function OutcomeNotice({
  outcome,
  monitoring,
}: {
  outcome: Outcome;
  monitoring: Monitoring | undefined;
}) {
  if (outcome.kind === 'saved') {
    const { what, at } = outcome;
    const when =
      typeof outcome.when === 'string' ? outcome.when : monitoring && outcome.when(monitoring);
    return (
      <SavedNotice key={at}>
        <strong>{what}</strong>
        {when !== undefined && <span className="text-sm tabular-nums"> {when}</span>}
      </SavedNotice>
    );
  }
  if (monitoring === undefined || isOffered(outcome.offer, monitoring)) return null;
  if (outcome.kind === 'open') {
    return (
      <FailureMessage
        tone="ink"
        what="ฟอร์มปิดแล้ว เพราะสถานะเปลี่ยนไป"
        details={['ยังไม่ได้บันทึกสิ่งที่กรอกไว้', SEE_STATE]}
      />
    );
  }
  return (
    <SaveFailure
      failure={outcome.failure}
      reasons={outcome.reasons}
      whenNotSaved={SEE_STATE}
      whenUnsure={SEE_STATE}
    />
  );
}
