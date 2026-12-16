import type { ReactNode } from 'react';
import type { PartState } from '@shared/schemas/person';
import { NotRecorded } from '@/components/shell/data-quality-tag';
import { PageSection } from '@/components/shell/page-section';
import { SECTION_PART_LABEL } from './people-labels';
import type { PersonView } from './people-queries';
import { useRecordClosed } from './record-closed';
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
  return (
    <PageSection title={title} action={action}>
      <StateLines state={state} />
      {children}
    </PageSection>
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
  // What a death ended is not missing, and nothing more is asked of the record (#21).
  const closed = useRecordClosed();
  const recorded = labels('recorded');
  const unknown = closed ? '' : labels('unknown');
  const notRecorded = closed ? '' : labels('not_recorded');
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

/** Something not yet recorded, as its own line: never blank. On a closed record it asks for nothing. */
export function Missing({ children }: { children: ReactNode }) {
  if (useRecordClosed()) return <p className="text-mute">{children}</p>;
  return (
    <p>
      <NotRecorded>{children}</NotRecorded>
    </p>
  );
}
