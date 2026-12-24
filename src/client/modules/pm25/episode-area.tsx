import { useState } from 'react';
import { NotRecorded } from '@/components/shell/data-quality-tag';
import { FailureMessage } from '@/components/shell/failure-message';
import { secondaryButtonClass } from '@/components/shell/form-controls';
import { History, HistoryEntry } from '@/components/shell/history';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { AdjustAreaPanel, type AreaOutcome } from './adjust-area-panel';
import { areaInForce, UNKNOWN_CHANGER, type AreaInForce } from './area-in-force';
import type { Episode } from './episode-queries';
import { UNNAMED_EPISODE } from './pm25-labels';
import { savedClass } from './pm25-style';

/** An open episode's area, which an Event Coordinator may adjust (Spec #3 story 25). */
export function EpisodeArea({ episode }: { episode: Episode }) {
  // Kept as it was when the panel opened, so that nothing changes under what is being decided.
  const [adjusting, setAdjusting] = useState<AreaInForce>();
  const [outcome, setOutcome] = useState<AreaOutcome>();
  const inForce = areaInForce(episode);
  const open = episode.status === 'confirmed';
  // Closed meanwhile: a panel still open stays, to say why nothing was saved.
  if (!open && !adjusting) return null;
  return (
    <div className="space-y-2">
      {open && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="min-w-0 text-pretty break-words">{episode.area}</p>
          {inForce && (
            <>
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => {
                  setOutcome(undefined);
                  setAdjusting(inForce);
                }}
                className={`${secondaryButtonClass} max-sm:hidden`}
              >
                ปรับพื้นที่…
              </button>
              {/* A desktop job (DESIGN.md, Layout): a phone says where it is done. */}
              <p className="text-sm text-mute sm:hidden">ปรับพื้นที่ได้บนคอมพิวเตอร์</p>
            </>
          )}
        </div>
      )}
      {/* There before it has anything to say, so that what it says is read out. */}
      <div role="status">
        {outcome?.kind === 'saved' && <p className={`max-w-3xl ${savedClass}`}>{outcome.text}</p>}
      </div>
      {outcome && outcome.kind !== 'saved' && <AlreadySo outcome={outcome} />}
      {adjusting && (
        <AdjustAreaPanel
          episodeId={episode.episodeId}
          name={episode.name ?? UNNAMED_EPISODE}
          opened={adjusting}
          onDone={(ended) => {
            setOutcome(ended);
            setAdjusting(undefined);
          }}
          onClose={() => setAdjusting(undefined)}
        />
      )}
    </div>
  );
}

/** The area is as it was chosen, though this save was not seen to make it so. */
const AlreadySo = ({ outcome }: { outcome: Exclude<AreaOutcome, { kind: 'saved' }> }) =>
  outcome.kind === 'overtaken' ? (
    <FailureMessage
      tone="ink"
      what="มีคนปรับเป็นพื้นที่นี้ไปก่อนแล้ว"
      details={['เหตุผลที่คุณกรอกไม่ได้บันทึก', outcome.changed]}
    />
  ) : (
    <FailureMessage
      tone="ink"
      what="ไม่ได้รับคำตอบตอนบันทึก"
      details={['พื้นที่ตอนนี้เป็นตามที่คุณเลือกแล้ว', outcome.changed]}
    />
  );

/** Every area the episode has had, from the one it was confirmed with; none before that. */
export const AreaHistory = ({ history }: { history: Episode['areaHistory'] }) => (
  <History label="ประวัติพื้นที่" count={history.length}>
    {history.map(({ area, reason, changedAt, changedBy }) => (
      <HistoryEntry
        key={changedAt}
        what={
          <>
            <span className="font-semibold">{area}</span>
            <span className="block whitespace-pre-line">
              {reason === null ? 'พื้นที่ตอนยืนยันเหตุการณ์' : `เหตุผล: ${reason}`}
            </span>
          </>
        }
        when={
          <>
            {thaiDateTimeOfInstant(changedAt)} ·{' '}
            {changedBy ?? <NotRecorded>{UNKNOWN_CHANGER}</NotRecorded>}
          </>
        }
      />
    ))}
  </History>
);
