import { useId, type ReactNode } from 'react';
import type { PartState } from '@shared/schemas/person';
import { NotRecorded } from '@/components/shell/data-quality-tag';
import { SECTION_PART_LABEL } from './people-labels';
import type { PersonView } from './people-queries';
import { stampText, type Recorded } from './stamp-text';

type SectionState = PersonView['sections'][keyof PersonView['sections']];

/** A registry section of the page: what of it is recorded and since when, then its facts (#1 story 93). */
export function Section({
  title,
  state,
  action,
  children,
}: {
  title: string;
  state: SectionState;
  /** What can be done to this section, beside its title. */
  action?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-1.5 rounded-xl border border-line bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id={id} className="text-title font-bold">
          {title}
        </h2>
        {action}
      </div>
      <StateLines state={state} />
      {children}
    </section>
  );
}

/**
 * What the section holds, part by part. The stamp shares its line with what is recorded.
 * With nothing recorded, it follows the gaps and says it dates a change to the section,
 * such as a Caregiver ended, so it never seems to date a gap (9GotStory/care-map#180).
 */
function StateLines({ state }: { state: SectionState }) {
  const labels = (wanted: PartState) =>
    state.parts
      .filter((part) => part.state === wanted)
      .map(({ part }) => SECTION_PART_LABEL[part])
      .join(', ');
  const recorded = labels('recorded');
  const unknown = labels('unknown');
  const notRecorded = labels('not_recorded');
  const stamp = state.confirmed && stampText(state.confirmed);
  return (
    <div className="space-y-0.5 pb-1 text-label font-medium tabular-nums">
      {recorded && (
        <p className="text-mute">
          {[
            // The recorded parts are named only where others are not.
            unknown || notRecorded ? `บันทึกแล้ว: ${recorded}` : 'บันทึกแล้ว',
            stamp && `ล่าสุด ${stamp}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      {unknown && (
        <p>
          <NotRecorded>ไม่ทราบ: {unknown}</NotRecorded>
        </p>
      )}
      {notRecorded && (
        <p>
          <NotRecorded>ยังไม่บันทึก: {notRecorded}</NotRecorded>
        </p>
      )}
      {!recorded && stamp && <p className="text-mute">แก้ไขส่วนนี้ล่าสุด {stamp}</p>}
    </div>
  );
}

/** When one fact was recorded and by whom, on the line of the fact it dates (DESIGN.md: the Dated Stamp). */
export function FactStamp({ recorded }: { recorded: Recorded | null }) {
  if (recorded === null) return null;
  return <span className="text-sm text-mute tabular-nums">· บันทึก {stampText(recorded)}</span>;
}

/** Something not yet recorded, as its own line: never blank. */
export function Missing({ children }: { children: ReactNode }) {
  return (
    <p>
      <NotRecorded>{children}</NotRecorded>
    </p>
  );
}
