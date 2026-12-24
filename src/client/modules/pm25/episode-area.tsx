import { useState } from 'react';
import { secondaryButtonClass } from '@/components/shell/form-controls';
import { History, HistoryEntry } from '@/components/shell/history';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { AdjustAreaPanel } from './adjust-area-panel';
import { areaInForce, type AreaInForce } from './area-in-force';
import type { Episode } from './episode-queries';
import { savedClass } from './pm25-style';

/** An open episode's area, which an Event Coordinator may adjust (Spec #3 story 25). */
export function EpisodeArea({ episode }: { episode: Episode }) {
  // Kept as it was when the panel opened, so that nothing changes under what is being decided.
  const [adjusting, setAdjusting] = useState<AreaInForce>();
  const [saved, setSaved] = useState('');
  const inForce = areaInForce(episode);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="min-w-0 text-pretty break-words">{episode.area}</p>
        {inForce && (
          <>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => {
                setSaved('');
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
      {/* There before it has anything to say, so that what it says is read out. */}
      <div role="status">{saved && <p className={`max-w-3xl ${savedClass}`}>{saved}</p>}</div>
      {adjusting && (
        <AdjustAreaPanel
          episodeId={episode.episodeId}
          opened={adjusting}
          onSaved={(text) => {
            setSaved(text);
            setAdjusting(undefined);
          }}
          onClose={() => setAdjusting(undefined)}
        />
      )}
    </div>
  );
}

/** Every area the episode has had, once there is more than the one it was confirmed with. */
export const AreaHistory = ({ history }: { history: Episode['areaHistory'] }) =>
  history.length > 1 && (
    <History label="ประวัติพื้นที่" count={history.length}>
      {history.map(({ area, reason, changedAt, changedBy }) => (
        <HistoryEntry
          key={changedAt}
          what={
            <>
              {area}
              <span className="block whitespace-pre-line">
                {reason === null ? 'พื้นที่ตอนยืนยันเหตุการณ์' : `เหตุผล: ${reason}`}
              </span>
            </>
          }
          when={`${thaiDateTimeOfInstant(changedAt)} · ${changedBy ?? 'ไม่ทราบชื่อ'}`}
        />
      ))}
    </History>
  );
