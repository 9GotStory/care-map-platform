import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { focusRing, pm25PrimaryButtonClass } from '@/components/shell/form-controls';
import { History, HistoryEntry } from '@/components/shell/history';
import { RereadPage } from '@/components/shell/reread-page';
import { isRefused } from '@/lib/failure-code';
import { useOrganizationText } from '@/features/session/district-health-office';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { savedText } from './pm25-labels';
import { savedClass } from './pm25-style';
import {
  doneText,
  PROTECTION_HEADING_ID,
  PROTECTION_REFUSAL,
  PROTECTION_TITLE,
  quantityText,
} from './protection-labels';
import { ProtectionPanel } from './protection-panel';
import { protectionQueryOptions, type ProtectionAction } from './protection-queries';
import { ProtectionTotals } from './protection-totals';
import { SubdistrictName } from './subdistrict-name';

/**
 * Area-based Protection within an open episode (Spec #3 stories 63–70): what was done for the
 * public, by subdistrict. It names no Person, and stands apart from the follow-up counts
 * (BEH-044).
 */
export function ProtectionSection({
  episodeId,
  confirmedAt,
}: {
  episodeId: string;
  /** When the episode was confirmed: nothing in it was done before. */
  confirmedAt: string;
}) {
  const protection = useQuery(protectionQueryOptions(episodeId));
  const queryClient = useQueryClient();
  const [recording, setRecording] = useState(false);
  const [saved, setSaved] = useState('');
  const readAgain = () => void queryClient.invalidateQueries(protectionQueryOptions(episodeId));
  const onSaved = (action: ProtectionAction) => {
    setSaved(savedText(`บันทึกแล้ว: ${doneText(action)}`, action.recorded.effectiveAt, Date.now()));
    setRecording(false);
    readAgain();
  };
  return (
    <section aria-labelledby={PROTECTION_HEADING_ID} className="space-y-2.5 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5">
        <div className="min-w-0">
          <h2
            id={PROTECTION_HEADING_ID}
            // The link at the top of the page brings the keyboard here.
            tabIndex={-1}
            className={`scroll-mt-4 text-title font-bold ${focusRing}`}
          >
            {PROTECTION_TITLE}
          </h2>
          <p className="text-sm text-pretty text-mute">สำหรับประชาชนทั่วไป ไม่นับรวมกับคนที่ติดตามรายบุคคล</p>
        </div>
        {/* What it is chosen from comes with the section, so there is no recording without it. */}
        {protection.data && !isRefused(protection.error, PROTECTION_REFUSAL) && (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => {
              setSaved('');
              setRecording(true);
            }}
            className={`${pm25PrimaryButtonClass} max-sm:w-full`}
          >
            บันทึกมาตรการ…
          </button>
        )}
      </div>
      <RereadPage
        query={protection}
        title="โหลดมาตรการป้องกันระดับพื้นที่ไม่สำเร็จ"
        notShown="ส่วนอื่นของหน้านี้ยังใช้ได้"
        refusals={PROTECTION_REFUSAL}
        outdated={(readAt) => `ส่วนนี้อ่านเมื่อ ${readAt} อาจมีการบันทึกเพิ่มแล้ว`}
      >
        {({ totals, actions, ...offered }) => (
          <>
            {/* There before it has anything to say, so that what it says is read out. */}
            <div role="status">{saved && <p className={savedClass}>{saved}</p>}</div>
            {actions.length === 0 ? (
              // Just saved, one was; the list says so once it is read again.
              !saved && <p>ยังไม่มีการบันทึกมาตรการ</p>
            ) : (
              <>
                <ProtectionTotals totals={totals} />
                <History label="ดูทีละรายการ" count={actions.length}>
                  {actions.map((action, index) => (
                    // Read only, and nothing in one names it.
                    <Entry key={index} action={action} />
                  ))}
                </History>
              </>
            )}
            {recording && (
              <ProtectionPanel
                episodeId={episodeId}
                confirmedAt={confirmedAt}
                offered={offered}
                onSaved={onSaved}
                onFailed={readAgain}
                onClose={() => setRecording(false)}
              />
            )}
          </>
        )}
      </RereadPage>
    </section>
  );
}

/** One Protection Action, with its dated stamp (DESIGN.md, The Dated Stamp Rule). */
const Entry = ({
  action: {
    label,
    subdistrict,
    recorded: { effectiveAt, organization, by },
    ...amount
  },
}: {
  action: ProtectionAction;
}) => {
  const organizationText = useOrganizationText();
  return (
    <HistoryEntry
      what={
        <>
          {label} {quantityText(amount)} <SubdistrictName subdistrict={subdistrict} />
        </>
      }
      when={`${thaiDateTimeOfInstant(effectiveAt)} · ${organizationText(organization)} · ${by ?? 'ไม่ทราบชื่อ'}`}
    />
  );
};
