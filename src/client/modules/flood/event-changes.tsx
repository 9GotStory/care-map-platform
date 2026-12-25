import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { FailureMessage } from '@/components/shell/failure-message';
import { secondaryButtonClass } from '@/components/shell/form-controls';
import { isRefused } from '@/lib/failure-code';
import { AdjustAreaPanel } from './adjust-area-panel';
import { isCoordinated, type ChangeOutcome, type CoordinatedEvent } from './coordinated-event';
import { CorrectEventPanel } from './correct-event-panel';
import { EVENT_REFUSAL } from './flood-labels';
import { eventQueryOptions } from './flood-queries';
import { savedStatusClass } from './status-style';

type Change = 'area' | 'facts';
const CHANGES: readonly { change: Change; label: string }[] = [
  { change: 'area', label: 'ปรับพื้นที่…' },
  { change: 'facts', label: 'แก้ชื่อหรือเวลาเริ่ม…' },
];
const PANEL = { area: AdjustAreaPanel, facts: CorrectEventPanel } as const;

/** What an Event Coordinator changes of an open event (Spec #2 stories 8–10), on a desktop only. */
export function EventChanges({ eventId }: { eventId: string }) {
  const read = useQuery(eventQueryOptions(eventId));
  // Kept as it was when the panel opened, so that nothing changes under what is being decided.
  const [changing, setChanging] = useState<{ event: CoordinatedEvent; change: Change }>();
  const [outcome, setOutcome] = useState<ChangeOutcome>();
  const event = isRefused(read.error, EVENT_REFUSAL) ? undefined : read.data;
  // Closed meanwhile: a panel still open stays, to say why nothing was saved.
  if (!(event && isCoordinated(event)) && !changing && !outcome) return null;
  const Panel = changing && PANEL[changing.change];
  const onDone = (ended: ChangeOutcome) => {
    setOutcome(ended);
    setChanging(undefined);
  };
  return (
    <div className="space-y-2">
      {event && isCoordinated(event) && (
        <>
          <div className="flex flex-wrap gap-2 max-sm:hidden">
            {CHANGES.map(({ change, label }) => (
              <button
                key={change}
                type="button"
                aria-haspopup="dialog"
                onClick={() => {
                  setOutcome(undefined);
                  setChanging({ event, change });
                }}
                className={secondaryButtonClass}
              >
                {label}
              </button>
            ))}
          </div>
          {/* A desktop job (DESIGN.md, Layout): a phone says where it is done. */}
          <p className="text-sm text-pretty text-mute sm:hidden">
            ปรับพื้นที่และแก้ข้อมูลเหตุการณ์ได้บนหน้าจอที่กว้างกว่านี้
          </p>
        </>
      )}
      {/* There before it has anything to say, so that what it says is read out. */}
      <div role="status">
        {outcome?.kind === 'saved' && (
          <p className={`w-fit max-w-3xl ${savedStatusClass}`}>{outcome.text}</p>
        )}
      </div>
      {outcome?.kind === 'already' && (
        <FailureMessage tone="ink" what={outcome.what} details={outcome.details} />
      )}
      {changing && Panel && (
        <Panel opened={changing.event} onDone={onDone} onClose={() => setChanging(undefined)} />
      )}
    </div>
  );
}
